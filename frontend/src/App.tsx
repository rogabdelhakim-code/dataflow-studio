import React, { useState, useEffect } from 'react';
import { Lock, GitFork } from 'lucide-react';
import { I18nProvider } from './i18n/i18nContext';
import { Navigation, NavTab } from './components/Navigation';
import { CommandPalette } from './components/CommandPalette';
import { DashboardView } from './components/DashboardView';
import { ConnectionsView } from './components/ConnectionsView';
import { DataExplorerView } from './components/DataExplorerView';
import { SchemaVisualizerView } from './components/SchemaVisualizerView';
import { ETLDesignerView } from './components/ETLDesignerView';
import { ColumnMappingView } from './components/ColumnMappingView';
import { MigrationPlannerView } from './components/MigrationPlannerView';
import { AnalyticsView } from './components/AnalyticsView';
import { SQLStudioView } from './components/SQLStudioView';
import { AIAssistantView } from './components/AIAssistantView';
import { DocumentationView } from './components/DocumentationView';
import { SettingsView } from './components/SettingsView';
import { Connection } from './types';
import { api } from './services/api';

const VALID_TABS: NavTab[] = [
  'dashboard', 'analytics', 'connections', 'explorer', 'schema', 'designer',
  'mapping', 'migration', 'sql', 'ai', 'docs', 'settings'
];

