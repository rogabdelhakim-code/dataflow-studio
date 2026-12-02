import React, { useState, useEffect } from 'react';
import {
  ArrowRight, ShieldCheck, Database, CheckCircle2, AlertTriangle,
  Play, RefreshCw, FileText, Layers, Check
} from 'lucide-react';
import { Connection } from '../types';
import { api, pickDefaultConnectionId } from '../services/api';
import { useI18n } from '../i18n/i18nContext';

interface MigrationPlannerViewProps {
  connections: Connection[];
}

export const MigrationPlannerView: React.FC<MigrationPlannerViewProps> = ({ connections }) => {
  const { t } = useI18n();
  const [sourceConnId, setSourceConnId] = useState(() => localStorage.getItem('dfs_mig_src_conn') || pickDefaultConnectionId(connections));
  const [targetConnId, setTargetConnId] = useState(() => localStorage.getItem('dfs_mig_tgt_conn') || pickDefaultConnectionId(connections, pickDefaultConnectionId(connections)));

  useEffect(() => {
    if (connections.length === 0) return;
    let effectiveSrc = sourceConnId;
    if (!effectiveSrc || !connections.some((c) => c.id === effectiveSrc)) {
      effectiveSrc = pickDefaultConnectionId(connections);
      setSourceConnId(effectiveSrc);
    }
    if (!targetConnId || !connections.some((c) => c.id === targetConnId)) {
      setTargetConnId(pickDefaultConnectionId(connections, effectiveSrc));
    }
  }, [connections, sourceConnId, targetConnId]);

  useEffect(() => {
    if (sourceConnId) localStorage.setItem('dfs_mig_src_conn', sourceConnId);
  }, [sourceConnId]);

  useEffect(() => {
    if (targetConnId) localStorage.setItem('dfs_mig_tgt_conn', targetConnId);
  }, [targetConnId]);

  const [plan, setPlan] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [migrationResult, setMigrationResult] = useState<any>(null);

  const generatePlan = async () => {
    if (!sourceConnId || !targetConnId) return;
    setLoading(true);
    try {
      const res = await api.getMigrationPlan(sourceConnId, targetConnId);
      setPlan(res);
      setMigrationResult(null);
    } catch (err: any) {
      alert(`Plan generation failed: ${err.message || err}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    generatePlan();
  }, [sourceConnId, targetConnId]);

  const handleExecuteMigration = async () => {
    if (!window.confirm("Execute Database Migration? This will transfer all schema tables and stream data.")) return;
    setExecuting(true);
    try {
      const res = await api.executeMigration(sourceConnId, targetConnId);
      setMigrationResult(res);
    } catch (err: any) {
      alert(`Migration failed: ${err.message || err}`);
    } finally {
      setExecuting(false);
    }
  };

  return (
    <div className="p-8 space-y-6 max-w-7xl mx-auto overflow-y-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2">
            <Layers className="w-6 h-6 text-indigo-400" />
            <span>Database Migration Planner & Visual Schema Diff</span>
          </h1>
          <p className="text-slate-400 text-xs mt-1">
            Automated schema comparison, type translation matrix, and safe staged data migration.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            disabled={loading}
            onClick={generatePlan}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition"
            title="Regenerate Plan"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            disabled={executing || !plan}
            onClick={handleExecuteMigration}
            className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold shadow-lg shadow-emerald-600/30 flex items-center gap-2 transition"
          >
            <Play className="w-4 h-4" />
            <span>{executing ? 'Migrating Data...' : 'Execute Safe Migration'}</span>
          </button>
        </div>
      </div>

      {/* Database Selectors */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-5 rounded-xl bg-slate-900 border border-slate-800">
        <div>
          <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
            Source Database
          </label>
          <select
            value={sourceConnId}
            onChange={(e) => setSourceConnId(e.target.value)}
            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
          >
            {connections.map((c) => (
              <option key={c.id} value={c.id}>{c.name} ({c.connector_type.toUpperCase()})</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
            Target Database
          </label>
          <select
            value={targetConnId}
            onChange={(e) => setTargetConnId(e.target.value)}
            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
          >
            {connections.map((c) => (
              <option key={c.id} value={c.id}>{c.name} ({c.connector_type.toUpperCase()})</option>
            ))}
          </select>
        </div>
      </div>

      {/* Execution Results Banner */}
      {migrationResult && (
        <div className="p-5 rounded-xl bg-emerald-950/30 border border-emerald-500/40 space-y-3 animate-in fade-in">
          <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm">
            <CheckCircle2 className="w-5 h-5" />
            <span>Migration Completed Successfully!</span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-xs font-mono">
            <div className="p-3 rounded bg-slate-950 border border-slate-800">
              <div className="text-slate-400 text-[10px]">Total Rows Migrated</div>
              <div className="text-white font-bold text-lg">{migrationResult.totalRowsMigrated}</div>
            </div>
            <div className="p-3 rounded bg-slate-950 border border-slate-800">
              <div className="text-slate-400 text-[10px]">Duration</div>
              <div className="text-emerald-400 font-bold text-lg">{migrationResult.durationSec}s</div>
            </div>
            <div className="p-3 rounded bg-slate-950 border border-slate-800">
              <div className="text-slate-400 text-[10px]">Tables Migrated</div>
              <div className="text-white font-bold text-lg">{migrationResult.tables?.length || 0}</div>
            </div>
          </div>
        </div>
      )}

      {/* Plan Summary Overview */}
      {plan && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs font-mono">
            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
              <div className="text-slate-400 text-[10px]">Source → Target Types</div>
              <div className="text-white font-bold mt-1 uppercase text-sm">
                {plan.sourceConnectorType} → {plan.targetConnectorType}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
              <div className="text-slate-400 text-[10px]">Total Tables</div>
              <div className="text-white font-bold mt-1 text-sm">{plan.totalTables}</div>
            </div>
            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
              <div className="text-slate-400 text-[10px]">Estimated Rows</div>
              <div className="text-emerald-400 font-bold mt-1 text-sm">{plan.estimatedRows}</div>
            </div>
            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
              <div className="text-slate-400 text-[10px]">Safety Model</div>
              <div className="text-blue-400 font-bold mt-1 text-[11px]">STAGED_MIGRATION</div>
            </div>
          </div>

          {/* Visual Schema Diff Table */}
          <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Database className="w-4 h-4 text-blue-400" />
              <span>Visual Schema Diff & Action Plan</span>
            </h3>

            <div className="space-y-3">
              {plan.tableDiffs?.map((diff: any, idx: number) => (
                <div key={idx} className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-xs text-white font-mono">{diff.table}</span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded border uppercase ${
                        diff.status === 'EXISTING_MATCH'
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                          : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                      }`}>
                        {diff.status}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-400 font-mono">
                      Source: {diff.sourceRowCount} rows → Target: {diff.targetRowCount} rows
                    </span>
                  </div>

                  <div className="text-[11px] text-slate-300">
                    Strategy: <strong className="text-slate-200">{diff.actionRequired}</strong>
                  </div>

                  {diff.columnPlans && (
                    <div className="pt-2">
                      <div className="text-[10px] text-slate-400 mb-1">Column Type Conversion Plan:</div>
                      <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                        {diff.columnPlans.map((cp: any, cIdx: number) => (
                          <span key={cIdx} className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300">
                            {cp.column}: {cp.sourceType} → <strong className="text-blue-400">{cp.targetType}</strong>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
