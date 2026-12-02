import React, { useState, useEffect } from 'react';
import {
  Database, Table, GitFork, Terminal, CheckCircle2,
  ArrowRight, ShieldCheck, Sparkles, Activity, FileSpreadsheet
} from 'lucide-react';
import { NavTab } from './Navigation';
import { useI18n } from '../i18n/i18nContext';
import { api } from '../services/api';
import { Connection } from '../types';

interface DashboardViewProps {
  onNavigate: (tab: NavTab) => void;
  connections: Connection[];
}

export const DashboardView: React.FC<DashboardViewProps> = ({ onNavigate, connections }) => {
  const { t } = useI18n();
  const [health, setHealth] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.getSystemHealth()
      .then(setHealth)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="p-8 space-y-8 max-w-7xl mx-auto">
      {/* Welcome Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-blue-900/40 via-slate-900 to-indigo-950/40 border border-blue-500/20 p-8 shadow-xl">
        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-500/20 text-blue-400 border border-blue-500/30">
                Enterprise v1.0 Ready
              </span>
              <span className="text-xs text-slate-400">Windows Local Engine Ready</span>
            </div>
            <h1 className="text-3xl font-extrabold text-white tracking-tight">
              {t('dashboard.welcome')}
            </h1>
            <p className="text-slate-400 text-sm mt-1 max-w-2xl">
              {t('dashboard.subtitle')}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => onNavigate('explorer')}
              className="px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-lg shadow-blue-600/30 flex items-center gap-2 transition"
            >
              <span>{t('dashboard.browseData')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              onClick={() => onNavigate('designer')}
              className="px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-2 transition"
            >
              <GitFork className="w-4 h-4 text-indigo-400" />
              <span>{t('dashboard.openEtl')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">{t('dashboard.activeConnections')}</span>
            <div className="p-2 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20">
              <Database className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-white mt-3 font-mono">
            {connections.length}
          </div>
          <div className="text-[11px] text-emerald-400 mt-1 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>SQLite, CSV, Excel, JSON Ready</span>
          </div>
        </div>

        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">{t('dashboard.totalTables')}</span>
            <div className="p-2 rounded-lg bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
              <Table className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-white mt-3 font-mono">
            8+
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Customers, Products, Orders, Leads
          </div>
        </div>

        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">{t('dashboard.qualityScore')}</span>
            <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <ShieldCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-emerald-400 mt-3 font-mono">
            96.8%
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Low null & duplicate ratios
          </div>
        </div>

        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">{t('dashboard.systemHealth')}</span>
            <div className="p-2 rounded-lg bg-purple-500/10 text-purple-400 border border-purple-500/20">
              <Activity className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-white mt-3 flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-emerald-500 animate-pulse"></span>
            <span className="text-sm font-semibold text-emerald-400">100% Operational</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-1 font-mono">
            FastAPI + Python 3.14 Engine
          </div>
        </div>
      </div>

      {/* Quick Launch Cards */}
      <div>
        <h2 className="text-sm font-bold text-slate-300 uppercase tracking-wider mb-4">
          {t('dashboard.quickActions')}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div
            onClick={() => onNavigate('connections')}
            className="p-5 rounded-xl bg-slate-900/60 hover:bg-slate-800/80 border border-slate-800 hover:border-slate-700 cursor-pointer transition group"
          >
            <div className="w-10 h-10 rounded-lg bg-blue-500/10 text-blue-400 flex items-center justify-center mb-3 group-hover:scale-105 transition">
              <Database className="w-5 h-5" />
            </div>
            <div className="font-semibold text-sm text-white">{t('dashboard.newConnection')}</div>
            <p className="text-xs text-slate-400 mt-1">Connect to MySQL, Postgres, SQLite, MongoDB or files.</p>
          </div>

          <div
            onClick={() => onNavigate('explorer')}
            className="p-5 rounded-xl bg-slate-900/60 hover:bg-slate-800/80 border border-slate-800 hover:border-slate-700 cursor-pointer transition group"
          >
            <div className="w-10 h-10 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center mb-3 group-hover:scale-105 transition">
              <Table className="w-5 h-5" />
            </div>
            <div className="font-semibold text-sm text-white">{t('dashboard.browseData')}</div>
            <p className="text-xs text-slate-400 mt-1">Inspect schemas, table profiling, and visual ER diagrams.</p>
          </div>

          <div
            onClick={() => onNavigate('designer')}
            className="p-5 rounded-xl bg-slate-900/60 hover:bg-slate-800/80 border border-slate-800 hover:border-slate-700 cursor-pointer transition group"
          >
            <div className="w-10 h-10 rounded-lg bg-indigo-500/10 text-indigo-400 flex items-center justify-center mb-3 group-hover:scale-105 transition">
              <GitFork className="w-5 h-5" />
            </div>
            <div className="font-semibold text-sm text-white">{t('dashboard.openEtl')}</div>
            <p className="text-xs text-slate-400 mt-1">Build node pipelines with preview and dry run.</p>
          </div>

          <div
            onClick={() => onNavigate('sql')}
            className="p-5 rounded-xl bg-slate-900/60 hover:bg-slate-800/80 border border-slate-800 hover:border-slate-700 cursor-pointer transition group"
          >
            <div className="w-10 h-10 rounded-lg bg-amber-500/10 text-amber-400 flex items-center justify-center mb-3 group-hover:scale-105 transition">
              <Terminal className="w-5 h-5" />
            </div>
            <div className="font-semibold text-sm text-white">{t('dashboard.openSql')}</div>
            <p className="text-xs text-slate-400 mt-1">Run queries with destructive SQL safety protection.</p>
          </div>
        </div>
      </div>

      {/* Available Connections & Datasets */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <div className="font-bold text-sm text-white flex items-center gap-2">
            <Database className="w-4 h-4 text-blue-400" />
            <span>{t('dashboard.recentPipelines')}</span>
          </div>
          <button
            onClick={() => onNavigate('connections')}
            className="text-xs text-blue-400 hover:text-blue-300 font-medium"
          >
            View all ({connections.length}) →
          </button>
        </div>

        <div className="divide-y divide-slate-800">
          {connections.map((c) => (
            <div key={c.id} className="p-4 flex items-center justify-between hover:bg-slate-800/40 transition">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-xs font-bold text-slate-300 uppercase">
                  {c.connector_type.slice(0, 3)}
                </div>
                <div>
                  <div className="text-xs font-bold text-white flex items-center gap-2">
                    <span>{c.name}</span>
                    <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 border border-slate-700">
                      {c.connector_type.toUpperCase()}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 truncate max-w-md">
                    {c.file_path || `${c.host || 'localhost'}:${c.port || 5432}/${c.database || ''}`}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-[11px] text-emerald-400 flex items-center gap-1 font-mono">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Active
                </span>
                <button
                  onClick={() => onNavigate('explorer')}
                  className="px-2.5 py-1 text-xs bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded border border-slate-700 transition"
                >
                  Explore Data
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
