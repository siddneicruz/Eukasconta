-- Fila de problemas de leitura, lotes de correção da taxonomia (propostos pela IA, decididos pelo administrador)
-- e suspensão de usuário. Só estrutura nova: nenhum dado existente é alterado.
-- Anterior de srv_read_begin (para reverter): ver migração 20261126210000_leitura_servidor_registro_uso.sql.

/* ───────── 1) suspensão de conta ───────── */
alter table public.profiles add column if not exists status text not null default 'ativo';
alter table public.profiles drop constraint if exists profiles_status_chk;
alter table public.profiles add constraint profiles_status_chk check (status in ('ativo', 'suspenso'));

create or replace function public.srv_read_begin(p_user uuid, p_free_cap integer default 5)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_admin boolean; v_susp boolean; v_free_used integer; v_bal integer;
begin
  select (role = 'admin'), (status = 'suspenso') into v_admin, v_susp from profiles where id = p_user;
  if v_admin is null then return jsonb_build_object('allowed', false, 'reason', 'sem_perfil'); end if;
  if v_admin then return jsonb_build_object('allowed', true, 'admin', true); end if;
  if v_susp then return jsonb_build_object('allowed', false, 'reason', 'conta_suspensa'); end if;
  select count(*) into v_free_used from usage_events
   where user_id = p_user and kind like 'leitura%' and ok and not charged
     and created_at >= (date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo');
  if v_free_used < p_free_cap then
    return jsonb_build_object('allowed', true, 'admin', false, 'free_left', p_free_cap - v_free_used);
  end if;
  select coalesce(balance, 0) into v_bal from read_credits where user_id = p_user;
  if coalesce(v_bal, 0) > 0 then return jsonb_build_object('allowed', true, 'admin', false, 'with_credit', true); end if;
  return jsonb_build_object('allowed', false, 'reason', 'sem_credito', 'balance', 0, 'free_cap', p_free_cap);
end $$;

create or replace function public.admin_user_statuses() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._assert_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'status', status)) from profiles), '[]'::jsonb);
end $$;

create or replace function public.admin_set_user_status(p_user uuid, p_status text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public._assert_admin();
  if p_status not in ('ativo', 'suspenso') then raise exception 'status inválido'; end if;
  if p_user = auth.uid() then raise exception 'não é possível suspender a própria conta'; end if;
  if exists (select 1 from profiles where id = p_user and role = 'admin') then raise exception 'conta de administrador não pode ser suspensa'; end if;
  if not exists (select 1 from profiles where id = p_user) then raise exception 'usuário não encontrado'; end if;
  update profiles set status = p_status, updated_at = now() where id = p_user;
  insert into admin_audit_log(admin_id, action, target_user, details)
  values (auth.uid(), case when p_status = 'suspenso' then 'suspender_usuario' else 'reativar_usuario' end, p_user,
          jsonb_build_object('nota', left(coalesce(p_note, ''), 200)));
end $$;

/* ───────── 2) fila de problemas de leitura ───────── */
create table if not exists public.read_issues (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('ean_suspeito', 'codigo_parcial', 'ean_nao_encontrado', 'sem_cadastro', 'categoria_duvidosa')),
  code text not null default '',
  description text not null default '',
  desc_key text not null default '',
  store_key text not null default '',
  store_name text not null default '',
  city text not null default '',
  uf text not null default '',
  category text not null default '',
  occurrences integer not null default 1,
  users uuid[] not null default '{}',
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  status text not null default 'aberto' check (status in ('aberto', 'em_analise', 'proposto', 'resolvido', 'ignorado')),
  note text not null default '',
  decided_by uuid,
  decided_at timestamptz,
  unique (kind, code, desc_key, store_key)
);
create index if not exists read_issues_status_seen on public.read_issues (status, last_seen desc);
alter table public.read_issues enable row level security;

