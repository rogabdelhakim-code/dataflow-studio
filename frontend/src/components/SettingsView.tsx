import React, { useState, useEffect } from 'react';
import { Settings, Lock, ShieldCheck, CheckCircle2, Activity, KeyRound, AlertTriangle, Globe } from 'lucide-react';
import { api } from '../services/api';
import { useI18n } from '../i18n/i18nContext';

export const SettingsView: React.FC = () => {
  const { t } = useI18n();
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [maskedKey, setMaskedKey] = useState<string | null>(null);
  const [selectedModel, setSelectedModel] = useState('');
  const [models, setModels] = useState<any[]>([]);
  const [health, setHealth] = useState<any>(null);
  const [isSaved, setIsSaved] = useState(false);

  // Security & Auth Lock state
  const [secSummary, setSecSummary] = useState<any>(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [authMessage, setAuthMessage] = useState<string | null>(null);

  const loadSecuritySummary = () => {
    fetch('/api/v1/system/security-summary')
      .then(r => r.json())
      .then(setSecSummary)
      .catch(console.error);
  };

  useEffect(() => {
    api.getAiStatus().then((st) => {
      setMaskedKey(st.maskedKey || null);
      setSelectedModel(st.selectedModel);
    });
    api.getAiModels().then(setModels);
    api.getSystemHealth().then(setHealth);
    loadSecuritySummary();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.saveAiConfig(apiKeyInput, selectedModel);
    setApiKeyInput('');
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 3000);
    api.getAiStatus().then((st) => setMaskedKey(st.maskedKey || null));
  };

  const handleEnableAuthLock = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMessage(null);
    const res = await fetch('/api/v1/system/auth/configure', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true, passcode: passcodeInput })
    });
    const data = await res.json();
    if (!res.ok) {
      setAuthMessage(data.detail || 'Failed to enable workspace lock.');
      return;
    }
    if (data.token) {
      localStorage.setItem('dfs_auth_token', data.token);
    }
    setPasscodeInput('');
    setAuthMessage('Workspace passcode lock enabled. Your browser session is authenticated.');
    loadSecuritySummary();
  };

  const handleDisableAuthLock = async () => {
    const res = await fetch('/api/v1/system/auth/configure', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: false })
    });
    if (res.ok) {
      localStorage.removeItem('dfs_auth_token');
      setAuthMessage('Workspace passcode lock disabled.');
      loadSecuritySummary();
    }
  };

  return (
    <div className="p-8 space-y-8 max-w-4xl mx-auto overflow-y-auto">
      <div className="border-b border-slate-800 pb-4">
        <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2">
          <Settings className="w-6 h-6 text-slate-400" />
          <span>{t('nav.settings')}</span>
        </h1>
        <p className="text-slate-400 text-xs mt-1">
          Manage system configurations, OpenRouter AI integration, encryption, and workspace security.
        </p>
      </div>

      {/* AI Settings Form */}
      <form onSubmit={handleSave} className="p-6 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Lock className="w-4 h-4 text-purple-400" />
            <span>OpenRouter AI Configuration</span>
          </h2>
          {isSaved && (
            <span className="text-xs text-emerald-400 flex items-center gap-1">
              <CheckCircle2 className="w-4 h-4" />
              <span>Saved successfully</span>
            </span>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1">
            API Key {maskedKey && <span className="text-slate-500 font-mono">({maskedKey})</span>}
          </label>
          <input
            type="password"
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
            placeholder="Enter OpenRouter API key (sk-or-v1-...)"
            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 font-mono focus:outline-none focus:border-purple-500"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1">Default AI Model</label>
          <select
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-purple-500 font-mono"
          >
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                [{m.category}] {m.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-between pt-2">
          <span className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Encrypted with AES-256-GCM using your per-machine master key.</span>
          </span>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-md shadow-blue-600/30"
          >
            Save Key & Model
          </button>
        </div>
      </form>

      {/* Security & Encryption Hardening Panel */}
      {secSummary && (
        <div className="p-6 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Security, Encryption & Network Protection</span>
            </h2>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              {secSummary.encryptionAtRest}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-1">
              <div className="text-slate-400 text-[11px]">Master Encryption Key Source</div>
              <div className="font-mono font-bold text-emerald-400">{secSummary.masterKeySource}</div>
              <div className="text-[10px] text-slate-400">Unique per-machine key stored outside git (.master.key)</div>
            </div>

            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-1">
              <div className="text-slate-400 text-[11px] flex items-center gap-1">
                <Globe className="w-3 h-3" /> CORS & API Protection
              </div>
              <div className="font-mono font-bold text-blue-400">Local Origins Only (Restricted)</div>
              <div className="text-[10px] text-slate-400 font-mono truncate">{(secSummary.corsOrigins || []).join(', ')}</div>
            </div>

            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-1">
              <div className="text-slate-400 text-[11px]">OpenRouter AI Transport</div>
              <div className="font-mono font-bold text-emerald-400">HTTPS / TLS 1.2+ + Privacy Shield</div>
              <div className="text-[10px] text-slate-400">Schema metadata only by default</div>
            </div>

            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-1">
              <div className="text-slate-400 text-[11px]">Remote Database SSL/TLS Coverage</div>
              {secSummary.remotePlaintextConnectionsCount > 0 ? (
                <div className="font-mono font-bold text-amber-400 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {secSummary.remotePlaintextConnectionsCount} remote DB without SSL
                </div>
              ) : (
                <div className="font-mono font-bold text-emerald-400">All remote DB connections use SSL/TLS</div>
              )}
              <div className="text-[10px] text-slate-400">Toggle SSL in Connections → Edit for remote servers</div>
            </div>
          </div>

          {/* Optional Workspace Passcode Lock */}
          <div className="pt-3 border-t border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-blue-400" />
                  <span>Workspace Passcode Lock (API & UI Session Auth)</span>
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Optional PBKDF2 + HMAC-SHA256 bearer protection for shared or networked deployments.
                </div>
              </div>
              <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${
                secSummary.authLockEnabled
                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                  : 'bg-slate-800 text-slate-400 border border-slate-700'
              }`}>
                {secSummary.authLockEnabled ? 'LOCK ENABLED' : 'LOCAL OPEN'}
              </span>
            </div>

            <form onSubmit={handleEnableAuthLock} className="flex flex-wrap items-center gap-2">
              <input
                type="password"
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder={secSummary.authLockEnabled ? 'Enter new passcode to update...' : 'Set workspace passcode (min 4 chars)...'}
                className="flex-1 min-w-[220px] bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder-slate-500"
              />
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
              >
                {secSummary.authLockEnabled ? 'Update Passcode' : 'Enable Lock'}
              </button>
              {secSummary.authLockEnabled && (
                <button
                  type="button"
                  onClick={handleDisableAuthLock}
                  className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
                >
                  Disable Lock
                </button>
              )}
            </form>

            {authMessage && (
              <div className="text-xs text-blue-400 font-mono">{authMessage}</div>
            )}
          </div>
        </div>
      )}

      {/* Health Monitoring Status */}
      {health && (
        <div className="p-6 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-400" />
            <span>Local System Health</span>
          </h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs font-mono">
            {Object.entries(health.drivers || {}).map(([drv, ok]: any) => (
              <div key={drv} className="p-3 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between">
                <span className="uppercase text-slate-300">{drv} Driver</span>
                <span className="text-emerald-400 font-bold">✓</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
