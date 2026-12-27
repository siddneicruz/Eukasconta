import React from 'react';
import { ScanLine, PencilLine, ShoppingCart, Target } from 'lucide-react';

// Redesign v2: atalhos redondos do Início.
// Só interface — cada botão chama uma função que já existia no app.

export const HomeShortcuts: React.FC<{
  onScan: () => void; onManual: () => void; onList: () => void; onGoals: () => void;
}> = ({ onScan, onManual, onList, onGoals }) => {
  const items = [
    { label: 'Escanear', icon: ScanLine, on: onScan, gold: true, t: 'shortcut-scan' },
    { label: 'Lançar', icon: PencilLine, on: onManual, t: 'shortcut-manual' },
    { label: 'Lista', icon: ShoppingCart, on: onList, t: 'shortcut-list' },
    { label: 'Metas', icon: Target, on: onGoals, t: 'shortcut-goals' },
  ];
  return (
    <div className="md:hidden grid grid-cols-4 gap-2 mb-5" data-testid="home-shortcuts">
      {items.map(it => (
        <button key={it.label} onClick={it.on} data-testid={it.t} className="flex flex-col items-center gap-2 min-h-[76px] active:scale-95 transition-transform" aria-label={it.label}>
          <span className={`relative w-14 h-14 rounded-full flex items-center justify-center border ${it.gold ? 'border-transparent text-[#1A1405]' : 'bg-zinc-900 border-white/10 text-luxury-gold'}`}
            style={it.gold ? { background: 'linear-gradient(135deg,#F5DB88,#DDB94B 55%,#B38A2B)' } : undefined}>
            <it.icon className="w-6 h-6" />
          </span>
          <span className="text-xs font-medium text-zinc-300 max-w-full truncate">{it.label}</span>
        </button>
      ))}
    </div>
  );
};

// Início sem nenhum cupom: em vez de gráficos zerados, um convite direto para o primeiro passo.
export const EmptyHome: React.FC<{ onScan: () => void; onManual: () => void }> = ({ onScan, onManual }) => (
  <div className="md:hidden rounded-[2rem] border border-white/10 bg-white/[0.03] px-6 py-10 text-center" data-testid="home-empty">
    <span className="mx-auto mb-5 w-20 h-20 rounded-full flex items-center justify-center text-[#1A1405]"
      style={{ background: 'linear-gradient(135deg,#F5DB88,#DDB94B 55%,#B38A2B)' }}>
      <ScanLine className="w-9 h-9" />
    </span>
    <h2 className="font-sans text-xl font-bold text-white">Escaneie seu primeiro cupom</h2>
    <p className="mt-2 text-sm text-zinc-400">Aponte a câmera para o cupom fiscal e o app organiza seus gastos por categoria, loja e produto.</p>
    <button onClick={onScan} data-testid="empty-scan" className="mt-6 w-full h-12 rounded-full font-bold text-[#1A1405] active:scale-95 transition-transform"
      style={{ background: 'linear-gradient(135deg,#F5DB88,#DDB94B 55%,#B38A2B)' }}>Escanear cupom</button>
    <button onClick={onManual} className="mt-3 text-sm font-semibold text-luxury-gold py-2">ou lançar uma compra à mão</button>
  </div>
);
