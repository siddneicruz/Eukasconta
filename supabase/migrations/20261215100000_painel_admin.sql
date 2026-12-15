-- Painel do administrador: um único RPC só-leitura, que só o administrador consegue chamar.
-- Não altera nenhum dado; só cria funções. O corpo fica em _admin_dashboard_data (sem acesso para ninguém além do dono do banco).
create or replace function public._admin_dashboard_data(p_days int default 30)
returns jsonb language sql stable security definer set search_path = public as $$
with
 lim as (select (now() - make_interval(days => greatest(1, least(coalesce(p_days,30), 365)))) as since),
 ue as (select * from usage_events, lim where created_at >= lim.since),
 r as (select * from receipts, lim where created_at >= lim.since)
select jsonb_build_object(
  'generated_at', now(),
  'days', p_days,
  'totals', jsonb_build_object(
    'users', (select count(*) from profiles),
    'users_with_receipts', (select count(distinct user_id) from receipts),
    'receipts', (select count(*) from receipts),
    'items', (select count(*) from receipt_items),
    'items_matched', (select count(*) from receipt_items where master_product_id is not null),
    'master_products', (select count(*) from master_products),
    'stores', (select count(*) from establishments),
    'credits_outstanding', (select coalesce(sum(balance),0) from read_credits)
  ),
  'reads_by_day', (select coalesce(jsonb_agg(x order by x->>'dia'), '[]') from (
      select jsonb_build_object('dia', (created_at at time zone 'America/Sao_Paulo')::date, 'n', count(*), 'falhas', count(*) filter (where ok is false),
        'tok_in', coalesce(sum(tokens_in),0), 'tok_out', coalesce(sum(tokens_out),0), 'usd', round(coalesce(sum(cost_usd),0)::numeric,5),
        'users', count(distinct user_id), 'pagas_em_credito', count(*) filter (where charged)) x
      from ue group by (created_at at time zone 'America/Sao_Paulo')::date) t),
  'reads_by_kind', (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'n', n, 'usd', usd)), '[]') from (
      select kind, count(*) n, round(coalesce(sum(cost_usd),0)::numeric,5) usd from ue group by kind order by 2 desc) t),
  'receipts_by_day', (select coalesce(jsonb_agg(x order by x->>'dia'), '[]') from (
      select jsonb_build_object('dia', (created_at at time zone 'America/Sao_Paulo')::date, 'n', count(*), 'users', count(distinct user_id), 'total', round(coalesce(sum(total_amount),0)::numeric,2)) x
      from r group by (created_at at time zone 'America/Sao_Paulo')::date) t),
  'by_city', (select coalesce(jsonb_agg(jsonb_build_object('cidade', cidade, 'uf', uf, 'cupons', cupons, 'usuarios', usuarios, 'total', total) order by cupons desc), '[]') from (
      select coalesce(nullif(trim(city),''),'(sem cidade)') cidade, coalesce(state,'') uf, count(*) cupons, count(distinct user_id) usuarios, round(coalesce(sum(total_amount),0)::numeric,2) total
      from receipts group by 1, 2 order by count(*) desc limit 30) t),
  'by_class', (select coalesce(jsonb_agg(jsonb_build_object('classe', classe, 'itens', itens, 'total', total, 'sem_cadastro', sem_cadastro) order by itens desc), '[]') from (
      select coalesce(nullif(split_part(coalesce(category,''),' - ',1),''),'(sem categoria)') classe, count(*) itens, round(coalesce(sum(total_price),0)::numeric,2) total,
        count(*) filter (where master_product_id is null) sem_cadastro
      from receipt_items group by 1 order by count(*) desc limit 30) t),
  'unmatched_items', (select coalesce(jsonb_agg(x), '[]') from (
      select jsonb_build_object('descricao', description, 'vezes', count(*), 'categoria', max(category), 'lojas', count(distinct receipt_id)) x
      from receipt_items where master_product_id is null and coalesce(description,'') <> ''
      group by description order by count(*) desc limit 40) t),
  'ean_rejects', (select coalesce(jsonb_agg(x), '[]') from (
      select jsonb_build_object('ean', ean, 'motivo', reason, 'origem', source, 'descricao', description, 'em', created_at) x from ean_rejects order by created_at desc limit 30) t),
  'submissions', (select coalesce(jsonb_agg(x), '[]') from (
      select jsonb_build_object('id', id, 'ean', ean, 'nome', name, 'marca', brand, 'status', status, 'em', created_at) x from product_submissions order by created_at desc limit 30) t),
  'tax_suggestions', (select coalesce(jsonb_agg(x), '[]') from (
      select jsonb_build_object('id', id, 'nome', name, 'caminho', parent_path, 'produto', product_description, 'status', status, 'em', created_at) x from taxonomy_suggestions where status = 'pending' or status is null order by created_at desc limit 30) t),
  'findings', (select coalesce(jsonb_agg(x), '[]') from (
      select jsonb_build_object('id', id, 'tipo', kind, 'a', subject_a, 'b', subject_b, 'forca', strength, 'motivo', reason, 'status', status, 'em', created_at) x from audit_findings where status is distinct from 'resolved' order by created_at desc limit 30) t),
  'videos_by_day', (select coalesce(jsonb_agg(x order by x->>'dia'), '[]') from (
      select jsonb_build_object('dia', (created_at at time zone 'America/Sao_Paulo')::date, 'n', count(*), 'users', count(distinct user_id)) x
      from video_rewards, lim where created_at >= lim.since group by (created_at at time zone 'America/Sao_Paulo')::date) t),
  'videos_total', (select count(*) from video_rewards),
  'active_users_7d', (select count(distinct user_id) from receipts where created_at >= now() - interval '7 days')
);
$$;
revoke all on function public._admin_dashboard_data(int) from public, anon, authenticated;

create or replace function public.admin_dashboard(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles where id = auth.uid() and role = 'admin') then raise exception 'apenas administrador'; end if;
  return public._admin_dashboard_data(p_days);
end $$;
revoke all on function public.admin_dashboard(int) from public, anon;
grant execute on function public.admin_dashboard(int) to authenticated;
