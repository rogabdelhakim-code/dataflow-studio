import React, { useState } from 'react';
import {
  LayoutDashboard, Database, Table, GitFork, Terminal,
  Sparkles, Settings, BookOpen, Sun, Moon, Globe,
  ArrowRightLeft, Layers, BarChart3, PanelLeftClose, PanelLeftOpen, Share2
} from 'lucide-react';
import { useI18n } from '../i18n/i18nContext';

export type NavTab = 'dashboard' | 'analytics' | 'connections' | 'explorer' | 'schema' | 'designer' | 'mapping' | 'migration' | 'sql' | 'ai' | 'docs' | 'settings';

interface NavigationProps {
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  isDark: boolean;
  toggleTheme: () => void;
  openCommandPalette: () => void;
}

export const Navigation: React.FC<NavigationProps> = ({
  activeTab,
  setActiveTab,
  isDark,
  toggleTheme,
  openCommandPalette
}) => {
  const { t, language, setLanguage } = useI18n();
  const [collapsed, setCollapsed] = useState(false);

  const navItems = [
    { id: 'dashboard', label: t('nav.dashboard'), icon: LayoutDashboard },
    { id: 'analytics', label: language === 'fr' ? 'Analytique & Stats' : 'Analytics & Stats', icon: BarChart3, badge: 'BI' },
    { id: 'connections', label: t('nav.connections'), icon: Database },
    { id: 'explorer', label: t('nav.explorer'), icon: Table },
    { id: 'schema', label: language === 'fr' ? 'Schéma Visuel' : 'Schema Visualizer', icon: Share2, badge: 'ER' },
    { id: 'designer', label: t('nav.designer'), icon: GitFork },
    { id: 'mapping', label: 'Column Mapping', icon: ArrowRightLeft },
    { id: 'migration', label: 'DB Migration', icon: Layers },
    { id: 'sql', label: t('nav.sqlStudio'), icon: Terminal },
    { id: 'ai', label: t('nav.aiAssistant'), icon: Sparkles, badge: 'AI' },
    { id: 'docs', label: t('nav.documentation'), icon: BookOpen },
    { id: 'settings', label: t('nav.settings'), icon: Settings },
  ];

  return (
    <aside
      className={`${
        collapsed ? 'w-16' : 'w-64'
      } flex-shrink-0 bg-[#0f172a] border-r border-slate-800 flex flex-col justify-between select-none transition-all duration-200`}
    >
      <div>
        {/* Brand Header */}
        <div className={`h-16 flex items-center ${collapsed ? 'justify-center px-2' : 'justify-between px-4'} border-b border-slate-800`}>
          {!collapsed && (
            <div className="flex items-center space-x-3 cursor-pointer min-w-0" onClick={() => setActiveTab('dashboard')}>
              <div className="w-9 h-9 flex-shrink-0 rounded-lg bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center shadow-lg shadow-blue-500/20">
                <GitFork className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <div className="font-bold text-sm text-white tracking-wide flex items-center gap-1.5">
                  DataFlow <span className="text-blue-400 font-semibold text-xs px-1.5 py-0.5 rounded bg-blue-500/10 border border-blue-500/20">Studio</span>
                </div>
                <div className="text-[10px] text-slate-400 font-mono">v1.0.0 Enterprise</div>
              </div>
            </div>
          )}

          <button
            onClick={() => setCollapsed(!collapsed)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition flex-shrink-0 cursor-pointer"
            title={collapsed ? (language === 'fr' ? 'Déplier la barre latérale' : 'Expand sidebar') : (language === 'fr' ? 'Réduire la barre latérale' : 'Collapse sidebar')}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>

        {/* Global Search / Command Palette trigger */}
        {!collapsed && (
          <div className="p-3">
            <button
              onClick={openCommandPalette}
              className="w-full flex items-center justify-between px-3 py-2 text-xs text-slate-400 bg-slate-800/60 hover:bg-slate-800 border border-slate-700/60 rounded-lg transition-all cursor-pointer"
            >
              <span className="truncate">{t('app.searchPlaceholder')}</span>
              <kbd className="px-1.5 py-0.5 text-[10px] bg-slate-900 border border-slate-700 rounded text-slate-300 font-mono">Ctrl+K</kbd>
            </button>
          </div>
        )}

        {/* Environment Badge */}
        {!collapsed && (
          <div className="px-3 mb-2">
            <div className="flex items-center justify-between px-3 py-1.5 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs">
              <span className="flex items-center gap-1.5 font-medium">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                {t('app.environment')}: <strong className="font-semibold">{t('app.local')}</strong>
              </span>
              <span className="text-[10px] text-slate-400">Port 8000</span>
            </div>
          </div>
        )}

        {/* Navigation List */}
        <nav className="p-2 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id as NavTab)}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center ${collapsed ? 'justify-center px-2' : 'justify-between px-3'} py-2.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30 font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Icon className={`w-4 h-4 flex-shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                  {!collapsed && <span>{item.label}</span>}
                </div>
                {!collapsed && item.badge && (
                  <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded font-bold ${
                    isActive ? 'bg-white/20 text-white' : 'bg-purple-500/20 text-purple-400 border border-purple-500/30'
                  }`}>
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Footer Controls: Language & Theme */}
      <div className={`p-3 border-t border-slate-800 flex ${collapsed ? 'flex-col gap-2 items-center' : 'items-center justify-between'} text-xs text-slate-400`}>
        <button
          onClick={() => setLanguage(language === 'en' ? 'fr' : 'en')}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer"
          title="Switch Language"
        >
          <Globe className="w-3.5 h-3.5 text-blue-400" />
          {!collapsed && <span className="font-bold">{language.toUpperCase()}</span>}
        </button>

        <button
          onClick={toggleTheme}
          className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer"
          title="Toggle Theme"
        >
          {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-blue-300" />}
        </button>
      </div>
    </aside>
  );
};
