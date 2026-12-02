import React, { useState } from 'react';
import {
  Database, Plus, RefreshCw, Trash2, Edit2, Play, CheckCircle2,
  XCircle, AlertTriangle, ShieldCheck, X, HardDrive, Server, Lock
} from 'lucide-react';
import { Connection, DiagnosticResult } from '../types';
import { api } from '../services/api';
import { useI18n } from '../i18n/i18nContext';

interface ConnectionsViewProps {
  connections: Connection[];
  onRefresh: () => void;
}

export const ConnectionsView: React.FC<ConnectionsViewProps> = ({ connections, onRefresh }) => {
  const { t } = useI18n();
  const [selectedFilter, setSelectedFilter] = useState<'ALL' | 'SQL' | 'FILES' | 'PROD'>('ALL');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [diagnosticResult, setDiagnosticResult] = useState<DiagnosticResult | null>(null);

  // New / Edit connection form state
  const emptyForm: Partial<Connection> = {
    name: '',
    environment: 'LOCAL',
    connector_type: 'sqlite',
    host: 'localhost',
    port: 5432,
    database: '',
    username: '',
    password: '',
    file_path: '',
    ssl: false
  };
  const [formData, setFormData] = useState<Partial<Connection>>(emptyForm);

  const openAddModal = () => {
    setEditingId(null);
    setFormData(emptyForm);
    setShowAddModal(true);
  };

  const openEditModal = (conn: Connection) => {
    setEditingId(conn.id);
    setFormData({
      id: conn.id,
      name: conn.name,
      environment: conn.environment,
      connector_type: conn.connector_type,
      host: conn.host || 'localhost',
      port: conn.port || (conn.connector_type === 'mysql' ? 3306 : conn.connector_type === 'mongodb' ? 27017 : 5432),
      database: conn.database || '',
      username: conn.username || '',
      password: '',
      file_path: conn.file_path || '',
      ssl: conn.ssl || false
    });
    setShowAddModal(true);
  };

  const handleTest = async (conn: Connection) => {
    setTestingId(conn.id);
    try {
      const res = await api.testConnectionById(conn.id);
      setDiagnosticResult(res);
    } catch (err: any) {
      alert(`Test failed: ${err.message || err}`);
    } finally {
      setTestingId(null);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!window.confirm(`Are you sure you want to delete connection '${name}'?`)) return;
    try {
      await api.deleteConnection(id);
      onRefresh();
    } catch (err: any) {
      alert(`Delete failed: ${err.message || err}`);
    }
  };

  const handleSaveNew = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = { ...formData };
      if (editingId) payload.id = editingId;
      if (editingId && !payload.password) delete payload.password;
      await api.saveConnection(payload);
      setShowAddModal(false);
      setEditingId(null);
      onRefresh();
      setFormData(emptyForm);
    } catch (err: any) {
      alert(`Save failed: ${err.message || err}`);
    }
  };

  const filteredConnections = connections.filter(c => {
    if (selectedFilter === 'ALL') return true;
    if (selectedFilter === 'SQL') return ['sqlite', 'postgresql', 'mysql', 'mariadb'].includes(c.connector_type);
    if (selectedFilter === 'FILES') return ['csv', 'xlsx', 'xls', 'json', 'txt'].includes(c.connector_type);
    if (selectedFilter === 'PROD') return c.environment === 'PRODUCTION';
    return true;
  });

  return (
    <div className="p-8 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2">
            <Database className="w-6 h-6 text-blue-400" />
            <span>{t('connections.title')}</span>
          </h1>
          <p className="text-slate-400 text-xs mt-1">
            {t('connections.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={onRefresh}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition"
            title="Refresh list"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            onClick={openAddModal}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-lg shadow-blue-600/30 flex items-center gap-2 transition"
          >
            <Plus className="w-4 h-4" />
            <span>{t('connections.newButton')}</span>
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-800 pb-3 text-xs">
        {(['ALL', 'SQL', 'FILES', 'PROD'] as const).map(tab => (
          <button
            key={tab}
            onClick={() => setSelectedFilter(tab)}
            className={`px-3 py-1.5 rounded-lg font-medium transition ${
              selectedFilter === tab
                ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30 font-semibold'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/40'
            }`}
          >
            {tab === 'PROD' ? '⚠ PRODUCTION' : tab}
          </button>
        ))}
      </div>

      {/* Connections Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredConnections.map((c) => {
          const isFile = ['csv', 'xlsx', 'xls', 'json', 'txt'].includes(c.connector_type);
          const isProd = c.environment === 'PRODUCTION';

          return (
            <div
              key={c.id}
              className={`rounded-xl bg-slate-900 border p-5 flex flex-col justify-between hover:shadow-lg transition ${
                isProd ? 'border-amber-500/40' : 'border-slate-800 hover:border-slate-700'
              }`}
            >
              <div>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-xs font-mono font-bold text-blue-400">
                      {isFile ? <HardDrive className="w-4 h-4" /> : <Server className="w-4 h-4" />}
                    </div>
                    <div>
                      <h3 className="font-bold text-sm text-white">{c.name}</h3>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-[10px] font-mono uppercase px-1.5 py-0.2 rounded bg-slate-800 text-slate-300 border border-slate-700">
                          {c.connector_type}
                        </span>
                        <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                          isProd ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' : 'bg-emerald-500/10 text-emerald-400'
                        }`}>
                          {c.environment}
                        </span>
                        {!isFile && c.connector_type !== 'sqlite' && (
                          c.ssl ? (
                            <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center gap-0.5">
                              <Lock className="w-2.5 h-2.5" /> SSL
                            </span>
                          ) : (c.host && !['localhost', '127.0.0.1'].includes(c.host.toLowerCase())) ? (
                            <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30" title="Remote traffic is not TLS-encrypted">
                              NO SSL
                            </span>
                          ) : null
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-4 space-y-1 text-xs text-slate-400 font-mono">
                  {isFile ? (
                    <div className="truncate text-[11px] text-slate-400" title={c.file_path}>
                      Path: {c.file_path}
                    </div>
                  ) : (
                    <>
                      <div>Host: <span className="text-slate-300">{c.host || 'localhost'}:{c.port}</span></div>
                      <div>DB: <span className="text-slate-300">{c.database || 'default'}</span></div>
                      <div>User: <span className="text-slate-300">{c.username || 'root'}</span></div>
                    </>
                  )}
                </div>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-800/80 flex items-center justify-between">
                <button
                  disabled={testingId === c.id}
                  onClick={() => handleTest(c)}
                  className="px-3 py-1.5 rounded bg-blue-600/10 hover:bg-blue-600/20 border border-blue-500/30 text-blue-400 text-xs font-medium flex items-center gap-1.5 transition disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{testingId === c.id ? 'Testing...' : t('connections.testButton')}</span>
                </button>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => openEditModal(c)}
                    className="p-1.5 rounded text-slate-400 hover:text-blue-400 hover:bg-blue-500/10 transition"
                    title="Edit Connection"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleDelete(c.id, c.name)}
                    className="p-1.5 rounded text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                    title={t('connections.deleteButton')}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Diagnostic Modal */}
      {diagnosticResult && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-100">
            <div className="p-5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                {diagnosticResult.success ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                ) : (
                  <XCircle className="w-5 h-5 text-rose-500" />
                )}
                <div>
                  <h3 className="font-bold text-sm text-white">
                    {t('connections.diagnosticsTitle')}: {diagnosticResult.connection_name}
                  </h3>
                  <div className="text-[11px] text-slate-400 font-mono">
                    Type: {diagnosticResult.connector_type.toUpperCase()}
                  </div>
                </div>
              </div>
              <button onClick={() => setDiagnosticResult(null)} className="p-1 text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
              <div className="space-y-2">
                {diagnosticResult.checks.map((chk, i) => (
                  <div key={i} className="p-3 rounded-lg bg-slate-950/60 border border-slate-800 flex items-start justify-between gap-4">
                    <div className="flex items-start gap-2.5">
                      {chk.status === 'ok' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 flex-shrink-0" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-500 mt-0.5 flex-shrink-0" />
                      )}
                      <div>
                        <div className="text-xs font-semibold text-white">{chk.name}</div>
                        <div className="text-[11px] text-slate-300 mt-0.5">{chk.message}</div>
                        {chk.details && (
                          <div className="text-[10px] text-slate-400 font-mono mt-1 break-all">{chk.details}</div>
                        )}
                      </div>
                    </div>
                    {chk.latency_ms && (
                      <span className="text-[10px] font-mono text-slate-400">{chk.latency_ms}ms</span>
                    )}
                  </div>
                ))}
              </div>

              {/* Troubleshooting Advisor */}
              {diagnosticResult.troubleshooting_tips.length > 0 && (
                <div className="p-4 rounded-lg bg-blue-950/30 border border-blue-500/30 text-xs">
                  <div className="font-bold text-blue-300 flex items-center gap-1.5 mb-2">
                    <ShieldCheck className="w-4 h-4" />
                    <span>Troubleshooting Guidance</span>
                  </div>
                  <ul className="list-disc list-inside space-y-1 text-slate-300 text-[11px]">
                    {diagnosticResult.troubleshooting_tips.map((tip, idx) => (
                      <li key={idx}>{tip}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="p-4 border-t border-slate-800 bg-slate-950/50 flex justify-end">
              <button
                onClick={() => setDiagnosticResult(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold"
              >
                Close Diagnostics
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add New Connection Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-slate-900 border border-slate-700 rounded-xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-100">
            <div className="p-5 border-b border-slate-800 flex items-center justify-between">
              <h3 className="font-bold text-sm text-white">
                {editingId ? 'Edit Connection' : t('connections.modalTitle')}
              </h3>
              <button onClick={() => setShowAddModal(false)} className="p-1 text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveNew} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">{t('connections.name')} *</label>
                <input
                  required
                  type="text"
                  placeholder="e.g. Local PostgreSQL or Production MySQL"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">{t('connections.type')}</label>
                  <select
                    value={formData.connector_type}
                    onChange={(e) => {
                      const type = e.target.value;
                      let port = 5432;
                      if (type === 'mysql' || type === 'mariadb') port = 3306;
                      if (type === 'mongodb') port = 27017;
                      setFormData({ ...formData, connector_type: type, port });
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="sqlite">SQLite (.db)</option>
                    <option value="postgresql">PostgreSQL</option>
                    <option value="mysql">MySQL / MariaDB</option>
                    <option value="mongodb">MongoDB</option>
                    <option value="csv">CSV File</option>
                    <option value="txt">Text File (.txt / Delimited)</option>
                    <option value="xlsx">Excel File (.xlsx)</option>
                    <option value="json">JSON File</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Environment</label>
                  <select
                    value={formData.environment}
                    onChange={(e) => setFormData({ ...formData, environment: e.target.value as any })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="LOCAL">LOCAL</option>
                    <option value="DEVELOPMENT">DEVELOPMENT</option>
                    <option value="TEST">TEST</option>
                    <option value="PRODUCTION">PRODUCTION</option>
                  </select>
                </div>
              </div>

              {['sqlite', 'csv', 'xlsx', 'json', 'txt'].includes(formData.connector_type || '') ? (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">{t('connections.filePath')} *</label>
                  <input
                    required
                    type="text"
                    placeholder="e.g. data/demo/dataflow_demo.db or C:\data\sales.csv"
                    value={formData.file_path}
                    onChange={(e) => setFormData({ ...formData, file_path: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="col-span-2">
                      <label className="block text-xs font-medium text-slate-300 mb-1">{t('connections.host')}</label>
                      <input
                        type="text"
                        value={formData.host}
                        onChange={(e) => setFormData({ ...formData, host: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">{t('connections.port')}</label>
                      <input
                        type="number"
                        value={formData.port}
                        onChange={(e) => setFormData({ ...formData, port: Number(e.target.value) })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">{t('connections.database')}</label>
                    <input
                      type="text"
                      placeholder="e.g. boutique or postgres"
                      value={formData.database}
                      onChange={(e) => setFormData({ ...formData, database: e.target.value })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">{t('connections.username')}</label>
                      <input
                        type="text"
                        value={formData.username}
                        onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">{t('connections.password')}</label>
                      <input
                        type="password"
                        placeholder="••••••••"
                        value={formData.password}
                        onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2.5 p-2.5 rounded-lg bg-slate-950/60 border border-slate-800 cursor-pointer text-xs">
                    <input
                      type="checkbox"
                      checked={Boolean(formData.ssl)}
                      onChange={(e) => setFormData({ ...formData, ssl: e.target.checked })}
                      className="rounded bg-slate-800 border-slate-700 text-emerald-500 focus:ring-0"
                    />
                    <Lock className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                    <div>
                      <div className="font-semibold text-slate-200">Use SSL / TLS Encryption in Transit</div>
                      <div className="text-[10px] text-slate-400">Recommended for remote servers (requires SSL enabled on target DBMS)</div>
                    </div>
                  </label>
                </>
              )}

              <div className="pt-4 border-t border-slate-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                >
                  {t('connections.cancel')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-lg shadow-blue-600/30"
                >
                  {t('connections.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
