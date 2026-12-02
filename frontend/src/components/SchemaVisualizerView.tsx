import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  useNodesState,
  useEdgesState,
  Node,
  Edge,
  MarkerType
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Table2, Key, Link2, Search, RefreshCw, LayoutGrid,
  Sparkles, X, ExternalLink, Terminal, Database, Layers
} from 'lucide-react';
import { Connection, SchemaTree, TableMetadata } from '../types';
import { api, pickDefaultConnectionId } from '../services/api';
import { NavTab } from './Navigation';

interface SchemaVisualizerViewProps {
  connections: Connection[];
  isDark?: boolean;
  onNavigate?: (tab: NavTab) => void;
}

const SchemaTableNode: React.FC<any> = ({ data, selected }) => {
  const table: TableMetadata = data.table;
  const fkCols = new Set((table.foreign_keys || []).map((fk) => fk.constrained_column));
  const pkCols = new Set(table.primary_keys || []);
  const inferredCols = new Set<string>(data.inferredFkCols || []);

  return (
    <div
      className={`w-72 rounded-xl bg-slate-900 border shadow-xl overflow-hidden select-none transition-all ${
        selected
          ? 'border-emerald-400 ring-2 ring-emerald-400/25'
          : 'border-slate-700/90 hover:border-slate-500'
      }`}
    >
      {/* Top accent bar & Header */}
      <div className="h-1 bg-gradient-to-r from-emerald-500 via-teal-500 to-blue-500" />
      <div className="px-3.5 py-2.5 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Table2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-bold text-white truncate">{table.name}</div>
            <div className="text-[10px] text-slate-400 font-mono">
              {table.schema_name || 'public'} • {table.columns.length} cols
            </div>
          </div>
        </div>
        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 flex-shrink-0">
          {table.row_count?.toLocaleString() || 0} rows
        </span>
      </div>

      {/* Column Rows with Column-Level Handles */}
      <div className="divide-y divide-slate-800/60 max-h-80 overflow-y-auto">
        {table.columns.map((col) => {
          const isPk = pkCols.has(col.name) || col.primary_key;
          const isFk = fkCols.has(col.name) || inferredCols.has(col.name);
          return (
            <div
              key={col.name}
              className="relative px-3.5 py-1.5 flex items-center justify-between gap-2 text-[11px] hover:bg-slate-800/40"
            >
              <Handle
                type="target"
                position={Position.Left}
                id={`in-${col.name}`}
                className="!w-2 !h-2 !bg-emerald-500 !border-slate-900 !-left-1 opacity-75"
              />
              <div className="flex items-center gap-1.5 min-w-0">
                {isPk ? (
                  <span title="Primary Key" className="inline-flex flex-shrink-0"><Key className="w-3 h-3 text-amber-400" /></span>
                ) : isFk ? (
                  <span title="Foreign Key" className="inline-flex flex-shrink-0"><Link2 className="w-3 h-3 text-blue-400" /></span>
                ) : (
                  <span className="w-3 h-3 inline-flex items-center justify-center text-slate-600 flex-shrink-0">•</span>
                )}
                <span className={`font-mono truncate ${isPk ? 'text-amber-200 font-semibold' : 'text-slate-200'}`}>
                  {col.name}
                </span>
                {col.nullable && <span className="text-[9px] text-slate-500">?</span>}
              </div>
              <span className="text-[10px] font-mono text-slate-400 truncate max-w-[90px]">
                {col.data_type}
              </span>
              <Handle
                type="source"
                position={Position.Right}
                id={`out-${col.name}`}
                className="!w-2 !h-2 !bg-blue-500 !border-slate-900 !-right-1 opacity-75"
              />
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const SchemaVisualizerView: React.FC<SchemaVisualizerViewProps> = ({
  connections,
  isDark = true,
  onNavigate
}) => {
  const [selectedConnId, setSelectedConnId] = useState<string>(
    () => localStorage.getItem('dfs_schema_viz_conn') || pickDefaultConnectionId(connections)
  );
  const [schemaTree, setSchemaTree] = useState<SchemaTree | null>(null);
  const [selectedSchema, setSelectedSchema] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [inferLinks, setInferLinks] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedTableMeta, setSelectedTableMeta] = useState<TableMetadata | null>(null);

  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  const nodeTypes = useMemo(() => ({ schemaTable: SchemaTableNode }), []);

  useEffect(() => {
    if (connections.length === 0) return;
    const valid = selectedConnId && connections.some((c) => c.id === selectedConnId);
    if (!valid) {
      setSelectedConnId(pickDefaultConnectionId(connections));
    }
  }, [connections, selectedConnId]);

  useEffect(() => {
    if (selectedConnId) {
      localStorage.setItem('dfs_schema_viz_conn', selectedConnId);
    }
  }, [selectedConnId]);

  const loadSchema = useCallback((connId: string) => {
    if (!connId) return;
    setLoading(true);
    setError(null);
    setSelectedTableMeta(null);
    api.getSchema(connId)
      .then((tree) => {
        setSchemaTree(tree);
        setSelectedSchema('all');
      })
      .catch((err) => {
        setError(err?.message || 'Failed to load database schema.');
        setSchemaTree(null);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (selectedConnId) {
      loadSchema(selectedConnId);
    }
  }, [selectedConnId, loadSchema]);

  const schemaNames = useMemo(() => Object.keys(schemaTree?.schemas || {}), [schemaTree]);

  const buildGraph = useCallback(() => {
    if (!schemaTree) {
      setNodes([]);
      setEdges([]);
      return;
    }

    const allTables: TableMetadata[] = [];
    Object.entries(schemaTree.schemas || {}).forEach(([sName, tbls]) => {
      if (selectedSchema !== 'all' && sName !== selectedSchema) return;
      tbls.forEach((tbl) => {
        if (searchTerm.trim() && !tbl.name.toLowerCase().includes(searchTerm.trim().toLowerCase())) {
          return;
        }
        allTables.push({ ...tbl, schema_name: tbl.schema_name || sName });
      });
    });

    const tableByName = new Map<string, TableMetadata>();
    allTables.forEach((t) => tableByName.set(t.name.toLowerCase(), t));

    const generatedEdges: Edge[] = [];
    const edgeSeen = new Set<string>();
    const inferredMap: Record<string, Set<string>> = {};

    // 1. Declared Foreign Keys
    allTables.forEach((tbl) => {
      (tbl.foreign_keys || []).forEach((fk, idx) => {
        const refTbl = tableByName.get(String(fk.referred_table || '').toLowerCase());
        if (!refTbl) return;
        const edgeKey = `${tbl.name}.${fk.constrained_column}->${refTbl.name}.${fk.referred_column}`;
        if (edgeSeen.has(edgeKey)) return;
        edgeSeen.add(edgeKey);
        generatedEdges.push({
          id: `fk-${tbl.name}-${fk.constrained_column}-${idx}`,
          source: tbl.name,
          sourceHandle: `out-${fk.constrained_column}`,
          target: refTbl.name,
          targetHandle: `in-${fk.referred_column}`,
          label: `${fk.constrained_column} → ${fk.referred_column}`,
          animated: false,
          markerEnd: { type: MarkerType.ArrowClosed, color: '#3b82f6' },
          style: { stroke: '#3b82f6', strokeWidth: 2 },
          labelStyle: { fill: '#93c5fd', fontSize: 10, fontFamily: 'monospace' },
          labelBgStyle: { fill: '#0f172a', fillOpacity: 0.85 }
        });
      });
    });

    // 2. Logical / Inferred Foreign Keys by column name (e.g. orders.customer_id -> customers.customer_id)
    if (inferLinks) {
      allTables.forEach((tbl) => {
        const pkSet = new Set(tbl.primary_keys || []);
        tbl.columns.forEach((col) => {
          const cLower = col.name.toLowerCase();
          if (!cLower.endsWith('_id')) return;
          // Find another table whose PK (or first col) matches this column name or prefix
          const stem = cLower.replace(/_id$/, '');
          const candidate = allTables.find((other) => {
            if (other.name === tbl.name) return false;
            const otherCols = other.columns.map((c) => c.name.toLowerCase());
            const otherLower = other.name.toLowerCase();
            if (otherCols.includes(cLower) && (other.primary_keys?.map((p) => p.toLowerCase()).includes(cLower) || otherLower.startsWith(stem))) {
              return true;
            }
            return (otherLower === stem || otherLower === `${stem}s` || otherLower === `${stem}es`) && otherCols.includes('id');
          });
          if (!candidate) return;
          // Skip if tbl already declares this exact column as its own single PK and another table references it
          if (pkSet.has(col.name) && (tbl.primary_keys || []).length === 1) return;

          const targetColObj = candidate.columns.find((c) => c.name.toLowerCase() === cLower) ||
            candidate.columns.find((c) => c.name.toLowerCase() === 'id');
          if (!targetColObj) return;

          const edgeKey = `${tbl.name}.${col.name}->${candidate.name}.${targetColObj.name}`;
          if (edgeSeen.has(edgeKey)) return;
          edgeSeen.add(edgeKey);
          if (!inferredMap[tbl.name]) inferredMap[tbl.name] = new Set();
          inferredMap[tbl.name].add(col.name);

          generatedEdges.push({
            id: `inf-${tbl.name}-${col.name}-${candidate.name}`,
            source: tbl.name,
            sourceHandle: `out-${col.name}`,
            target: candidate.name,
            targetHandle: `in-${targetColObj.name}`,
            label: `${col.name} ⇢ ${targetColObj.name}`,
            animated: true,
            markerEnd: { type: MarkerType.ArrowClosed, color: '#10b981' },
            style: { stroke: '#10b981', strokeWidth: 1.75, strokeDasharray: '5 4' },
            labelStyle: { fill: '#6ee7b7', fontSize: 10, fontFamily: 'monospace' },
            labelBgStyle: { fill: '#0f172a', fillOpacity: 0.85 }
          });
        });
      });
    }

    // 3. Clean Grid Layout spaced dynamically by column count
    const colsPerRow = Math.max(2, Math.min(4, Math.ceil(Math.sqrt(allTables.length || 1))));
    const rowYOffsets: number[] = [];
    let currentY = 40;
    for (let r = 0; r < Math.ceil(allTables.length / colsPerRow); r++) {
      rowYOffsets.push(currentY);
      const rowTables = allTables.slice(r * colsPerRow, (r + 1) * colsPerRow);
      const maxCols = Math.max(3, ...rowTables.map((t) => Math.min(12, t.columns.length)));
      currentY += 110 + maxCols * 28;
    }

    const generatedNodes: Node[] = allTables.map((tbl, idx) => {
      const row = Math.floor(idx / colsPerRow);
      const col = idx % colsPerRow;
      return {
        id: tbl.name,
        type: 'schemaTable',
        position: { x: 40 + col * 350, y: rowYOffsets[row] || 40 },
        data: {
          table: tbl,
          inferredFkCols: Array.from(inferredMap[tbl.name] || [])
        }
      };
    });

    setNodes(generatedNodes);
    setEdges(generatedEdges);
  }, [schemaTree, selectedSchema, searchTerm, inferLinks, setNodes, setEdges]);

  useEffect(() => {
    buildGraph();
  }, [buildGraph]);

  const jumpToExplorer = (tblName: string) => {
    localStorage.setItem('dfs_explorer_conn', selectedConnId);
    localStorage.setItem(`dfs_explorer_table_${selectedConnId}`, tblName);
    onNavigate?.('explorer');
  };

  const jumpToSQLStudio = (tblName: string) => {
    localStorage.setItem('dfs_sql_conn', selectedConnId);
    localStorage.setItem('dfs_sql_query', `SELECT * FROM ${tblName} LIMIT 50;`);
    onNavigate?.('sql');
  };

  return (
    <div className="flex-1 h-full flex flex-col overflow-hidden bg-slate-950">
      {/* Top Toolbar */}
      <div className="min-h-[3.5rem] py-2 border-b border-slate-800 bg-slate-900 px-5 flex flex-wrap items-center justify-between gap-3 select-none flex-shrink-0 relative z-20">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
            <Database className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-sm font-bold text-white flex items-center gap-2">
              Visual Schema Designer
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                {nodes.length} tables • {edges.length} links
              </span>
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={selectedConnId}
            onChange={(e) => setSelectedConnId(e.target.value)}
            className="bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-medium cursor-pointer"
            aria-label="Schema Connection"
          >
            {connections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.connector_type.toUpperCase()})
              </option>
            ))}
          </select>

          {schemaNames.length > 1 && (
            <select
              value={selectedSchema}
              onChange={(e) => setSelectedSchema(e.target.value)}
              className="bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-200 cursor-pointer"
              aria-label="Schema Filter"
            >
              <option value="all">All Schemas ({schemaNames.length})</option>
              {schemaNames.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          )}

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter tables..."
              className="bg-slate-800 border border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-white w-36 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <button
            onClick={() => setInferLinks((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg border font-medium flex items-center gap-1.5 transition cursor-pointer ${
              inferLinks
                ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300'
                : 'bg-slate-800 border-slate-700 text-slate-400'
            }`}
            title="Show inferred *_id relationships alongside declared foreign keys"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Infer FKs</span>
          </button>

          <button
            onClick={buildGraph}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 flex items-center gap-1.5 cursor-pointer"
            title="Reset clean grid layout"
          >
            <LayoutGrid className="w-3.5 h-3.5 text-blue-400" />
            <span>Auto Arrange</span>
          </button>

          <button
            onClick={() => loadSchema(selectedConnId)}
            disabled={loading}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Canvas & Right Inspector */}
      <div className="flex-1 flex overflow-hidden relative">
        <div className="flex-1 h-full relative">
          {error && (
            <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20 px-4 py-2 rounded-lg bg-rose-950/90 border border-rose-500/40 text-rose-200 text-xs">
              {error}
            </div>
          )}

          {!loading && nodes.length === 0 && !error && (
            <div className="absolute inset-0 flex items-center justify-center z-10 pointer-events-none">
              <div className="text-center text-slate-400 text-xs bg-slate-900/80 px-5 py-4 rounded-xl border border-slate-800">
                No tables match the current database / filter.
              </div>
            </div>
          )}

          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            nodeTypes={nodeTypes}
            proOptions={{ hideAttribution: true }}
            onNodeClick={(_, node) => setSelectedTableMeta((node.data as any)?.table || null)}
            onPaneClick={() => setSelectedTableMeta(null)}
            fitView
            className={isDark ? 'bg-slate-950' : 'bg-[#e8edf3]'}
          >
            <Background color={isDark ? '#334155' : '#cbd5e1'} gap={20} size={1} />
            <Controls className={isDark ? '!bg-slate-900 !border-slate-800 !text-white' : '!bg-slate-50 !border-slate-300 !text-slate-900'} />
            <MiniMap
              nodeColor="#10b981"
              maskColor={isDark ? 'rgba(15, 23, 42, 0.7)' : 'rgba(226, 232, 240, 0.75)'}
              className={isDark ? '!bg-slate-900 !border-slate-800' : '!bg-slate-50 !border-slate-300'}
            />
          </ReactFlow>

          {/* Legend */}
          <div className="absolute bottom-3 left-14 z-10 px-3 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800 text-[10px] text-slate-300 flex items-center gap-3 font-mono">
            <span className="flex items-center gap-1"><Key className="w-3 h-3 text-amber-400" /> PK</span>
            <span className="flex items-center gap-1"><span className="w-3 h-0.5 bg-blue-500 inline-block" /> Declared FK</span>
            <span className="flex items-center gap-1"><span className="w-3 h-0.5 border-t border-dashed border-emerald-400 inline-block" /> Inferred Relation</span>
          </div>
        </div>

        {/* Right Table Details Inspector */}
        {selectedTableMeta && (
          <div className="w-80 bg-slate-900 border-l border-slate-800 p-4 flex flex-col gap-4 overflow-y-auto flex-shrink-0">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{selectedTableMeta.name}</span>
                </div>
                <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                  {selectedTableMeta.schema_name || 'public'} • {selectedTableMeta.row_count?.toLocaleString() || 0} rows
                </div>
              </div>
              <button
                onClick={() => setSelectedTableMeta(null)}
                className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => jumpToExplorer(selectedTableMeta.name)}
                className="px-2.5 py-2 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/30 text-blue-300 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Explore Data</span>
              </button>
              <button
                onClick={() => jumpToSQLStudio(selectedTableMeta.name)}
                className="px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Terminal className="w-3.5 h-3.5 text-emerald-400" />
                <span>SQL Query</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="text-[10px] font-bold text-slate-400 uppercase">Columns ({selectedTableMeta.columns.length})</div>
              <div className="space-y-1">
                {selectedTableMeta.columns.map((c) => (
                  <div key={c.name} className="px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 flex items-center justify-between text-[11px] font-mono">
                    <span className="text-slate-200 truncate">{c.name}</span>
                    <span className="text-slate-400 text-[10px]">{c.data_type}</span>
                  </div>
                ))}
              </div>
            </div>

            {selectedTableMeta.foreign_keys?.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold text-slate-400 uppercase">Foreign Keys ({selectedTableMeta.foreign_keys.length})</div>
                {selectedTableMeta.foreign_keys.map((fk, i) => (
                  <div key={i} className="px-2.5 py-1.5 rounded bg-blue-950/30 border border-blue-500/20 text-[11px] font-mono text-blue-300">
                    {fk.constrained_column} → {fk.referred_table}.{fk.referred_column}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
