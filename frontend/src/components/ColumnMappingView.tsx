import React, { useState, useEffect } from 'react';
import {
  GitFork, Check, X, AlertTriangle, Sparkles, RefreshCw,
  ArrowRight, ShieldCheck, Key, Database
} from 'lucide-react';
import { Connection, TableMetadata } from '../types';
import { api, pickDefaultConnectionId } from '../services/api';
import { useI18n } from '../i18n/i18nContext';

interface ColumnMappingViewProps {
  connections: Connection[];
}

export const ColumnMappingView: React.FC<ColumnMappingViewProps> = ({ connections }) => {
  const { t } = useI18n();
  const [sourceConnId, setSourceConnId] = useState(() => localStorage.getItem('dfs_map_src_conn') || pickDefaultConnectionId(connections));
  const [targetConnId, setTargetConnId] = useState(() => localStorage.getItem('dfs_map_tgt_conn') || pickDefaultConnectionId(connections));
  const [sourceTables, setSourceTables] = useState<string[]>([]);
  const [targetTables, setTargetTables] = useState<string[]>([]);

  useEffect(() => {
    if (connections.length === 0) return;
    if (!sourceConnId || !connections.some((c) => c.id === sourceConnId)) {
      setSourceConnId(pickDefaultConnectionId(connections));
    }
    if (!targetConnId || !connections.some((c) => c.id === targetConnId)) {
      setTargetConnId(pickDefaultConnectionId(connections));
    }
  }, [connections, sourceConnId, targetConnId]);

  useEffect(() => {
    if (sourceConnId) localStorage.setItem('dfs_map_src_conn', sourceConnId);
  }, [sourceConnId]);

  useEffect(() => {
    if (targetConnId) localStorage.setItem('dfs_map_tgt_conn', targetConnId);
  }, [targetConnId]);

  const [sourceTable, setSourceTable] = useState(() => localStorage.getItem('dfs_map_src_table') || 'customers');
  const [targetTable, setTargetTable] = useState(() => localStorage.getItem('dfs_map_tgt_table') || 'customers');

  useEffect(() => {
    if (sourceTable) localStorage.setItem('dfs_map_src_table', sourceTable);
  }, [sourceTable]);

  useEffect(() => {
    if (targetTable) localStorage.setItem('dfs_map_tgt_table', targetTable);
  }, [targetTable]);

  useEffect(() => {
    if (!sourceConnId) return;
    api.getSchema(sourceConnId).then((tree) => {
      const list = Object.values(tree.schemas || {}).flat().map((t: any) => t.name);
      setSourceTables(list);
      if (list.length > 0 && !list.includes(sourceTable)) setSourceTable(list[0]);
    }).catch(() => setSourceTables([]));
  }, [sourceConnId]);

  useEffect(() => {
    if (!targetConnId) return;
    api.getSchema(targetConnId).then((tree) => {
      const list = Object.values(tree.schemas || {}).flat().map((t: any) => t.name);
      setTargetTables(list);
      if (list.length > 0 && !list.includes(targetTable)) setTargetTable(list[0]);
    }).catch(() => setTargetTables([]));
  }, [targetConnId]);

  const [sourceMeta, setSourceMeta] = useState<TableMetadata | null>(null);
  const [targetMeta, setTargetMeta] = useState<TableMetadata | null>(null);
  const [mappings, setMappings] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);

  // Load table schemas
  const loadSchemas = async () => {
    if (!sourceConnId || !targetConnId || !sourceTable.trim() || !targetTable.trim()) return;
    setLoading(true);
    try {
      const src = await api.getTableMetadata(sourceConnId, sourceTable);
      const tgt = await api.getTableMetadata(targetConnId, targetTable);
      setSourceMeta(src);
      setTargetMeta(tgt);

      // Auto-compute mappings
      const autoRes = await api.autoMapColumns(src.columns, tgt.columns);
      setMappings(autoRes);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSchemas();
  }, [sourceConnId, targetConnId, sourceTable, targetTable]);

  const handleAiSuggest = async () => {
    if (!sourceMeta || !targetMeta) return;
    setAiLoading(true);
    try {
      const res = await api.aiMapColumns(sourceMeta, targetMeta);
      if (res.success && res.content) {
        alert("AI Mapping Proposal Generated:\n\n" + res.content);
      } else {
        alert(res.error || "AI mapping requires OpenRouter API key in Settings.");
      }
    } catch (err: any) {
      alert(`AI suggestion error: ${err.message || err}`);
    } finally {
      setAiLoading(false);
    }
  };

  const handleAcceptAllSafe = () => {
    setMappings(mappings.map(m => ({ ...m, accepted: true })));
  };

  const toggleAccept = (index: number) => {
    setMappings(mappings.map((m, i) => i === index ? { ...m, accepted: !m.accepted } : m));
  };

  return (
    <div className="p-8 space-y-6 max-w-7xl mx-auto overflow-y-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2">
            <GitFork className="w-6 h-6 text-blue-400" />
            <span>Advanced Column Mapping & Schema Matching</span>
          </h1>
          <p className="text-slate-400 text-xs mt-1">
            Visual column-level mapping with semantic similarity, type compatibility scoring, and AI assistance.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            disabled={aiLoading}
            onClick={handleAiSuggest}
            className="px-3.5 py-2 rounded-lg bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/40 text-purple-300 text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <Sparkles className="w-4 h-4 text-purple-400" />
            <span>{aiLoading ? 'AI Reasoning...' : 'AI Map Columns'}</span>
          </button>
          <button
            onClick={handleAcceptAllSafe}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-md shadow-emerald-600/30 flex items-center gap-1.5 transition"
          >
            <Check className="w-4 h-4" />
            <span>Accept All Safe</span>
          </button>
        </div>
      </div>

      {/* Connection & Table Selection Toolbar */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-4 rounded-xl bg-slate-900 border border-slate-800">
        <div className="space-y-2">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Source Table</span>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={sourceConnId}
              onChange={(e) => setSourceConnId(e.target.value)}
              className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
            >
              {connections.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <select
              value={sourceTable}
              onChange={(e) => setSourceTable(e.target.value)}
              className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white font-mono"
            >
              {(sourceTables.length > 0 ? sourceTables : [sourceTable]).map(tbl => (
                <option key={tbl} value={tbl}>{tbl}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-2">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Target Table</span>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={targetConnId}
              onChange={(e) => setTargetConnId(e.target.value)}
              className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
            >
              {connections.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <select
              value={targetTable}
              onChange={(e) => setTargetTable(e.target.value)}
              className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white font-mono"
            >
              {(targetTables.length > 0 ? targetTables : [targetTable]).map(tbl => (
                <option key={tbl} value={tbl}>{tbl}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Visual Mapping Cards List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between text-xs text-slate-400 font-bold uppercase tracking-wider px-2">
          <span>Source Column ({sourceMeta?.columns.length || 0})</span>
          <span>Transformation & Confidence</span>
          <span>Target Column ({targetMeta?.columns.length || 0})</span>
        </div>

        {mappings.map((m, idx) => {
          let statusBadge = 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30';
          if (m.status === 'YELLOW') statusBadge = 'bg-amber-500/20 text-amber-400 border-amber-500/30';
          if (m.status === 'RED') statusBadge = 'bg-rose-500/20 text-rose-400 border-rose-500/30';

          return (
            <div
              key={idx}
              className={`p-4 rounded-xl bg-slate-900 border transition flex flex-col md:flex-row items-start md:items-center justify-between gap-4 ${
                m.accepted ? 'border-emerald-500/40 bg-emerald-950/10' : 'border-slate-800 hover:border-slate-700'
              }`}
            >
              {/* Source Column */}
              <div className="flex items-center gap-3 w-64">
                <div className="w-8 h-8 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-blue-400 font-bold text-xs">
                  S
                </div>
                <div>
                  <div className="font-bold text-xs text-white font-mono">{m.sourceColumn}</div>
                  <div className="text-[10px] text-slate-400 font-mono">{m.sourceType}</div>
                </div>
              </div>

              {/* Connecting Link & Confidence */}
              <div className="flex-1 flex flex-col items-center justify-center space-y-1">
                <div className="flex items-center gap-2">
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded border uppercase ${statusBadge}`}>
                    {m.status} ({m.confidence}%)
                  </span>
                  <ArrowRight className="w-4 h-4 text-slate-500" />
                </div>
                <div className="text-[11px] text-slate-400 text-center max-w-sm">
                  {m.reason}
                </div>
                {m.suggestedTransformation && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20">
                    Rule: {m.suggestedTransformation}
                  </span>
                )}
              </div>

              {/* Target Column */}
              <div className="flex items-center justify-between w-72">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-purple-400 font-bold text-xs">
                    T
                  </div>
                  <div>
                    <div className="font-bold text-xs text-white font-mono">{m.targetColumn}</div>
                    <div className="text-[10px] text-slate-400 font-mono">{m.targetType}</div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => toggleAccept(idx)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                      m.accepted
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                    }`}
                  >
                    {m.accepted ? 'Accepted' : 'Accept'}
                  </button>
                  <button
                    onClick={() => setMappings(mappings.filter((_, i) => i !== idx))}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10"
                    title="Reject Mapping"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
