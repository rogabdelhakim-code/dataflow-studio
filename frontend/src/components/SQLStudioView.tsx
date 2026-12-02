import React, { useState, useEffect } from 'react';
import {
  Terminal, Play, ShieldAlert, Download, Clock, CheckCircle2,
  AlertTriangle, Copy, X
} from 'lucide-react';
import { Connection, TableDataPage } from '../types';
import { api, pickDefaultConnectionId } from '../services/api';
import { useI18n } from '../i18n/i18nContext';

interface SQLStudioViewProps {
  connections: Connection[];
}

export const SQLStudioView: React.FC<SQLStudioViewProps> = ({ connections }) => {
  const { t } = useI18n();
  const [selectedConnId, setSelectedConnId] = useState(() => localStorage.getItem('dfs_sql_conn') || pickDefaultConnectionId(connections));

  useEffect(() => {
    if (connections.length === 0) return;
    const isValid = selectedConnId && connections.some((c) => c.id === selectedConnId);
    if (!isValid) {
      setSelectedConnId(pickDefaultConnectionId(connections));
    }
  }, [connections, selectedConnId]);

  useEffect(() => {
    if (selectedConnId) localStorage.setItem('dfs_sql_conn', selectedConnId);
  }, [selectedConnId]);

  const [sql, setSql] = useState(() => localStorage.getItem('dfs_sql_query') || 'SELECT customer_id, first_name, last_name, email, city, status FROM customers LIMIT 25;');

  useEffect(() => {
    localStorage.setItem('dfs_sql_query', sql);
  }, [sql]);
  const [results, setResults] = useState<TableDataPage | null>(null);
  const [execTime, setExecTime] = useState<number | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Destructive modal state
  const [showSafetyModal, setShowSafetyModal] = useState(false);
  const [safetyInfo, setSafetyInfo] = useState<any>(null);
  const [userConfirmed, setUserConfirmed] = useState(false);

  const handleRun = async (confirmed: boolean = false) => {
    if (!sql.trim()) return;
    setErrorMsg(null);

    // 1. First analyze safety if not confirmed yet
    if (!confirmed) {
      const safety = await api.analyzeSql(sql);
      if (safety.isDestructive) {
        setSafetyInfo(safety);
        setShowSafetyModal(true);
        setUserConfirmed(false);
        return;
      }
    }

    setIsRunning(true);
    const t0 = performance.now();
    try {
      const page = await api.executeSql(selectedConnId, sql, confirmed);
      setResults(page);
      setExecTime(Math.round(performance.now() - t0));
      setShowSafetyModal(false);
    } catch (err: any) {
      if (err.error) {
        setErrorMsg(`${err.error}: ${err.warning}`);
      } else {
        setErrorMsg(String(err));
      }
    } finally {
      setIsRunning(false);
    }
  };

  const handleExportCsv = () => {
    if (!results || !results.rows.length) return;
    const headers = results.columns.join(',');
    const rows = results.rows.map(r => results.columns.map(c => `"${String(r[c] ?? '').replace(/"/g, '""')}"`).join(','));
    const csvContent = "data:text/csv;charset=utf-8," + [headers, ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `query_export_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="h-[calc(100vh-4rem)] flex flex-col p-6 space-y-4 max-w-7xl mx-auto overflow-hidden">
      {/* Header & Controls */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Terminal className="w-6 h-6 text-amber-400" />
          <div>
            <h1 className="text-xl font-bold text-white tracking-tight">{t('sql.title')}</h1>
            <p className="text-slate-400 text-xs">{t('sql.subtitle')}</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={selectedConnId}
            onChange={(e) => setSelectedConnId(e.target.value)}
            className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-blue-500 font-mono"
          >
            {connections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.connector_type.toUpperCase()})
              </option>
            ))}
          </select>

          <button
            disabled={isRunning}
            onClick={() => handleRun(false)}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-lg shadow-blue-600/30 flex items-center gap-2 transition disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>{isRunning ? 'Running...' : t('sql.run')}</span>
          </button>
        </div>
      </div>

      {/* Editor Box */}
      <div className="h-48 flex-shrink-0 bg-slate-900 border border-slate-800 rounded-xl overflow-hidden flex flex-col shadow-md">
        <div className="h-8 bg-slate-950 px-4 flex items-center justify-between border-b border-slate-800/80 text-[11px] text-slate-400 font-mono">
          <span>SQL Query (Multi-dialect engine)</span>
          <span className="text-[10px]">Press Run or Ctrl+Enter</span>
        </div>
        <textarea
          value={sql}
          onChange={(e) => setSql(e.target.value)}
          placeholder="SELECT * FROM customers WHERE status = 'ACTIVE'..."
          className="flex-1 w-full bg-slate-900 text-slate-100 p-4 font-mono text-xs focus:outline-none resize-none"
        />
      </div>

      {/* Error Message */}
      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-mono flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Results Header */}
      <div className="flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-slate-800/80">
        <div className="flex items-center gap-3">
          <span className="font-semibold text-slate-300">{t('sql.results')}</span>
          {results && (
            <span className="font-mono text-[11px]">
              {results.total_rows} rows returned
            </span>
          )}
          {execTime !== null && (
            <span className="flex items-center gap-1 font-mono text-[11px] text-emerald-400">
              <Clock className="w-3 h-3" />
              <span>{execTime}ms</span>
            </span>
          )}
        </div>

        {results && results.rows.length > 0 && (
          <button
            onClick={handleExportCsv}
            className="px-3 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 flex items-center gap-1.5 transition text-xs"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t('sql.exportCsv')}</span>
          </button>
        )}
      </div>

      {/* Results Grid */}
      <div className="flex-1 overflow-auto bg-slate-900 border border-slate-800 rounded-xl shadow-inner">
        {results && results.rows.length > 0 ? (
          <table className="w-full text-left text-xs border-collapse font-mono">
            <thead className="bg-slate-950 sticky top-0 border-b border-slate-800 text-slate-400">
              <tr>
                {results.columns.map((c) => (
                  <th key={c} className="p-3 font-semibold whitespace-nowrap">{c}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {results.rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-slate-800/40 transition">
                  {results.columns.map((c) => (
                    <td key={c} className="p-3 text-slate-300 whitespace-nowrap max-w-xs truncate">
                      {String(row[c] ?? 'NULL')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="h-full flex items-center justify-center text-slate-500 text-xs">
            Execute a query to inspect results
          </div>
        )}
      </div>

      {/* Destructive SQL Safety Modal */}
      {showSafetyModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-rose-500/50 rounded-xl shadow-2xl p-6 space-y-4 animate-in fade-in zoom-in-95 duration-100">
            <div className="flex items-center gap-2 text-rose-500 font-bold text-sm">
              <ShieldAlert className="w-6 h-6" />
              <span>{t('sql.safetyWarning')}</span>
            </div>

            <p className="text-xs text-slate-300">
              {safetyInfo?.warning || 'This query contains one or more destructive operations that could permanently alter or delete database records.'}
            </p>

            <div className="p-3 rounded-lg bg-rose-950/30 border border-rose-500/20 text-rose-300 font-mono text-xs">
              Detected operations: {safetyInfo?.destructiveOperations?.join(', ')}
            </div>

            <label className="flex items-start gap-2 text-xs text-slate-300 cursor-pointer pt-2">
              <input
                type="checkbox"
                checked={userConfirmed}
                onChange={(e) => setUserConfirmed(e.target.checked)}
                className="mt-0.5 rounded border-slate-700 text-rose-600 focus:ring-rose-500"
              />
              <span>{t('sql.destructiveConfirm')}</span>
            </label>

            <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
              <button
                onClick={() => setShowSafetyModal(false)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                disabled={!userConfirmed}
                onClick={() => handleRun(true)}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white text-xs font-semibold shadow-lg shadow-rose-600/30"
              >
                {t('sql.confirmExecute')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
