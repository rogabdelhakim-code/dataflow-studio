import React, { useState, useEffect } from 'react';
import {
  Sparkles, Key, CheckCircle2, ShieldCheck, Send, Lock,
  RefreshCw, Bot, User, AlertCircle, Eye, EyeOff, Trash2, Filter
} from 'lucide-react';
import { AIStatus, AIModel } from '../types';
import { api } from '../services/api';
import { useI18n } from '../i18n/i18nContext';

interface AIAssistantViewProps {
  initialContext?: any;
}

export const AIAssistantView: React.FC<AIAssistantViewProps> = ({ initialContext }) => {
  const { t } = useI18n();
  const [status, setStatus] = useState<AIStatus | null>(null);
  const [models, setModels] = useState<AIModel[]>([]);
  const [modelFilter, setModelFilter] = useState<'ALL' | 'Fast' | 'Balanced' | 'Best Quality' | 'Cheap' | 'Custom'>('ALL');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [selectedModel, setSelectedModel] = useState('');
  const [showConfig, setShowConfig] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [includeSampleData, setIncludeSampleData] = useState(false);
  const [showPrivacyPreview, setShowPrivacyPreview] = useState(false);

  // Chat conversation
  const [messages, setMessages] = useState<Array<{ sender: 'user' | 'ai'; text: string; structured?: any }>>([
    {
      sender: 'ai',
      text: 'Hello! I am your DataFlow Studio AI Copilot powered by OpenRouter. I can analyze schemas, generate ETL pipelines, convert SQL dialects, and map columns. How can I assist your data workflow today?'
    }
  ]);
  const [prompt, setPrompt] = useState('');
  const [isAsking, setIsAsking] = useState(false);

  const loadStatus = () => {
    api.getAiStatus()
      .then((st) => {
        setStatus(st);
        setSelectedModel(st.selectedModel);
        if (!st.isConfigured) {
          setShowConfig(true);
        }
      })
      .catch(console.error);

    api.getAiModels()
      .then(setModels)
      .catch(console.error);
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await api.saveAiConfig(apiKeyInput, selectedModel);
      setApiKeyInput('');
      setShowConfig(false);
      loadStatus();
    } catch (err: any) {
      alert(`Failed to save configuration: ${err.message || err}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveKey = async () => {
    if (!window.confirm("Are you sure you want to remove your OpenRouter API key from this installation?")) return;
    try {
      await fetch('/api/v1/ai/config/remove', { method: 'POST' });
      setApiKeyInput('');
      loadStatus();
    } catch (err) {
      console.error(err);
    }
  };

  const handleSendPrompt = async (textToSend?: string) => {
    const q = textToSend || prompt;
    if (!q.trim()) return;

    const newMsgs = [...messages, { sender: 'user' as const, text: q }];
    setMessages(newMsgs);
    setPrompt('');
    setIsAsking(true);

    // Prepare context according to privacy shield
    let contextToSend: any = undefined;
    if (initialContext) {
      contextToSend = {
        table: initialContext.table,
        columns: initialContext.columns
      };
      if (includeSampleData && initialContext.sampleRows) {
        contextToSend.sampleRows = initialContext.sampleRows.slice(0, 3);
      }
    }

    try {
      const res = await api.askAi(q, contextToSend);
      if (res.success) {
        setMessages([...newMsgs, { sender: 'ai', text: res.content }]);
      } else {
        setMessages([...newMsgs, {
          sender: 'ai',
          text: `Error: ${res.error || 'Failed to get response'}. ${res.requiresConfig ? 'Please configure your OpenRouter API key.' : ''}`
        }]);
        if (res.requiresConfig) {
          setShowConfig(true);
        }
      }
    } catch (err: any) {
      setMessages([...newMsgs, { sender: 'ai', text: `Network error: ${err.message || err}` }]);
    } finally {
      setIsAsking(false);
    }
  };

  const filteredModels = models.filter(m => {
    if (modelFilter === 'ALL') return true;
    return m.category === modelFilter;
  });

  return (
    <div className="h-[calc(100vh-4rem)] flex flex-col p-6 space-y-4 max-w-5xl mx-auto overflow-hidden">
      {/* Top Banner & Status */}
      <div className="flex items-center justify-between p-4 rounded-xl bg-slate-900 border border-slate-800 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-gradient-to-tr from-purple-600 to-indigo-600 text-white shadow-md shadow-purple-600/30">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="font-bold text-sm text-white flex items-center gap-2">
              <span>{t('ai.title')}</span>
              {status?.isConfigured ? (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  {t('ai.configured')}
                </span>
              ) : (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30">
                  {t('ai.notConfigured')}
                </span>
              )}
            </div>
            <div className="text-xs text-slate-400 mt-0.5">
              Active model: <strong className="text-slate-300 font-mono">{status?.selectedModel || 'deepseek/deepseek-chat'}</strong>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {status?.isConfigured && (
            <button
              onClick={handleRemoveKey}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/10 text-slate-400 hover:text-rose-400 border border-slate-700 transition"
              title="Remove API Key"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <button
            onClick={() => setShowConfig(!showConfig)}
            className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 flex items-center gap-1.5 transition"
          >
            <Key className="w-3.5 h-3.5 text-amber-400" />
            <span>{showConfig ? 'Hide Config' : t('ai.configureButton')}</span>
          </button>
        </div>
      </div>

      {/* Configuration Panel (Collapsible) */}
      {showConfig && (
        <form onSubmit={handleSaveConfig} className="p-5 rounded-xl bg-slate-900 border border-purple-500/30 space-y-4 animate-in fade-in duration-150">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
              <Lock className="w-4 h-4 text-purple-400" />
              <span>OpenRouter API Configuration</span>
            </h3>
            <span className="text-[11px] text-slate-400">Keys are encrypted with AES-256 at rest</span>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              OpenRouter API Key {status?.maskedKey && `(Current: ${status.maskedKey})`}
            </label>
            <input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="sk-or-v1-..."
              className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 font-mono focus:outline-none focus:border-purple-500"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-300">
                Preferred AI Model ({filteredModels.length} available)
              </label>

              {/* Model Category Tabs */}
              <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-md text-[10px]">
                {(['ALL', 'Fast', 'Balanced', 'Best Quality', 'Cheap', 'Custom'] as const).map(cat => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setModelFilter(cat)}
                    className={`px-2 py-0.5 rounded transition ${
                      modelFilter === cat ? 'bg-purple-600 text-white font-bold' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-purple-500 font-mono"
            >
              {filteredModels.map((m) => (
                <option key={m.id} value={m.id}>
                  [{m.category}] {m.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between pt-2">
            <div className="text-[11px] text-slate-400 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>Never committed to Git or exposed to client JavaScript.</span>
            </div>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold shadow-lg shadow-purple-600/30 transition"
            >
              Save Configuration
            </button>
          </div>
        </form>
      )}

      {/* Privacy Notice Banner & Payload Inspector */}
      <div className="p-3 rounded-lg bg-blue-950/20 border border-blue-500/20 text-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-blue-300">
          <ShieldCheck className="w-4 h-4 text-blue-400 flex-shrink-0" />
          <span>{t('ai.privacyNotice')}</span>
        </div>

        <div className="flex items-center gap-4 text-xs">
          <label className="flex items-center gap-1.5 cursor-pointer text-slate-300 select-none">
            <input
              type="checkbox"
              checked={includeSampleData}
              onChange={(e) => setIncludeSampleData(e.target.checked)}
              className="rounded border-slate-700 text-purple-600 focus:ring-purple-500"
            />
            <span>Include sample rows (max 3)</span>
          </label>

          <button
            onClick={() => setShowPrivacyPreview(!showPrivacyPreview)}
            className="text-blue-400 hover:text-blue-300 underline font-medium"
          >
            {showPrivacyPreview ? 'Hide Details' : 'View Payload Details'}
          </button>
        </div>
      </div>

      {/* Expandable Privacy Preview */}
      {showPrivacyPreview && (
        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-2 animate-in fade-in duration-150 font-mono">
          <div className="font-bold text-white text-[11px] uppercase tracking-wider">AI Data Transmission Audit</div>
          <div className="space-y-1 text-slate-300 text-[11px]">
            <div>• Table names: <span className="text-emerald-400 font-bold">SENT</span></div>
            <div>• Column names: <span className="text-emerald-400 font-bold">SENT</span></div>
            <div>• Data types: <span className="text-emerald-400 font-bold">SENT</span></div>
            <div>• Schema relations: <span className="text-emerald-400 font-bold">SENT</span></div>
            <div>• Raw table rows: <span className={includeSampleData ? 'text-amber-400 font-bold' : 'text-slate-400 font-bold'}>{includeSampleData ? 'OPTIONAL 3 ROWS' : 'BLOCKED / NOT SENT'}</span></div>
          </div>
        </div>
      )}

      {/* Chat Messages Log */}
      <div className="flex-1 overflow-y-auto p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
        {messages.map((m, idx) => (
          <div key={idx} className={`flex gap-3 text-xs ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
            {m.sender === 'ai' && (
              <div className="w-7 h-7 rounded-lg bg-purple-600/20 text-purple-400 border border-purple-500/30 flex items-center justify-center flex-shrink-0 mt-0.5">
                <Bot className="w-4 h-4" />
              </div>
            )}
            <div className={`p-4 rounded-2xl max-w-2xl leading-relaxed whitespace-pre-wrap ${
              m.sender === 'user'
                ? 'bg-blue-600 text-white shadow-md rounded-tr-sm'
                : 'bg-slate-950 border border-slate-800 text-slate-200 rounded-tl-sm'
            }`}>
              {m.text}
            </div>
            {m.sender === 'user' && (
              <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center flex-shrink-0 mt-0.5">
                <User className="w-4 h-4" />
              </div>
            )}
          </div>
        ))}
        {isAsking && (
          <div className="flex gap-3 text-xs items-center text-slate-400">
            <Bot className="w-4 h-4 text-purple-400 animate-spin" />
            <span>AI Copilot is reasoning with OpenRouter...</span>
          </div>
        )}
      </div>

      {/* Quick Action Suggestion Chips */}
      <div className="flex flex-wrap gap-2 text-xs">
        <button
          onClick={() => handleSendPrompt("Explain the active database schema and relationships.")}
          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition"
        >
          {t('ai.explainTable')}
        </button>
        <button
          onClick={() => handleSendPrompt("Suggest an optimal column mapping to migrate this schema to PostgreSQL.")}
          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition"
        >
          {t('ai.suggestMapping')}
        </button>
        <button
          onClick={() => handleSendPrompt("Analyze potential 1NF, 2NF, 3NF normalization issues in customers table.")}
          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition"
        >
          {t('ai.checkQuality')}
        </button>
      </div>

      {/* Input Box */}
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSendPrompt()}
          placeholder={t('ai.promptPlaceholder')}
          className="flex-1 bg-slate-900 border border-slate-800 rounded-xl px-4 py-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500 shadow-inner"
        />
        <button
          disabled={isAsking || !prompt.trim()}
          onClick={() => handleSendPrompt()}
          className="px-5 py-3 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white text-xs font-semibold shadow-lg shadow-purple-600/30 flex items-center gap-2 transition"
        >
          <Send className="w-4 h-4" />
          <span>{t('ai.send')}</span>
        </button>
      </div>
    </div>
  );
};
