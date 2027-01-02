import React, { useMemo } from 'react';
import { Receipt } from '../types';
import { isOffDept } from '../services/offMarket';
import { buildCompareOptions, matcherFor } from '../services/categoryCompare';
import { buildGoalMonth, GOALS_KEY } from './GoalsPanel';
import { fold } from '../services/itemSearch';

/* Resumo gerencial do Início: uma frase que já diz se o mês está bom e poucos cartões com número grande.
   Só lê os cupons (nada novo é gravado). O mês é o atual; sem compras nele, o último mês com compras. */

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const brl = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(v);
const brl2 = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
const ym = (y: number, m: number) => `${y}-${String(m + 1).padStart(2, '0')}`;

const readGoals = (): Record<string, number> => {
  try { const v = JSON.parse(localStorage.getItem(GOALS_KEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
};

interface Props { receipts: Receipt[]; onGoals: () => void; today?: Date }

const HomeSummary: React.FC<Props> = ({ receipts, onGoals, today = new Date() }) => {
  const s = useMemo(() => {
    const has = (p: string) => receipts.some(r => r.date?.startsWith(p));
    let y = today.getFullYear(), m = today.getMonth();
    if (!has(ym(y, m))) {
      const last = receipts.map(r => r.date || '').filter(d => /^\d{4}-\d{2}/.test(d)).sort().pop();
      if (!last) return null;
      y = Number(last.slice(0, 4)); m = Number(last.slice(5, 7)) - 1;
    }
    const isCurrent = today.getFullYear() === y && today.getMonth() === m;
    const days = new Date(y, m + 1, 0).getDate();
    const elapsed = isCurrent ? today.getDate() : days;
    const py = m === 0 ? y - 1 : y, pm = m === 0 ? 11 : m - 1;
    const prevDays = new Date(py, pm + 1, 0).getDate();

    const sumMonth = (yy: number, mm: number, upTo: number) => {
      let total = 0, off = 0;
      const byDept = new Map<string, number>();
      receipts.forEach(r => {
        if (!r.date?.startsWith(ym(yy, mm))) return;
        if (Number(r.date.slice(8, 10)) > upTo) return;
        (r.items || []).forEach(i => {
          const v = Number(i.totalPrice) || 0;
          total += v;
          if (isOffDept(i.category)) off += v;
          else { const d = String(i.category || 'Sem categoria').split(' - ')[0]; byDept.set(d, (byDept.get(d) || 0) + v); }
        });
      });
      return { total, off, byDept };
    };
    const cur = sumMonth(y, m, days);
    const prev = sumMonth(py, pm, Math.min(elapsed, prevDays));
    const top = [...cur.byDept.entries()].sort((a, b) => b[1] - a[1])[0];
    const market = cur.total - cur.off;

    // metas: mesma conta da aba Metas
    const goals = readGoals();
    const monthReceipts = receipts.filter(r => r.date?.startsWith(ym(y, m)));
    const opts = buildCompareOptions(receipts, monthReceipts);
    const byFull = new Map(opts.map(o => [fold(o.full), o]));
    let okGoals = 0, overGoals = 0, riskGoals = 0;
    Object.entries(goals).forEach(([key, val]) => {
      const goal = Number(val) || 0; const opt = byFull.get(fold(key));
      if (!goal || !opt) return;
      const g = buildGoalMonth(receipts, matcherFor(opt.id), y, m, goal, today);
      if (g.total > goal) overGoals++;
      else if (g.projection !== null && g.projection > goal) riskGoals++;
      else okGoals++;
    });

    return {
      y, m, isCurrent, elapsed, total: cur.total, market, off: cur.off, prevTotal: prev.total,
      perDay: elapsed > 0 ? cur.total / elapsed : 0, prevPerDay: Math.min(elapsed, prevDays) > 0 ? prev.total / Math.min(elapsed, prevDays) : 0,
      topName: top?.[0] || '', topValue: top?.[1] || 0,
      okGoals, riskGoals, overGoals, nGoals: okGoals + riskGoals + overGoals,
    };
  }, [receipts, today]);

  if (!s) return null;
  const month = MONTHS[s.m];
  const diff = s.prevTotal > 0 ? ((s.total - s.prevTotal) / s.prevTotal) * 100 : null;
  const headline = diff === null
    ? `Você gastou ${brl(s.total)} em ${month}`
    : `Você gastou ${brl(s.total)} em ${month}, ${Math.abs(diff) < 1 ? 'o mesmo que' : `${Math.abs(Math.round(diff))}% ${diff < 0 ? 'a menos que' : 'a mais que'}`} no mesmo período do mês anterior`;
  const good = diff !== null && diff <= 0;

  const Card: React.FC<{ label: string; value: string; note?: string; tone?: 'good' | 'bad' | 'warn'; onClick?: () => void; t: string }> = ({ label, value, note, tone, onClick, t }) => (
    <button type="button" onClick={onClick} disabled={!onClick} data-testid={t}
      className="flex flex-col items-start justify-start text-left rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3.5 min-w-0 disabled:cursor-default active:scale-[0.98] transition-transform">
      <span className="block text-xs text-zinc-400">{label}</span>
      <span className={`block mt-1 text-2xl font-sans font-bold tracking-tight tabular-nums truncate ${tone === 'good' ? 'text-emerald-400' : tone === 'bad' ? 'text-[#F28468]' : tone === 'warn' ? 'text-luxury-gold' : 'text-white'}`}>{value}</span>
      {note && <span className="block mt-0.5 text-xs text-zinc-500 leading-snug">{note}</span>}
    </button>
  );

  const goalsTone = s.overGoals > 0 ? 'bad' : s.riskGoals > 0 ? 'warn' : 'good';
  const goalsValue = s.nGoals === 0 ? 'Sem metas' : s.overGoals > 0 ? `${s.overGoals} estourada${s.overGoals > 1 ? 's' : ''}` : s.riskGoals > 0 ? `${s.riskGoals} em risco` : 'No ritmo';
  const goalsNote = s.nGoals === 0 ? 'Toque para criar a primeira' : `${s.nGoals} meta${s.nGoals > 1 ? 's' : ''} · ${s.okGoals} no ritmo`;

  return (
    <section className="mb-6" data-testid="home-summary" aria-label={`Resumo de ${month}`}>
      <h2 className="font-sans text-xl md:text-2xl font-bold text-white leading-snug tracking-tight mb-3">{headline}</h2>
      <div className="grid grid-cols-2 gap-3">
        <Card t="sum-total" label={`Gasto em ${month}`} value={brl(s.total)} note={s.off > 0 ? `Mercado ${brl(s.market)} · fora do mercado ${brl(s.off)}` : 'Tudo em mercado'} />
        <Card t="sum-vs" label="Média por dia" value={brl2(s.perDay)} tone={s.prevPerDay > 0 ? (s.perDay <= s.prevPerDay ? 'good' : 'bad') : undefined}
          note={s.prevPerDay > 0 ? `Mês anterior: ${brl2(s.prevPerDay)} por dia` : `${s.elapsed} dia${s.elapsed > 1 ? 's' : ''} no mês`} />
        <Card t="sum-top" label="Maior categoria" value={s.topName || '—'} note={s.topName ? `${brl(s.topValue)} · ${Math.round((s.topValue / Math.max(1, s.market)) * 100)}% do mercado` : undefined} />
        <Card t="sum-goals" label="Metas do mês" value={goalsValue} tone={s.nGoals ? goalsTone : undefined} note={goalsNote} onClick={onGoals} />
      </div>
      {diff !== null && <p className={`mt-2 text-xs ${good ? 'text-emerald-400/80' : 'text-zinc-500'}`}>{s.isCurrent ? `Comparado com os primeiros ${s.elapsed} dias do mês anterior (${brl(s.prevTotal)}).` : `Mês anterior inteiro: ${brl(s.prevTotal)}.`}</p>}
    </section>
  );
};

export default HomeSummary;