export const AppContent: React.FC = () => {
  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    const saved = localStorage.getItem('dfs_active_tab') as NavTab | null;
    return saved && VALID_TABS.includes(saved) ? saved : 'dashboard';
  });
  const [visitedTabs, setVisitedTabs] = useState<Set<NavTab>>(() => new Set([activeTab]));
  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('dfs_is_dark');
    return saved === null ? true : saved === 'true';
  });
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [aiContext, setAiContext] = useState<any>(null);

  // Optional Workspace Passcode Lock
  const [authLocked, setAuthLocked] = useState<boolean>(false);
  const [unlockPasscode, setUnlockPasscode] = useState<string>('');
  const [unlockError, setUnlockError] = useState<string | null>(null);

  const loadConnections = () => {
    api.getConnections().then(setConnections).catch(console.error);
  };

  useEffect(() => {
    fetch('/api/v1/system/auth/status')
      .then(r => r.json())
      .then((st) => {
        if (st.authEnabled && !st.authenticated) {
          setAuthLocked(true);
        } else {
          loadConnections();
        }
      })
      .catch(() => loadConnections());
  }, []);

  useEffect(() => {
    localStorage.setItem('dfs_active_tab', activeTab);
    setVisitedTabs((prev) => {
      if (prev.has(activeTab)) return prev;
      const next = new Set(prev);
      next.add(activeTab);
      return next;
    });
  }, [activeTab]);

  useEffect(() => {
    localStorage.setItem('dfs_is_dark', String(isDark));
    document.documentElement.classList.toggle('light-theme', !isDark);
  }, [isDark]);

  const handleOpenAiWithContext = (context: any) => {
    setAiContext(context);
    setActiveTab('ai');
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError(null);
    const res = await fetch('/api/v1/system/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: unlockPasscode })
    });
    const data = await res.json();
    if (!res.ok) {
      setUnlockError(data.detail || 'Invalid passcode');
      return;
    }
    localStorage.setItem('dfs_auth_token', data.token);
    setUnlockPasscode('');
    setAuthLocked(false);
    loadConnections();
  };

  if (authLocked) {
    return (
      <div className={`min-h-screen flex items-center justify-center p-6 ${isDark ? 'bg-[#0a0f1d] text-slate-100' : 'light-theme bg-slate-50 text-slate-900'}`}>
        <form onSubmit={handleUnlock} className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center">
              <GitFork className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-base font-bold text-white">DataFlow Studio Locked</h1>
              <p className="text-xs text-slate-400">Enter your workspace passcode to continue</p>
            </div>
          </div>

          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              autoFocus
              type="password"
              value={unlockPasscode}
              onChange={(e) => setUnlockPasscode(e.target.value)}
              placeholder="Workspace passcode"
              className="w-full bg-slate-800 border border-slate-700 rounded-lg pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          {unlockError && <div className="text-xs text-rose-400 font-mono">{unlockError}</div>}

          <button
            type="submit"
            className="w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-md shadow-blue-600/30 cursor-pointer"
          >
            Unlock Workspace
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className={`min-h-screen flex ${isDark ? 'bg-[#0a0f1d] text-slate-100' : 'light-theme bg-slate-50 text-slate-900'}`}>
      {/* Sidebar Navigation */}
      <Navigation
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        isDark={isDark}
        toggleTheme={() => setIsDark(!isDark)}
        openCommandPalette={() => setIsCommandPaletteOpen(true)}
      />

      {/* Main Workspace (visited tabs stay mounted so user state/selections are preserved) */}
      <main className="flex-1 flex flex-col h-screen overflow-hidden">
        {visitedTabs.has('dashboard') && (
          <div className={activeTab === 'dashboard' ? 'flex-1 overflow-y-auto' : 'hidden'}>
            <DashboardView onNavigate={setActiveTab} connections={connections} />
          </div>
        )}
        {visitedTabs.has('analytics') && (
          <div className={activeTab === 'analytics' ? 'flex-1 flex flex-col overflow-y-auto' : 'hidden'}>
            <AnalyticsView connections={connections} onOpenAiWithContext={handleOpenAiWithContext} isDark={isDark} />
          </div>
        )}
        {visitedTabs.has('connections') && (
          <div className={activeTab === 'connections' ? 'flex-1 overflow-y-auto' : 'hidden'}>
            <ConnectionsView connections={connections} onRefresh={loadConnections} />
          </div>
        )}
        {visitedTabs.has('explorer') && (
          <div className={activeTab === 'explorer' ? 'flex-1 flex flex-col overflow-hidden' : 'hidden'}>
            <DataExplorerView connections={connections} onOpenAiContext={handleOpenAiWithContext} />
          </div>
        )}
        {visitedTabs.has('schema') && (
          <div className={activeTab === 'schema' ? 'flex-1 flex flex-col overflow-hidden' : 'hidden'}>
            <SchemaVisualizerView connections={connections} isDark={isDark} onNavigate={setActiveTab} />
          </div>
        )}
        {visitedTabs.has('designer') && (
          <div className={activeTab === 'designer' ? 'flex-1 flex flex-col overflow-hidden' : 'hidden'}>
            <ETLDesignerView connections={connections} isDark={isDark} />
          </div>
        )}
        {visitedTabs.has('mapping') && (
          <div className={activeTab === 'mapping' ? 'flex-1 overflow-y-auto' : 'hidden'}>
            <ColumnMappingView connections={connections} />
          </div>
        )}
        {visitedTabs.has('migration') && (
          <div className={activeTab === 'migration' ? 'flex-1 overflow-y-auto' : 'hidden'}>
            <MigrationPlannerView connections={connections} />
          </div>
        )}
        {visitedTabs.has('sql') && (
          <div className={activeTab === 'sql' ? 'flex-1 flex flex-col overflow-hidden' : 'hidden'}>
            <SQLStudioView connections={connections} />
          </div>
        )}
        {visitedTabs.has('ai') && (
          <div className={activeTab === 'ai' ? 'flex-1 overflow-y-auto' : 'hidden'}>
            <AIAssistantView initialContext={aiContext} />
          </div>
        )}
        {visitedTabs.has('docs') && (
          <div className={activeTab === 'docs' ? 'flex-1 overflow-y-auto' : 'hidden'}>
            <DocumentationView />
          </div>
        )}
        {visitedTabs.has('settings') && (
          <div className={activeTab === 'settings' ? 'flex-1 overflow-y-auto' : 'hidden'}>
            <SettingsView />
          </div>
        )}
      </main>

      {/* Global Command Palette (Ctrl+K) */}
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onNavigate={setActiveTab}
      />
    </div>
  );
};

export function App() {
  return (
    <I18nProvider>
      <AppContent />
    </I18nProvider>
  );
}

export default App;