-- O app chama isto com os problemas de um cupom (só se a pessoa compartilha dados). Não guarda valores nem datas.
create or replace function public.report_read_issues(p_issues jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); it jsonb; n integer := 0;
        v_kind text; v_code text; v_desc text; v_key text; v_store text;
begin
  if v_uid is null then raise exception 'entre na sua conta'; end if;
  if p_issues is null or jsonb_typeof(p_issues) <> 'array' then return 0; end if;
  if exists (select 1 from profiles where id = v_uid and status = 'suspenso') then return 0; end if;
  for it in select value from jsonb_array_elements(p_issues) limit 100 loop
    v_kind := it ->> 'kind';
    if v_kind is null or v_kind not in ('ean_suspeito', 'codigo_parcial', 'ean_nao_encontrado', 'sem_cadastro', 'categoria_duvidosa') then continue; end if;
    v_code := left(regexp_replace(coalesce(it ->> 'code', ''), '[^0-9A-Za-z?]', '', 'g'), 32);
    v_desc := left(btrim(coalesce(it ->> 'description', '')), 120);
    v_key := left(btrim(regexp_replace(lower(translate(v_desc, 'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ', 'aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC')), '[^a-z0-9]+', ' ', 'g')), 120);
    v_store := left(regexp_replace(coalesce(it ->> 'store_key', ''), '[^0-9]', '', 'g'), 14);
    if v_desc = '' and v_code = '' then continue; end if;
    insert into read_issues(kind, code, description, desc_key, store_key, store_name, city, uf, category, users)
    values (v_kind, v_code, v_desc, v_key, v_store, left(coalesce(it ->> 'store_name', ''), 80), left(coalesce(it ->> 'city', ''), 60),
            left(upper(coalesce(it ->> 'uf', '')), 2), left(coalesce(it ->> 'category', ''), 120), array[v_uid])
    on conflict (kind, code, desc_key, store_key) do update set
      occurrences = read_issues.occurrences + 1,
      last_seen = now(),
      users = case when v_uid = any(read_issues.users) or cardinality(read_issues.users) >= 50 then read_issues.users
                   else array_append(read_issues.users, v_uid) end,
      status = case when read_issues.status = 'resolvido' then 'aberto' else read_issues.status end,
      category = case when excluded.category <> '' then excluded.category else read_issues.category end;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Prioridade = peso do tipo × ocorrências + 3 × usuários diferentes. "cadastrado" avisa que o código/nome já entrou na tabela mãe.
create or replace function public.admin_issues(p_status text default 'ativos', p_limit integer default 300) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  perform public._assert_admin();
  select coalesce(jsonb_agg(x order by (x ->> 'prioridade')::numeric desc, x ->> 'ultima' desc), '[]'::jsonb) into r from (
    select jsonb_build_object(
      'id', i.id, 'tipo', i.kind, 'codigo', i.code, 'descricao', i.description, 'loja', i.store_name, 'cnpj', i.store_key,
      'cidade', i.city, 'uf', i.uf, 'categoria', i.category, 'vezes', i.occurrences, 'usuarios', cardinality(i.users),
      'status', i.status, 'nota', i.note, 'primeira', i.first_seen, 'ultima', i.last_seen,
      'prioridade', (case i.kind when 'ean_suspeito' then 5 when 'ean_nao_encontrado' then 4 when 'codigo_parcial' then 3 when 'sem_cadastro' then 2 else 1 end) * i.occurrences + 3 * cardinality(i.users),
      'cadastrado', (i.code <> '' and exists (select 1 from master_product_codes c where c.code = i.code))
                    or (i.desc_key <> '' and exists (select 1 from master_products p where upper(p.description) = upper(i.description)))
    ) x
    from read_issues i
    where (p_status = 'todos')
       or (p_status = 'ativos' and i.status in ('aberto', 'em_analise', 'proposto'))
       or (i.status = p_status)
    order by i.last_seen desc
    limit greatest(1, least(coalesce(p_limit, 300), 1000))
  ) t;
  return r;
end $$;

