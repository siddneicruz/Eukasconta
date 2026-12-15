import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { X, RefreshCw, Loader2, Search, ExternalLink } from 'lucide-react';
import { supabase } from '../services/supabaseClient';

/* Painel do administrador: só leitura. Os números vêm de um único RPC (admin_dashboard) que o banco só entrega ao administrador. */

type Row = Record<string, any>;
interface Data {
  generated_at: string; days: number;
  totals: Row; reads_by_day: Row[]; reads_by_kind: Row[]; receipts_by_day: Row[]; by_city: Row[]; by_class: Row[];
  unmatched_items: Row[]; ean_rejects: Row[]; submissions: Row[]; tax_suggestions: Row[]; findings: Row[];
  videos_by_day: Row[]; videos_total: number; active_users_7d: number;
}

const fold = (s: string) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const title = (s: string) => s.toLowerCase().replace(/(^|\s)\S/g, m => m.toUpperCase());
const brl = (n: number) => `R$ ${n.toFixed(2).replace('.', ',')}`;
const usd = (n: number) => `US$ ${n.toFixed(4)}`;
const num = (n: number) => Number(n || 0).toLocaleString('pt-BR');

// junta "SAO CARLOS", "São Carlos" e "Sao Carlos"
const mergeBy = (rows: Row[], key: string, sums: string[], extra?: string): Row[] => {
  const m = new Map<string, Row>();
  for (const r of rows) {
    const k = fold(r[key]) + (extra ? '|' + fold(r[extra]) : '');
    const cur = m.get(k);
    if (!cur) { m.set(k, { ...r, [key]: r[key] === r[key].toUpperCase() ? title(r[key]) : r[key] }); continue; }
    for (const s of sums) cur[s] = Number(cur[s] || 0) + Number(r[s] || 0);
    if (r.usuarios != null) cur.usuarios = Math.max(cur.usuarios, r.usuarios);
  }
  return [...m.values()];
};

const Card: React.FC<{ label: string; value: string; hint?: string }> = ({ label, value, hint }) => (
  <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4">
    <div className="text-[10px] uppercase tracking-[0.12em] text-zinc-500">{label}</div>
    <div className="mt-1 text-2xl font-serif text-white">{value}</div>
    {hint && <div className="mt-1 text-[11px] text-zinc-500">{hint}</div>}
  </div>
);

const Bars: React.FC<{ rows: { label: string; v: number }[]; fmt?: (n: number) => string }> = ({ rows, fmt = num }) => {
  const max = Math.max(1, ...rows.map(r => r.v));
  if (!rows.length) return <div className="text-xs text-zinc-500 py-3">Sem dados no período.</div>;
  return (
    <div className="space-y-1.5">
      {rows.map(r => (
        <div key={r.label} className="flex items-center gap-2 text-xs">
          <div className="w-28 shrink-0 truncate text-zinc-400" title={r.label}>{r.label}</div>
          <div className="flex-1 h-3 rounded-full bg-white/5 overflow-hidden"><div className="h-full bg-luxury-gold/70" style={{ width: `${Math.max(2, (r.v / max) * 100)}%` }} /></div>
          <div className="w-20 shrink-0 text-right text-zinc-300">{fmt(r.v)}</div>
        </div>
      ))}
    </div>
  );
};

const Section: React.FC<{ title: string; children: React.ReactNode; note?: string }> = ({ title: t, children, note }) => (
  <section className="rounded-2xl bg-white/[0.02] border border-white/10 p-4">
    <h3 className="text-sm font-bold text-white">{t}</h3>
    {note && <p className="text-[11px] text-zinc-500 mt-0.5">{note}</p>}
    <div className="mt-3">{children}</div>
  </section>
);

