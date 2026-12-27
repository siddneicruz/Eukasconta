import React from 'react';
import { X, Terminal, Sparkles, Bell, Map as MapIcon, ShoppingCart, KeyRound, TrendingUp, Sun, Moon } from 'lucide-react';
import { ViewState } from '../types';
import { getActiveProvider } from '../services/keyStorageService';
import { AppMark, PDLogo } from './Brand';

interface SideDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  view: ViewState | 'manual_entry';
  setView: (v: ViewState) => void;
  onOpenDiagnostics: () => void;
  isAdmin?: boolean;
  onOpenMaster?: () => void;
  onQuotes?: () => void;
  theme?: string;
  onToggleTheme?: () => void;
}

interface DrawerItem {
  id: ViewState;
  label: string;
  icon: React.ElementType;
}

// Início, Escanear, Compras, Análises e Ajustes já estão no rodapé (celular) e no topo (computador): o menu não os repete.
// Fica só o que não tem lugar fixo na barra.
const SECTIONS: { title: string; items: DrawerItem[] }[] = [
  { title: 'Atalhos', items: [
    { id: 'map', label: 'Mapa', icon: MapIcon },
    { id: 'shopping', label: 'Lista de compras', icon: ShoppingCart },
    { id: 'alerts', label: 'Avisos e alertas', icon: Bell },
  ]},
];

const PROVIDER_LABEL: Record<string, string> = { gemini: 'Google Gemini', anthropic: 'Anthropic Claude', openai: 'OpenAI', openrouter: 'OpenRouter' };

// Menu lateral estilo apps de finanças de referência: cabeçalho com a marca,
// seções agrupadas com título pequeno, item ativo com fundo destacado.
// Não repete a navegação do topo/rodapé: abre por cima de qualquer tela, via o ícone de menu no cabeçalho.
const SideDrawer: React.FC<SideDrawerProps> = ({ isOpen, onClose, view, setView, onOpenDiagnostics, isAdmin, onOpenMaster, onQuotes, theme, onToggleTheme }) => {
  const activeProvider = getActiveProvider();

  const go = (id: ViewState) => {
    setView(id);
    onClose();
  };

  return (
    <>
      <div
        className={`fixed inset-0 z-[600] bg-black/70 backdrop-blur-sm transition-opacity duration-300 ${isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`}
        onClick={onClose}
      />
      <aside
        className={`fixed top-0 left-0 bottom-0 z-[601] w-[85%] max-w-[320px] bg-zinc-950 border-r border-white/10 shadow-2xl transition-transform duration-300 ease-out flex flex-col ${isOpen ? 'translate-x-0' : '-translate-x-full'}`}
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className="flex items-center justify-between gap-3 p-6 border-b border-white/5">
          <div className="flex items-center gap-3 min-w-0">
            <AppMark className="h-12 w-auto shrink-0" />
            <div className="min-w-0">
              <h2 className="font-sans text-base font-bold text-white truncate">Eukasconta</h2>
              <span className="inline-flex items-center gap-1.5 mt-1 px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-[11px] font-bold uppercase tracking-[0.08em] text-zinc-400">
                <Sparkles className="w-2.5 h-2.5 text-luxury-gold" /> {PROVIDER_LABEL[activeProvider] || activeProvider}
              </span>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg text-zinc-500 hover:text-white hover:bg-white/10 transition-all shrink-0" aria-label="Fechar menu">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-6">
          {SECTIONS.map(section => (
            <div key={section.title}>
              <h3 className="px-3 mb-2 text-[11px] font-bold uppercase tracking-[0.1em] text-zinc-500">{section.title}</h3>
              <div className="space-y-1">
                {section.items.map(item => {
                  const isActive = view === item.id;
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      onClick={() => go(item.id)}
                      className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl transition-all text-left ${isActive ? 'bg-luxury-gold/10 text-luxury-gold' : 'text-zinc-300 hover:bg-white/5'}`}
                    >
                      <Icon className={`w-4.5 h-4.5 shrink-0 ${isActive ? 'text-luxury-gold' : 'text-zinc-500'}`} />
                      <span className="text-[13px] font-bold tracking-tight">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          {(onQuotes || onToggleTheme) && (
            <div>
              <h3 className="px-3 mb-2 text-[11px] font-bold tracking-[0.04em] text-zinc-500">Mais</h3>
              <div className="space-y-1">
                {onQuotes && (
                  <button onClick={() => { onQuotes(); onClose(); }} className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl transition-all text-left text-zinc-300 hover:bg-white/5">
                    <TrendingUp className="w-4.5 h-4.5 shrink-0 text-zinc-500" />
                    <span className="text-[13px] font-bold tracking-tight">Cotação do mercado</span>
                  </button>
                )}
                {onToggleTheme && (
                  <button onClick={() => { onToggleTheme(); onClose(); }} data-testid="drawer-theme" className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl transition-all text-left text-zinc-300 hover:bg-white/5">
                    {theme === 'dark' ? <Sun className="w-4.5 h-4.5 shrink-0 text-zinc-500" /> : <Moon className="w-4.5 h-4.5 shrink-0 text-zinc-500" />}
                    <span className="text-[13px] font-bold tracking-tight">{theme === 'dark' ? 'Tema claro' : 'Tema escuro'}</span>
                  </button>
                )}
              </div>
            </div>
          )}
          {isAdmin && onOpenMaster && (
            <div>
              <h3 className="px-3 mb-2 text-[11px] font-bold uppercase tracking-[0.1em] text-zinc-500">Administrador</h3>
              <button onClick={() => { onOpenMaster(); onClose(); }} data-testid="drawer-master"
                className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl transition-all text-left text-zinc-300 hover:bg-white/5">
                <KeyRound className="w-4.5 h-4.5 shrink-0 text-luxury-gold" />
                <span className="text-[13px] font-bold tracking-tight">Tabela mãe (importar planilha)</span>
              </button>
            </div>
          )}
        </nav>

        <div className="p-4 border-t border-white/5">
          {isAdmin && <button
            onClick={() => { onOpenDiagnostics(); onClose(); }}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-zinc-500 hover:bg-white/5 hover:text-zinc-300 transition-all"
          >
            <Terminal className="w-4 h-4 shrink-0" />
            <span className="text-[13px] font-bold tracking-tight">Diagnóstico</span>
          </button>}
          <div className="mt-3 pt-4 border-t border-white/5 flex flex-col items-center gap-2 text-zinc-500">
            <span className="text-[11px] font-medium">Criado por</span>
            <PDLogo className="w-36 text-zinc-300" />
          </div>
        </div>
      </aside>
    </>
  );
};

export default SideDrawer;