create or replace function public.admin_issue_set(p_ids bigint[], p_status text, p_note text default null) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  perform public._assert_admin();
  if p_status not in ('aberto', 'em_analise', 'proposto', 'resolvido', 'ignorado') then raise exception 'status inválido'; end if;
  if p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 200 then raise exception 'lista de itens inválida'; end if;
  update read_issues set status = p_status, note = coalesce(left(p_note, 300), note), decided_by = auth.uid(), decided_at = now() where id = any(p_ids);
  get diagnostics n = row_count;
  insert into admin_audit_log(admin_id, action, details)
  values (auth.uid(), 'fila_leitura_status', jsonb_build_object('ids', p_ids, 'status', p_status, 'nota', left(coalesce(p_note, ''), 200)));
  return n;
end $$;

/* ───────── 3) lotes de correção da taxonomia ───────── */
create table if not exists public.taxonomy_proposals (
  id bigint generated always as identity primary key,
  batch_id uuid not null,
  issue_id bigint references public.read_issues(id) on delete set null,
  action text not null check (action in ('encaixar_em_no', 'criar_no', 'mover_produto', 'vincular_codigo', 'cadastrar_produto')),
  subject text not null default '',
  target_path text not null default '',
  payload jsonb not null default '{}'::jsonb,
  reason text not null default '',
  status text not null default 'proposto' check (status in ('proposto', 'aprovado', 'rejeitado', 'aplicado')),
  created_by text not null default 'claude',
  created_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz,
  applied_at timestamptz,
  backup_ref text
);
create index if not exists taxonomy_proposals_batch on public.taxonomy_proposals (batch_id, status);
alter table public.taxonomy_proposals enable row level security;

create or replace function public.admin_proposals(p_status text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  perform public._assert_admin();
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'lote', p.batch_id, 'issue', p.issue_id, 'acao', p.action, 'assunto', p.subject, 'destino', p.target_path,
      'detalhe', p.payload, 'motivo', p.reason, 'status', p.status, 'por', p.created_by, 'em', p.created_at, 'aplicado_em', p.applied_at
    ) order by p.created_at desc, p.id), '[]'::jsonb) into r
  from (select * from taxonomy_proposals where p_status is null or status = p_status order by created_at desc limit 500) p;
  return r;
end $$;

create or replace function public.admin_proposal_decide(p_ids bigint[], p_status text) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  perform public._assert_admin();
  if p_status not in ('aprovado', 'rejeitado') then raise exception 'status inválido'; end if;
  if p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 200 then raise exception 'lista inválida'; end if;
  update taxonomy_proposals set status = p_status, decided_by = auth.uid(), decided_at = now() where id = any(p_ids) and status = 'proposto';
  get diagnostics n = row_count;
  insert into admin_audit_log(admin_id, action, details)
  values (auth.uid(), 'lote_taxonomia_' || p_status, jsonb_build_object('ids', p_ids));
  return n;
end $$;

/* ───────── permissões ───────── */
revoke all on function public.report_read_issues(jsonb) from public, anon;
revoke all on function public.admin_issues(text, integer) from public, anon;
revoke all on function public.admin_issue_set(bigint[], text, text) from public, anon;
revoke all on function public.admin_proposals(text) from public, anon;
revoke all on function public.admin_proposal_decide(bigint[], text) from public, anon;
revoke all on function public.admin_user_statuses() from public, anon;
revoke all on function public.admin_set_user_status(uuid, text, text) from public, anon;
grant execute on function public.report_read_issues(jsonb) to authenticated;
grant execute on function public.admin_issues(text, integer) to authenticated;
grant execute on function public.admin_issue_set(bigint[], text, text) to authenticated;
grant execute on function public.admin_proposals(text) to authenticated;
grant execute on function public.admin_proposal_decide(bigint[], text) to authenticated;
grant execute on function public.admin_user_statuses() to authenticated;
grant execute on function public.admin_set_user_status(uuid, text, text) to authenticated;
