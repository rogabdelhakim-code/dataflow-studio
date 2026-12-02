import React, { useState, useEffect } from 'react';
import {
  Search, Database, Table, GitFork, Terminal, Sparkles,
  Settings, BookOpen, X, BarChart3
} from 'lucide-react';
import { NavTab } from './Navigation';
import { useI18n } from '../i18n/i18nContext';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (tab: NavTab) => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ isOpen, onClose, onNavigate }) => {
  const [query, setQuery] = useState('');
  const { t } = useI18n();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        if (isOpen) onClose();
        else setQuery('');
      } else if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const actions = [
    { label: 'Open Analytics & Statistics Workspace', tab: 'analytics' as NavTab, icon: BarChart3, category: 'Analytics' },
    { label: 'Open Database Explorer', tab: 'explorer' as NavTab, icon: Table, category: 'Navigation' },
    { label: 'Create / View Connections', tab: 'connections' as NavTab, icon: Database, category: 'Navigation' },
    { label: 'Launch Visual ETL Designer', tab: 'designer' as NavTab, icon: GitFork, category: 'ETL' },
    { label: 'Open SQL Studio & Run Query', tab: 'sql' as NavTab, icon: Terminal, category: 'Database' },
    { label: 'Ask AI Copilot (OpenRouter)', tab: 'ai' as NavTab, icon: Sparkles, category: 'AI' },
    { label: 'Configure Settings & OpenRouter Key', tab: 'settings' as NavTab, icon: Settings, category: 'Settings' },
    { label: 'Open User Guide & Documentation', tab: 'docs' as NavTab, icon: BookOpen, category: 'Help' },
  ];

  const filtered = actions.filter(a => a.label.toLowerCase().includes(query.toLowerCase()));

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-start justify-center pt-24 p-4">
      <div className="w-full max-w-xl bg-slate-900 border border-slate-700 rounded-xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-100">
        <div className="flex items-center px-4 py-3 border-b border-slate-800">
          <Search className="w-5 h-5 text-slate-400 mr-3" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command or jump to feature (e.g. SQL, ETL, Connections)..."
            className="w-full bg-transparent text-white placeholder-slate-500 text-sm focus:outline-none"
          />
          <button onClick={onClose} className="p-1 rounded text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">No commands found matching "{query}"</div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              return (
                <div
                  key={idx}
                  onClick={() => {
                    onNavigate(item.tab);
                    onClose();
                  }}
                  className="flex items-center justify-between px-3 py-2.5 rounded-lg hover:bg-blue-600/20 hover:text-blue-300 text-slate-300 text-xs cursor-pointer transition"
                >
                  <div className="flex items-center gap-3">
                    <Icon className="w-4 h-4 text-blue-400" />
                    <span>{item.label}</span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
                    {item.category}
                  </span>
                </div>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-slate-800 bg-slate-950/50 flex items-center justify-between text-[11px] text-slate-500">
          <span>Navigate with arrows, press Enter to select</span>
          <kbd className="px-1.5 py-0.5 bg-slate-800 border border-slate-700 rounded text-slate-400">ESC to close</kbd>
        </div>
      </div>
    </div>
  );
};