const AdminDashboard: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  // previsão de vídeos: parâmetros que você muda
  const [ecpm, setEcpm] = useState(5);          // US$ por mil vídeos
  const [rate, setRate] = useState(5.5);        // R$ por US$
  const [users, setUsers] = useState(100);
  const [vpu, setVpu] = useState(1);            // vídeos por usuário por dia

  const load = useCallback(async () => {
    setBusy(true);
    const { data: d, error } = await supabase.rpc('admin_dashboard', { p_days: days });
    if (error) setErr(error.message.includes('apenas administrador') ? 'Esta conta não é de administrador.' : error.message);
    else { setErr(null); setData(d as Data); }
    setBusy(false);
  }, [days]);

  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);

  const v = useMemo(() => {
    if (!data) return null;
    const tot = (k: string) => data.reads_by_day.reduce((a, r) => a + Number(r[k] || 0), 0);
    const reads = tot('n'), cost = tot('usd');
    const cities = mergeBy(data.by_city, 'cidade', ['cupons', 'total'], 'uf').sort((a, b) => b.cupons - a.cupons);
    const classes = mergeBy(data.by_class, 'classe', ['itens', 'total', 'sem_cadastro']).sort((a, b) => b.itens - a.itens);
    const t = data.totals;
    const matchPct = t.items ? Math.round((t.items_matched / t.items) * 100) : 0;
    const monthly = users * vpu * 30 * (ecpm / 1000) * rate;                 // ganho do mês com vídeos
    const costMonthly = users * 5 * 30 * (reads ? cost / reads : 0.0019) * rate; // custo se todos usarem as 5 leituras grátis
    return { reads, cost, tokIn: tot('tok_in'), tokOut: tot('tok_out'), fails: tot('falhas'), cities, classes, matchPct, monthly, costMonthly };
  }, [data, ecpm, rate, users, vpu]);

  const unmatched = useMemo(() => (data?.unmatched_items || []).filter(r => !q || fold(r.descricao).includes(fold(q))), [data, q]);

  return (
    <div className="fixed inset-0 z-[90] bg-[#0b0b0d] overflow-y-auto" role="dialog" aria-modal="true" data-testid="admin-dashboard">
      <div className="max-w-5xl mx-auto p-4 pb-16 space-y-4">
        <div className="flex items-center justify-between gap-3 sticky top-0 bg-[#0b0b0d]/95 backdrop-blur py-2 z-10">
          <div>
            <h2 className="text-xl font-serif text-white">Painel do administrador</h2>
            <div className="text-[11px] text-zinc-500">{data ? `Atualizado às ${new Date(data.generated_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · renova sozinho a cada minuto` : 'Carregando...'}</div>
          </div>
          <div className="flex items-center gap-2">
            <select value={days} onChange={e => setDays(Number(e.target.value))} className="rounded-xl bg-white/5 border border-white/10 text-xs text-zinc-200 px-2 py-2" aria-label="Período">
              <option value={7}>7 dias</option><option value={30}>30 dias</option><option value={90}>90 dias</option><option value={365}>1 ano</option>
            </select>
            <button onClick={load} aria-label="Atualizar" className="p-2 rounded-xl bg-white/5 border border-white/10 text-zinc-300">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}</button>
            <button onClick={onClose} aria-label="Fechar" className="p-2 rounded-xl bg-white/5 border border-white/10 text-zinc-300"><X className="w-4 h-4" /></button>
          </div>
        </div>

        {err && <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-sm text-red-300">{err}</div>}
        {data && v && (<>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Card label="Usuários" value={num(data.totals.users)} hint={`${num(data.active_users_7d)} ativos nos últimos 7 dias`} />
            <Card label="Cupons" value={num(data.totals.receipts)} hint={`${num(data.totals.items)} itens`} />
            <Card label="Itens reconhecidos" value={`${v.matchPct}%`} hint={`${num(data.totals.items - data.totals.items_matched)} sem cadastro`} />
            <Card label="Produtos na tabela mãe" value={num(data.totals.master_products)} hint={`${num(data.totals.stores)} lojas`} />
            <Card label={`Leituras (${days}d)`} value={num(v.reads)} hint={v.fails ? `${v.fails} com falha` : 'sem falhas'} />
            <Card label="Tokens" value={num(v.tokIn + v.tokOut)} hint={`${num(v.tokIn)} entrada · ${num(v.tokOut)} saída`} />
            <Card label="Custo de IA" value={usd(v.cost)} hint={`${brl(v.cost * rate)} · ${v.reads ? usd(v.cost / v.reads) : '—'} por leitura`} />
            <Card label="Créditos em circulação" value={num(data.totals.credits_outstanding)} hint={`${num(data.videos_total)} vídeos assistidos no total`} />
          </div>

          <div className="grid md:grid-cols-2 gap-3">
            <Section title="Leituras por dia"><Bars rows={data.reads_by_day.slice(-14).map(r => ({ label: String(r.dia).slice(5), v: r.n }))} /></Section>
            <Section title="Custo de IA por dia (US$)"><Bars rows={data.reads_by_day.slice(-14).map(r => ({ label: String(r.dia).slice(5), v: Number(r.usd) }))} fmt={n => n.toFixed(4)} /></Section>
            <Section title="Cupons por cidade" note="Nomes iguais com maiúsculas/acentos diferentes foram juntados.">
              <Bars rows={v.cities.slice(0, 10).map(c => ({ label: `${c.cidade}${c.uf ? '/' + c.uf : ''}`, v: c.cupons }))} />
            </Section>
            <Section title="Itens por classe de produto"><Bars rows={v.classes.slice(0, 10).map(c => ({ label: c.classe, v: c.itens }))} /></Section>
          </div>

          <Section title="Gasto por cidade" note="Cupons, usuários e valor total lido.">
            <div className="overflow-x-auto"><table className="w-full text-xs text-left">
              <thead className="text-zinc-500"><tr><th className="py-1">Cidade</th><th>Cupons</th><th>Usuários</th><th className="text-right">Total</th></tr></thead>
              <tbody className="text-zinc-300">{v.cities.map((c, i) => <tr key={i} className="border-t border-white/5"><td className="py-1">{c.cidade}{c.uf ? `/${c.uf}` : ''}</td><td>{num(c.cupons)}</td><td>{c.usuarios}</td><td className="text-right">{brl(Number(c.total))}</td></tr>)}</tbody>
            </table></div>
          </Section>

          <Section title="Itens sem cadastro (a procurar e corrigir)" note="Itens lidos que não bateram com a tabela mãe, do mais repetido ao menos. Procure o código de barras e me peça para corrigir.">
            <div className="relative mb-2"><Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-zinc-500" />
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="Filtrar por nome" className="w-full rounded-xl bg-white/5 border border-white/10 pl-8 pr-3 py-2 text-xs text-zinc-100" /></div>
            <ul className="divide-y divide-white/5 text-xs">
              {unmatched.map((r, i) => (
                <li key={i} className="py-1.5 flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-zinc-200" title={r.descricao}>{r.descricao}</span>
                  <span className="shrink-0 text-zinc-500">{r.vezes}× · {r.categoria || '—'}</span>
                  <a href={`https://www.google.com/search?q=${encodeURIComponent(r.descricao + ' código de barras EAN')}`} target="_blank" rel="noreferrer" className="shrink-0 text-luxury-gold" aria-label="Procurar na web"><ExternalLink className="w-3.5 h-3.5" /></a>
                </li>
              ))}
              {!unmatched.length && <li className="py-3 text-zinc-500">Nada encontrado.</li>}
            </ul>
          </Section>

          <div className="grid md:grid-cols-2 gap-3">
            <Section title={`Códigos recusados (${data.ean_rejects.length})`}>
              <ul className="text-xs divide-y divide-white/5">{data.ean_rejects.map((r, i) => <li key={i} className="py-1.5 text-zinc-300">{r.ean} <span className="text-zinc-500">· {r.motivo}</span></li>)}
                {!data.ean_rejects.length && <li className="py-2 text-zinc-500">Nenhum.</li>}</ul>
            </Section>
            <Section title={`Produtos sugeridos por usuários (${data.submissions.length})`}>
              <ul className="text-xs divide-y divide-white/5">{data.submissions.map((r, i) => <li key={i} className="py-1.5 text-zinc-300">{r.nome || r.ean} <span className="text-zinc-500">· {r.marca || '—'} · {r.status}</span></li>)}
                {!data.submissions.length && <li className="py-2 text-zinc-500">Nenhum.</li>}</ul>
            </Section>
            <Section title={`Sugestões de taxonomia (${data.tax_suggestions.length})`}>
              <ul className="text-xs divide-y divide-white/5">{data.tax_suggestions.map((r, i) => <li key={i} className="py-1.5 text-zinc-300">{r.nome} <span className="text-zinc-500">· {(r.caminho || []).join(' › ')}</span></li>)}
                {!data.tax_suggestions.length && <li className="py-2 text-zinc-500">Nenhuma pendente.</li>}</ul>
            </Section>
            <Section title={`Achados do fiscalizador (${data.findings.length})`} note="O Claude só sugere; nada muda sem o seu OK.">
              <ul className="text-xs divide-y divide-white/5">{data.findings.map((r, i) => <li key={i} className="py-1.5 text-zinc-300">{r.tipo}: {r.a}{r.b ? ` × ${r.b}` : ''} <span className="text-zinc-500">· {r.motivo || r.forca}</span></li>)}
                {!data.findings.length && <li className="py-2 text-zinc-500">Nenhum aberto.</li>}</ul>
            </Section>
          </div>

          <Section title="Previsão de ganho com vídeos" note={`Hoje: ${num(data.videos_total)} vídeos assistidos (modo de teste, sem receita). Ajuste as premissas para simular.`}>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs text-zinc-400">
              {[['Usuários ativos', users, setUsers, 1], ['Vídeos por usuário/dia', vpu, setVpu, 0.1], ['eCPM (US$ por mil)', ecpm, setEcpm, 0.5], ['Cotação (R$/US$)', rate, setRate, 0.1]].map(([l, val, set, step]: any) => (
                <label key={l} className="space-y-1"><span>{l}</span>
                  <input type="number" min={0} step={step} value={val} onChange={e => set(Number(e.target.value) || 0)} className="w-full rounded-xl bg-white/5 border border-white/10 px-3 py-2 text-zinc-100" /></label>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-3 mt-3">
              <Card label="Ganho/mês" value={brl(v.monthly)} />
              <Card label="Custo de IA/mês" value={brl(v.costMonthly)} hint="se todos usarem as 5 leituras grátis/dia" />
              <Card label="Saldo/mês" value={brl(v.monthly - v.costMonthly)} />
            </div>
          </Section>
        </>)}
        {!data && !err && <div className="py-10 flex justify-center text-zinc-500"><Loader2 className="w-5 h-5 animate-spin" /></div>}
      </div>
    </div>
  );
};

export default AdminDashboard;
