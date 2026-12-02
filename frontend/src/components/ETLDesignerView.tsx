import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import {
  ReactFlow,
  MiniMap,
  Controls,
  Background,
  useNodesState,
  useEdgesState,
  addEdge,
  reconnectEdge,
  Connection as FlowConnection,
  Edge,
  Node
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import {
  Play, Eye, ShieldCheck, Save, FolderOpen, CheckCircle2,
  AlertTriangle, GitFork, Trash2, X, Plus,
  Layers, Settings2, RefreshCw, PanelLeftClose, PanelLeftOpen, Unlink
} from 'lucide-react';
import { CustomETLNode } from './CustomETLNode';
import { Connection } from '../types';
import { api } from '../services/api';
import { useI18n } from '../i18n/i18nContext';

interface ETLDesignerViewProps {
  connections: Connection[];
  isDark?: boolean;
}

const initialNodes: Node[] = [
  {
    id: 'src-1',
    type: 'custom',
    position: { x: 80, y: 150 },
    data: {
      category: 'source',
      label: 'SQLite Customers',
      connectionId: 'demo-sqlite-store',
      table: 'customers'
    }
  },
  {
    id: 'tr-1',
    type: 'custom',
    position: { x: 380, y: 150 },
    data: {
      category: 'transform',
      label: 'Filter Active',
      transformType: 'filter_rows',
      params: { column: 'status', operator: '==', value: 'ACTIVE' }
    }
  },
  {
    id: 'tr-2',
    type: 'custom',
    position: { x: 680, y: 150 },
    data: {
      category: 'transform',
      label: 'Rename Columns',
      transformType: 'rename_columns',
      params: { mapping: { customer_id: 'client_id', first_name: 'prenom', last_name: 'nom' } }
    }
  },
  {
    id: 'tgt-1',
    type: 'custom',
    position: { x: 980, y: 150 },
    data: {
      category: 'target',
      label: 'Target Store',
      connectionId: 'demo-sqlite-store',
      table: 'customers_active_migrated'
    }
  }
];

const initialEdges: Edge[] = [
  { id: 'e1-2', source: 'src-1', target: 'tr-1', animated: true },
  { id: 'e2-3', source: 'tr-1', target: 'tr-2', animated: true },
  { id: 'e3-4', source: 'tr-2', target: 'tgt-1', animated: true }
];

const ETL_DRAFT_KEY = 'dfs_etl_draft_v1';

const loadSavedDraft = () => {
  try {
    const raw = localStorage.getItem(ETL_DRAFT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.nodes) && parsed.nodes.length > 0 && Array.isArray(parsed.edges)) {
        return {
          nodes: parsed.nodes as Node[],
          edges: parsed.edges as Edge[],
          pipelineName: String(parsed.pipelineName || 'Production Sync Pipeline')
        };
      }
    }
  } catch {
    // ignore corrupt draft
  }
  return { nodes: initialNodes, edges: initialEdges, pipelineName: 'Production Sync Pipeline' };
};

export const ETLDesignerView: React.FC<ETLDesignerViewProps> = ({ connections, isDark = true }) => {
  const { t } = useI18n();
  const initialDraft = useMemo(() => loadSavedDraft(), []);
  const [nodes, setNodes, onNodesChange] = useNodesState(initialDraft.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialDraft.edges);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [showPalette, setShowPalette] = useState<boolean>(true);
  const [tableSuggestions, setTableSuggestions] = useState<Record<string, string[]>>({});
  const [loadingTablesFor, setLoadingTablesFor] = useState<string | null>(null);

  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  useEffect(() => { nodesRef.current = nodes; }, [nodes]);
  useEffect(() => { edgesRef.current = edges; }, [edges]);

  // Modals & Panels
  const [validationResult, setValidationResult] = useState<any>(null);
  const [nodePreviewData, setNodePreviewData] = useState<any>(null);
  const [dryRunData, setDryRunData] = useState<any>(null);
  const [executionResult, setExecutionResult] = useState<any>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [pipelineName, setPipelineName] = useState(initialDraft.pipelineName);
  const [savedPipelines, setSavedPipelines] = useState<any[]>([]);
  const [showLoadModal, setShowLoadModal] = useState(false);

  // Auto-save ETL designer draft to localStorage so edits survive refreshes & tab changes
  useEffect(() => {
    try {
      localStorage.setItem(ETL_DRAFT_KEY, JSON.stringify({ pipelineName, nodes, edges }));
    } catch {
      // ignore storage quota errors
    }
  }, [pipelineName, nodes, edges]);

  const handleResetDemoPipeline = () => {
    setNodes(initialNodes);
    setEdges(initialEdges);
    setPipelineName('Production Sync Pipeline');
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
  };

  const onConnect = useCallback(
    (params: FlowConnection) => setEdges((eds) => addEdge({ ...params, animated: true }, eds)),
    [setEdges]
  );

  const onReconnect = useCallback(
    (oldEdge: Edge, newConnection: FlowConnection) =>
      setEdges((eds) => reconnectEdge(oldEdge, newConnection, eds)),
    [setEdges]
  );

  const handleDeleteEdge = useCallback(
    (edgeId: string) => {
      setEdges((eds) => eds.filter((e) => e.id !== edgeId));
      setSelectedEdgeId((curr) => (curr === edgeId ? null : curr));
    },
    [setEdges]
  );

  const handlePreviewNode = useCallback(async (nodeId: string) => {
    try {
      const res = await api.previewNode(nodeId, nodesRef.current, edgesRef.current);
      setNodePreviewData(res);
    } catch (err: any) {
      alert(`Node preview failed: ${err.message || err}`);
    }
  }, []);

  const nodeTypes = useMemo(() => ({
    custom: (props: any) => (
      <CustomETLNode
        {...props}
        data={{
          ...props.data,
          onPreviewNode: handlePreviewNode
        }}
      />
    )
  }), [handlePreviewNode]);

  const updateSelectedNodeData = (patch: Record<string, any>) => {
    if (!selectedNodeId) return;
    setNodes((nds) => nds.map((n) => (n.id === selectedNodeId ? { ...n, data: { ...n.data, ...patch } } : n)));
  };

  const updateSelectedNodeParams = (paramPatch: Record<string, any>) => {
    if (!selectedNodeId) return;
    setNodes((nds) =>
      nds.map((n) =>
        n.id === selectedNodeId
          ? { ...n, data: { ...n.data, params: { ...((n.data.params as any) || {}), ...paramPatch } } }
          : n
      )
    );
  };

  const fetchTablesForConnection = async (connId: string) => {
    if (!connId) return;
    setLoadingTablesFor(connId);
    try {
      const schema = await api.getSchema(connId);
      const tblNames = Object.values(schema.schemas || {})
        .flat()
        .map((tbl: any) => String(tbl.name));
      setTableSuggestions((prev) => ({ ...prev, [connId]: tblNames }));
    } catch {
      // Allow free-text table typing if remote server is offline
    } finally {
      setLoadingTablesFor(null);
    }
  };

  const findConnIdByTypes = (types: string[], fallbackId: string = '') => {
    const match = connections.find((c) => types.includes(c.connector_type.toLowerCase()));
    return match?.id || connections[0]?.id || fallbackId;
  };

  const addNodeToCanvas = (category: 'source' | 'transform' | 'target', label: string, extraData: any = {}) => {
    const newId = `${category.slice(0, 3)}-${Date.now().toString().slice(-4)}`;
    const newNode: Node = {
      id: newId,
      type: 'custom',
      position: { x: 300 + Math.random() * 200, y: 100 + Math.random() * 150 },
      data: {
        category,
        label,
        ...extraData
      }
    };
    setNodes((nds) => [...nds, newNode]);
    setSelectedNodeId(newId);
  };

  const handleValidateDAG = async () => {
    const res = await api.validatePipeline(nodes, edges);
    setValidationResult(res);
  };

  const handleDryRun = async () => {
    const sourceNodes = nodes.filter(n => n.data.category === 'source');
    if (sourceNodes.length === 0) {
      alert("No Source node found!");
      return;
    }
    try {
      const res = await api.dryRunGraph(nodes, edges);
      setDryRunData(res);
    } catch (err: any) {
      alert(`Dry run failed: ${err.message || err}`);
    }
  };

  const handleExecute = async () => {
    const sourceNodes = nodes.filter(n => n.data.category === 'source');
    const targetNodes = nodes.filter(n => n.data.category === 'target');
    if (sourceNodes.length === 0 || targetNodes.length === 0) {
      alert("Pipeline must have at least one Source node and one Target node!");
      return;
    }

    setIsRunning(true);
    setNodes((nds) => nds.map((n) => ({ ...n, data: { ...n.data, status: 'running' } })));
    try {
      const res = await api.executeGraph(nodes, edges, pipelineName);
      const statuses = res.nodeStatuses || {};
      setNodes((nds) => nds.map((n) => ({ ...n, data: { ...n.data, status: statuses[n.id] || 'idle' } })));
      setExecutionResult(res);
    } catch (err: any) {
      setNodes((nds) => nds.map((n) => ({ ...n, data: { ...n.data, status: 'error' } })));
      alert(`Execution failed: ${err.message || err}`);
    } finally {
      setIsRunning(false);
    }
  };

  const handleSavePipeline = async () => {
    try {
      await api.saveVisualPipeline({
        name: pipelineName,
        nodes,
        edges
      });
      alert(`Pipeline '${pipelineName}' saved successfully to local metadata.`);
    } catch (err: any) {
      alert(`Save failed: ${err.message || err}`);
    }
  };

  const handleOpenLoadModal = async () => {
    const list = await api.listSavedPipelines();
    setSavedPipelines(list);
    setShowLoadModal(true);
  };

  const loadSavedPipeline = async (id: string) => {
    const pipe = await api.getSavedPipeline(id);
    setPipelineName(pipe.name);
    setNodes(pipe.nodes);
    setEdges(pipe.edges);
    setShowLoadModal(false);
  };

  const handleAutoLayout = () => {
    const sources = nodes.filter(n => n.data.category === 'source');
    const transforms = nodes.filter(n => n.data.category === 'transform');
    const targets = nodes.filter(n => n.data.category === 'target');
    const others = nodes.filter(n => !['source', 'transform', 'target'].includes(String(n.data.category)));

    const updated = [
      ...sources.map((s, idx) => ({ ...s, position: { x: 80, y: 120 + idx * 160 } })),
      ...transforms.map((t, idx) => ({ ...t, position: { x: 380 + Math.floor(idx / 2) * 300, y: 120 + (idx % 2) * 160 } })),
      ...targets.map((tgt, idx) => ({ ...tgt, position: { x: 400 + Math.ceil(Math.max(1, transforms.length) / 2) * 300 + 40, y: 120 + idx * 160 } })),
      ...others.map((o, idx) => ({ ...o, position: { x: 200 + idx * 200, y: 400 } }))
    ];
    setNodes(updated);
  };

  const selectedNode = nodes.find(n => n.id === selectedNodeId);

  return (
    <div className="h-[calc(100vh-4rem)] flex flex-col overflow-hidden bg-slate-950">
      {/* Top Pipeline Toolbar */}
      <div className="h-14 border-b border-slate-800 bg-slate-900 px-6 flex items-center justify-between shadow-sm select-none">
        <div className="flex items-center gap-3">
          <GitFork className="w-5 h-5 text-indigo-400" />
          <input
            type="text"
            value={pipelineName}
            onChange={(e) => setPipelineName(e.target.value)}
            className="bg-transparent text-sm font-bold text-white border-b border-transparent hover:border-slate-700 focus:border-blue-500 focus:outline-none px-1"
          />
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
            {nodes.length} nodes, {edges.length} edges
          </span>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2.5">
          <button
            onClick={handleResetDemoPipeline}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium border border-slate-700 transition"
            title="Reset Canvas to Starter Demo"
          >
            Reset
          </button>

          <button
            onClick={handleAutoLayout}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 flex items-center gap-1.5 transition"
            title="Auto-organize nodes left-to-right"
          >
            <RefreshCw className="w-3.5 h-3.5 text-indigo-400" />
            <span>Auto Layout</span>
          </button>

          <button
            onClick={handleValidateDAG}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 flex items-center gap-1.5 transition"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-blue-400" />
            <span>Validate DAG</span>
          </button>

          <button
            onClick={handleDryRun}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 flex items-center gap-1.5 transition"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
            <span>Dry Run</span>
          </button>

          <button
            disabled={isRunning}
            onClick={handleExecute}
            className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold shadow-lg shadow-emerald-600/30 flex items-center gap-1.5 transition"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{isRunning ? 'Running...' : 'Execute Pipeline'}</span>
          </button>

          <div className="h-4 w-px bg-slate-800 mx-1" />

          <button
            onClick={handleSavePipeline}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition"
            title="Save Pipeline"
          >
            <Save className="w-4 h-4" />
          </button>

          <button
            onClick={handleOpenLoadModal}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition"
            title="Load Saved Pipeline"
          >
            <FolderOpen className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Workspace: 3 Columns (Palette, Canvas, Properties) */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Left Palette: Add Nodes */}
        {showPalette && (
          <div className="w-64 bg-slate-900 border-r border-slate-800 p-4 space-y-6 overflow-y-auto select-none flex-shrink-0">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <span className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-blue-400" />
                Node Palette
              </span>
              <button
                onClick={() => setShowPalette(false)}
                className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                title="Collapse Node Palette"
                aria-label="Collapse Node Palette"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            </div>
            {/* Sources */}
          <div className="space-y-2">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Source Nodes</span>
            <div className="grid grid-cols-1 gap-1.5">
              <button
                onClick={() => addNodeToCanvas('source', 'PostgreSQL Source', { connectionId: findConnIdByTypes(['postgresql', 'postgres']), table: 'customers' })}
                className="w-full text-left px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-xs text-slate-200 border border-slate-700 flex items-center justify-between"
              >
                <span>PostgreSQL</span>
                <Plus className="w-3.5 h-3.5 text-emerald-400" />
              </button>
              <button
                onClick={() => addNodeToCanvas('source', 'MySQL Source', { connectionId: findConnIdByTypes(['mysql', 'mariadb']), table: 'orders' })}
                className="w-full text-left px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-xs text-slate-200 border border-slate-700 flex items-center justify-between"
              >
                <span>MySQL / MariaDB</span>
                <Plus className="w-3.5 h-3.5 text-emerald-400" />
              </button>
              <button
                onClick={() => addNodeToCanvas('source', 'MongoDB Source', { connectionId: findConnIdByTypes(['mongodb']), table: 'customers' })}
                className="w-full text-left px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-xs text-slate-200 border border-slate-700 flex items-center justify-between"
              >
                <span>MongoDB</span>
                <Plus className="w-3.5 h-3.5 text-emerald-400" />
              </button>
              <button
                onClick={() => addNodeToCanvas('source', 'SQLite Demo', { connectionId: findConnIdByTypes(['sqlite'], 'demo-sqlite-store'), table: 'customers' })}
                className="w-full text-left px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-xs text-slate-200 border border-slate-700 flex items-center justify-between"
              >
                <span>SQLite Store</span>
                <Plus className="w-3.5 h-3.5 text-emerald-400" />
              </button>
              <button
                onClick={() => addNodeToCanvas('source', 'CSV Leads File', { connectionId: findConnIdByTypes(['csv', 'txt', 'tsv'], 'demo-csv-leads'), table: 'marketing_leads' })}
                className="w-full text-left px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-xs text-slate-200 border border-slate-700 flex items-center justify-between"
              >
                <span>CSV / TXT File</span>
                <Plus className="w-3.5 h-3.5 text-emerald-400" />
              </button>
              <button
                onClick={() => addNodeToCanvas('source', 'Excel Inventory', { connectionId: findConnIdByTypes(['xlsx', 'xls'], 'demo-xlsx-inventory'), table: 'Stock Levels' })}
                className="w-full text-left px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-xs text-slate-200 border border-slate-700 flex items-center justify-between"
              >
                <span>Excel Workbook</span>
                <Plus className="w-3.5 h-3.5 text-emerald-400" />
              </button>
            </div>
          </div>

          {/* Transformations */}
          <div className="space-y-2">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Transformation Nodes</span>
            <div className="grid grid-cols-1 gap-1.5">
              <button
                onClick={() => addNodeToCanvas('transform', 'Filter Rows', { transformType: 'filter_rows', params: { column: 'status', operator: '==', value: 'ACTIVE' } })}
                className="w-full text-left px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-xs text-slate-200 border border-slate-700 flex items-center justify-between"
              >
                <span>Filter Rows</span>
                <Plus className="w-3.5 h-3.5 text-blue-400" />
              </button>
              <button
                onClick={() => addNodeToCanvas('transform', 'Rename Columns', { transformType: 'rename_columns', params: { mapping: { customer_id: 'client_id' } } })}
                className="w-full text-left px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-xs text-slate-200 border border-slate-700 flex items-center justify-between"
              >
                <span>Rename Columns</span>
                <Plus className="w-3.5 h-3.5 text-blue-400" />
              </button>
              <button
                onClick={() => addNodeToCanvas('transform', 'Calculate / Formula', { transformType: 'calculate_column', params: { target_column: 'scaled_value', formula: "col('value') * 5" } })}
                className="w-full text-left px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-xs text-slate-200 border border-slate-700 flex items-center justify-between"
              >
                <span>Calculate / Formula</span>
                <Plus className="w-3.5 h-3.5 text-blue-400" />
              </button>
              <button
                onClick={() => addNodeToCanvas('transform', 'Deduplicate', { transformType: 'deduplicate', params: { keep: 'first' } })}
                className="w-full text-left px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-xs text-slate-200 border border-slate-700 flex items-center justify-between"
              >
                <span>Deduplicate</span>
                <Plus className="w-3.5 h-3.5 text-blue-400" />
              </button>
              <button
                onClick={() => addNodeToCanvas('transform', 'Join Tables', { transformType: 'join', params: { left_on: 'customer_id', right_on: 'customer_id', how: 'inner' } })}
                className="w-full text-left px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-xs text-slate-200 border border-slate-700 flex items-center justify-between"
              >
                <span>Join (2 Sources)</span>
                <Plus className="w-3.5 h-3.5 text-blue-400" />
              </button>
              <button
                onClick={() => addNodeToCanvas('transform', 'Union Branches', { transformType: 'union', params: {} })}
                className="w-full text-left px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-xs text-slate-200 border border-slate-700 flex items-center justify-between"
              >
                <span>Union (Combine)</span>
                <Plus className="w-3.5 h-3.5 text-blue-400" />
              </button>
              <button
                onClick={() => addNodeToCanvas('transform', 'Aggregate / Group', { transformType: 'aggregate', params: { group_by: ['city'], aggregate_column: 'amount', function: 'sum' } })}
                className="w-full text-left px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-xs text-slate-200 border border-slate-700 flex items-center justify-between"
              >
                <span>Aggregate / Group</span>
                <Plus className="w-3.5 h-3.5 text-blue-400" />
              </button>
              <button
                onClick={() => addNodeToCanvas('transform', 'Sort Rows', { transformType: 'sort', params: { column: 'customer_id', ascending: true } })}
                className="w-full text-left px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-xs text-slate-200 border border-slate-700 flex items-center justify-between"
              >
                <span>Sort Rows</span>
                <Plus className="w-3.5 h-3.5 text-blue-400" />
              </button>
              <button
                onClick={() => addNodeToCanvas('transform', 'Null Handling', { transformType: 'null_handling', params: { column: 'email', strategy: 'drop', fill_value: '' } })}
                className="w-full text-left px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-xs text-slate-200 border border-slate-700 flex items-center justify-between"
              >
                <span>Null Handling</span>
                <Plus className="w-3.5 h-3.5 text-blue-400" />
              </button>
              <button
                onClick={() => addNodeToCanvas('transform', 'Custom SQL', { transformType: 'sql_transform', params: { query: 'SELECT * FROM input_table LIMIT 50' } })}
                className="w-full text-left px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-xs text-slate-200 border border-slate-700 flex items-center justify-between"
              >
                <span>In-Memory SQL</span>
                <Plus className="w-3.5 h-3.5 text-blue-400" />
              </button>
            </div>
          </div>

          {/* Targets */}
          <div className="space-y-2">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Target Nodes</span>
            <div className="grid grid-cols-1 gap-1.5">
              <button
                onClick={() => addNodeToCanvas('target', 'PostgreSQL Target', { connectionId: findConnIdByTypes(['postgresql', 'postgres']), table: 'migrated_customers', mode: 'replace' })}
                className="w-full text-left px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-xs text-slate-200 border border-slate-700 flex items-center justify-between"
              >
                <span>PostgreSQL Loader</span>
                <Plus className="w-3.5 h-3.5 text-purple-400" />
              </button>
              <button
                onClick={() => addNodeToCanvas('target', 'MySQL Target', { connectionId: findConnIdByTypes(['mysql', 'mariadb']), table: 'migrated_customers', mode: 'replace' })}
                className="w-full text-left px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-xs text-slate-200 border border-slate-700 flex items-center justify-between"
              >
                <span>MySQL Loader</span>
                <Plus className="w-3.5 h-3.5 text-purple-400" />
              </button>
              <button
                onClick={() => addNodeToCanvas('target', 'MongoDB Target', { connectionId: findConnIdByTypes(['mongodb']), table: 'migrated_customers', mode: 'replace' })}
                className="w-full text-left px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-xs text-slate-200 border border-slate-700 flex items-center justify-between"
              >
                <span>MongoDB Loader</span>
                <Plus className="w-3.5 h-3.5 text-purple-400" />
              </button>
              <button
                onClick={() => addNodeToCanvas('target', 'SQLite Loader', { connectionId: findConnIdByTypes(['sqlite'], 'demo-sqlite-store'), table: 'output_table', mode: 'replace' })}
                className="w-full text-left px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-xs text-slate-200 border border-slate-700 flex items-center justify-between"
              >
                <span>SQLite Loader</span>
                <Plus className="w-3.5 h-3.5 text-purple-400" />
              </button>
            </div>
          </div>
        </div>
        )}

        {/* Center: Interactive React Flow Canvas */}
        <div className="flex-1 h-full relative">
          {!showPalette && (
            <button
              onClick={() => setShowPalette(true)}
              className="absolute top-3 left-3 z-10 px-3 py-1.5 rounded-lg bg-slate-900/95 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 shadow-lg cursor-pointer"
              title="Open Node Palette"
            >
              <PanelLeftOpen className="w-3.5 h-3.5 text-blue-400" />
              <span>Nodes</span>
            </button>
          )}
          {selectedEdgeId && (() => {
            const activeEdge = edges.find((e) => e.id === selectedEdgeId);
            if (!activeEdge) return null;
            const srcLabel = String(nodes.find((n) => n.id === activeEdge.source)?.data?.label || activeEdge.source);
            const tgtLabel = String(nodes.find((n) => n.id === activeEdge.target)?.data?.label || activeEdge.target);
            return (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 px-3.5 py-2 rounded-xl bg-slate-900/95 border border-amber-500/50 shadow-xl flex items-center gap-3 text-xs">
                <span className="text-amber-300 font-semibold font-mono truncate max-w-[260px]">
                  {srcLabel} → {tgtLabel}
                </span>
                <span className="text-[11px] text-slate-400 hidden sm:inline">Drag wire end to re-route</span>
                <button
                  onClick={() => handleDeleteEdge(activeEdge.id)}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold flex items-center gap-1 transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Wire</span>
                </button>
                <button
                  onClick={() => setSelectedEdgeId(null)}
                  className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
                  aria-label="Deselect Wire"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })()}
          <ReactFlow
            nodes={nodes}
            edges={edges.map((e) =>
              e.id === selectedEdgeId
                ? { ...e, style: { stroke: '#f59e0b', strokeWidth: 3 } }
                : e
            )}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onReconnect={onReconnect}
            edgesReconnectable
            deleteKeyCode={['Backspace', 'Delete']}
            proOptions={{ hideAttribution: true }}
            nodeTypes={nodeTypes}
            onNodeClick={(_, node) => {
              setSelectedNodeId(node.id);
              setSelectedEdgeId(null);
            }}
            onEdgeClick={(_, edge) => {
              setSelectedEdgeId(edge.id);
              setSelectedNodeId(null);
            }}
            onPaneClick={() => {
              setSelectedNodeId(null);
              setSelectedEdgeId(null);
            }}
            fitView
            className={isDark ? 'bg-slate-950' : 'bg-[#e8edf3]'}
          >
            <Background color={isDark ? '#334155' : '#cbd5e1'} gap={20} size={1} />
            <Controls className={isDark ? '!bg-slate-900 !border-slate-800 !text-white' : '!bg-slate-50 !border-slate-300 !text-slate-900'} />
            <MiniMap
              nodeColor={(n) => {
                if (n.data?.category === 'source') return '#10b981';
                if (n.data?.category === 'target') return '#8b5cf6';
                return '#3b82f6';
              }}
              maskColor={isDark ? 'rgba(15, 23, 42, 0.7)' : 'rgba(226, 232, 240, 0.75)'}
              className={isDark ? '!bg-slate-900 !border-slate-800' : '!bg-slate-50 !border-slate-300'}
            />
          </ReactFlow>
        </div>

        {/* Right Sidebar: Selected Node Properties */}
        {selectedNode && (
          <div className="w-80 bg-slate-900 border-l border-slate-800 p-5 space-y-5 overflow-y-auto select-none flex-shrink-0">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Settings2 className="w-4 h-4 text-blue-400" />
                <h3 className="font-bold text-xs text-white uppercase tracking-wider">Node Properties</h3>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => {
                    setNodes(nodes.filter(n => n.id !== selectedNodeId));
                    setEdges(edges.filter(e => e.source !== selectedNodeId && e.target !== selectedNodeId));
                    setSelectedNodeId(null);
                  }}
                  className="p-1.5 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition cursor-pointer"
                  title="Delete Node"
                  aria-label="Delete Node"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setSelectedNodeId(null)}
                  className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                  title="Close Properties Panel"
                  aria-label="Close Properties Panel"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">Node Label</label>
                <input
                  type="text"
                  value={String(selectedNode.data.label || '')}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNodes(nodes.map(n => n.id === selectedNodeId ? { ...n, data: { ...n.data, label: val } } : n));
                  }}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                />
              </div>

              {selectedNode.data.category !== 'transform' ? (
                <>
                  <div>
                    <label className="block text-slate-400 mb-1">Connection</label>
                    <select
                      value={String(selectedNode.data.connectionId || '')}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateSelectedNodeData({ connectionId: val });
                        fetchTablesForConnection(val);
                      }}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                    >
                      {connections.map(c => (
                        <option key={c.id} value={c.id}>{c.name} ({c.connector_type.toUpperCase()})</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-slate-400">Target / Source Table</label>
                      <button
                        type="button"
                        onClick={() => fetchTablesForConnection(String(selectedNode.data.connectionId || ''))}
                        className="text-[10px] text-blue-400 hover:text-blue-300 flex items-center gap-1 cursor-pointer"
                        title="Load table names from this connection"
                      >
                        <RefreshCw className={`w-3 h-3 ${loadingTablesFor === selectedNode.data.connectionId ? 'animate-spin' : ''}`} />
                        <span>Fetch Tables</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      list={`etl-tables-${selectedNode.id}`}
                      value={String(selectedNode.data.table || '')}
                      onChange={(e) => updateSelectedNodeData({ table: e.target.value })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-white font-mono"
                    />
                    <datalist id={`etl-tables-${selectedNode.id}`}>
                      {(tableSuggestions[String(selectedNode.data.connectionId || '')] || []).map((tblName) => (
                        <option key={tblName} value={tblName} />
                      ))}
                    </datalist>
                  </div>

                  {selectedNode.data.category === 'target' && (
                    <div>
                      <label className="block text-slate-400 mb-1">Write Mode</label>
                      <select
                        value={String(selectedNode.data.mode || 'replace')}
                        onChange={(e) => updateSelectedNodeData({ mode: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                      >
                        <option value="replace">Replace (Drop / Overwrite Table)</option>
                        <option value="append">Append Rows to Existing Table</option>
                      </select>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-slate-400 mb-1">Transform Type</label>
                    <span className="block px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-lg font-mono text-blue-400">
                      {String(selectedNode.data.transformType || '')}
                    </span>
                  </div>

                  {selectedNode.data.transformType === 'filter_rows' && (
                    <div className="space-y-2 p-3 rounded-lg bg-slate-950 border border-slate-800">
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Filter Condition</div>
                      <input
                        type="text"
                        placeholder="Column (e.g. status)"
                        value={String((selectedNode.data.params as any)?.column || '')}
                        onChange={(e) => updateSelectedNodeParams({ column: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded px-2.5 py-1 text-white font-mono"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={String((selectedNode.data.params as any)?.operator || '==')}
                          onChange={(e) => updateSelectedNodeParams({ operator: e.target.value })}
                          className="bg-slate-800 border border-slate-700 rounded px-2 py-1 text-white font-mono"
                        >
                          <option value="==">==</option>
                          <option value="!=">!=</option>
                          <option value=">">&gt;</option>
                          <option value=">=">&gt;=</option>
                          <option value="<">&lt;</option>
                          <option value="<=">&lt;=</option>
                          <option value="contains">contains</option>
                          <option value="not_contains">not_contains</option>
                          <option value="is_null">is_null</option>
                          <option value="is_not_null">is_not_null</option>
                          <option value="in">in (comma list)</option>
                        </select>
                        <input
                          type="text"
                          placeholder="Value"
                          value={String((selectedNode.data.params as any)?.value ?? '')}
                          onChange={(e) => updateSelectedNodeParams({ value: e.target.value })}
                          className="bg-slate-800 border border-slate-700 rounded px-2 py-1 text-white font-mono"
                        />
                      </div>
                    </div>
                  )}

                  {selectedNode.data.transformType === 'rename_columns' && (() => {
                    const mapping = ((selectedNode.data.params as any)?.mapping || {}) as Record<string, string>;
                    const entries = Object.entries(mapping);
                    return (
                      <div className="space-y-2 p-3 rounded-lg bg-slate-950 border border-slate-800">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-400 uppercase">Column Renames</span>
                          <button
                            type="button"
                            onClick={() => {
                              const nextKey = `col_${entries.length + 1}`;
                              updateSelectedNodeParams({ mapping: { ...mapping, [nextKey]: `new_${nextKey}` } });
                            }}
                            className="text-[10px] text-blue-400 hover:text-blue-300 flex items-center gap-0.5 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" /> Add
                          </button>
                        </div>
                        {entries.map(([oldName, newName], idx) => (
                          <div key={idx} className="grid grid-cols-[1fr_1fr_auto] gap-1.5 items-center">
                            <input
                              type="text"
                              value={oldName}
                              placeholder="old"
                              onChange={(e) => {
                                const next: Record<string, string> = {};
                                entries.forEach(([k, v], i) => {
                                  next[i === idx ? e.target.value : k] = v;
                                });
                                updateSelectedNodeParams({ mapping: next });
                              }}
                              className="bg-slate-800 border border-slate-700 rounded px-2 py-1 text-white font-mono text-[11px]"
                            />
                            <input
                              type="text"
                              value={newName}
                              placeholder="new"
                              onChange={(e) => {
                                const next = { ...mapping, [oldName]: e.target.value };
                                updateSelectedNodeParams({ mapping: next });
                              }}
                              className="bg-slate-800 border border-slate-700 rounded px-2 py-1 text-emerald-300 font-mono text-[11px]"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const next = { ...mapping };
                                delete next[oldName];
                                updateSelectedNodeParams({ mapping: next });
                              }}
                              className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    );
                  })()}

                  {selectedNode.data.transformType === 'calculate_column' && (
                    <div className="space-y-2 p-3 rounded-lg bg-slate-950 border border-slate-800">
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Formula Expression</div>
                      <input
                        type="text"
                        placeholder="Target Column (e.g. marks_100)"
                        value={String((selectedNode.data.params as any)?.target_column || '')}
                        onChange={(e) => updateSelectedNodeParams({ target_column: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded px-2.5 py-1 text-white font-mono"
                      />
                      <input
                        type="text"
                        placeholder="e.g. col('marks') * 5"
                        value={String((selectedNode.data.params as any)?.formula || '')}
                        onChange={(e) => updateSelectedNodeParams({ formula: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded px-2.5 py-1 text-emerald-300 font-mono"
                      />
                      <p className="text-[10px] text-slate-400">
                        Use <code className="text-blue-300">col('col_name')</code> for math, e.g. <code className="text-blue-300">col('mark') * 5</code>.
                      </p>
                    </div>
                  )}

                  {selectedNode.data.transformType === 'join' && (
                    <div className="space-y-2 p-3 rounded-lg bg-slate-950 border border-slate-800">
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Multi-Source Join</div>
                      <p className="text-[10px] text-blue-300 bg-blue-500/10 border border-blue-500/20 rounded px-2 py-1">
                        Wire 2 sources into this node: top source = Left, bottom source = Right.
                      </p>
                      <select
                        value={String((selectedNode.data.params as any)?.how || 'inner')}
                        onChange={(e) => updateSelectedNodeParams({ how: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded px-2.5 py-1 text-white font-mono"
                      >
                        <option value="inner">INNER JOIN</option>
                        <option value="left">LEFT JOIN</option>
                        <option value="right">RIGHT JOIN</option>
                        <option value="outer">FULL OUTER JOIN</option>
                      </select>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          placeholder="left_on"
                          value={String((selectedNode.data.params as any)?.left_on || '')}
                          onChange={(e) => updateSelectedNodeParams({ left_on: e.target.value })}
                          className="bg-slate-800 border border-slate-700 rounded px-2 py-1 text-white font-mono"
                        />
                        <input
                          type="text"
                          placeholder="right_on"
                          value={String((selectedNode.data.params as any)?.right_on || '')}
                          onChange={(e) => updateSelectedNodeParams({ right_on: e.target.value })}
                          className="bg-slate-800 border border-slate-700 rounded px-2 py-1 text-white font-mono"
                        />
                      </div>
                    </div>
                  )}

                  {selectedNode.data.transformType === 'aggregate' && (
                    <div className="space-y-2 p-3 rounded-lg bg-slate-950 border border-slate-800">
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Group & Aggregate</div>
                      <input
                        type="text"
                        placeholder="Group By (comma-separated, e.g. city)"
                        value={Array.isArray((selectedNode.data.params as any)?.group_by) ? (selectedNode.data.params as any).group_by.join(', ') : ''}
                        onChange={(e) =>
                          updateSelectedNodeParams({
                            group_by: e.target.value.split(',').map((s) => s.trim()).filter(Boolean)
                          })
                        }
                        className="w-full bg-slate-800 border border-slate-700 rounded px-2.5 py-1 text-white font-mono"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          placeholder="Target column"
                          value={String((selectedNode.data.params as any)?.aggregate_column || '')}
                          onChange={(e) => updateSelectedNodeParams({ aggregate_column: e.target.value })}
                          className="bg-slate-800 border border-slate-700 rounded px-2 py-1 text-white font-mono"
                        />
                        <select
                          value={String((selectedNode.data.params as any)?.function || 'sum')}
                          onChange={(e) => updateSelectedNodeParams({ function: e.target.value })}
                          className="bg-slate-800 border border-slate-700 rounded px-2 py-1 text-white font-mono"
                        >
                          <option value="sum">SUM</option>
                          <option value="count">COUNT</option>
                          <option value="mean">MEAN (AVG)</option>
                          <option value="min">MIN</option>
                          <option value="max">MAX</option>
                        </select>
                      </div>
                    </div>
                  )}

                  {selectedNode.data.transformType === 'deduplicate' && (
                    <div className="space-y-2 p-3 rounded-lg bg-slate-950 border border-slate-800">
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Deduplicate Options</div>
                      <input
                        type="text"
                        placeholder="Key columns (blank = all)"
                        value={Array.isArray((selectedNode.data.params as any)?.columns) ? (selectedNode.data.params as any).columns.join(', ') : ''}
                        onChange={(e) => {
                          const cols = e.target.value.split(',').map((s) => s.trim()).filter(Boolean);
                          updateSelectedNodeParams({ columns: cols.length > 0 ? cols : null });
                        }}
                        className="w-full bg-slate-800 border border-slate-700 rounded px-2.5 py-1 text-white font-mono"
                      />
                      <select
                        value={String((selectedNode.data.params as any)?.keep || 'first')}
                        onChange={(e) => updateSelectedNodeParams({ keep: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded px-2.5 py-1 text-white font-mono"
                      >
                        <option value="first">Keep First Occurrence</option>
                        <option value="last">Keep Last Occurrence</option>
                      </select>
                    </div>
                  )}

                  {selectedNode.data.transformType === 'sort' && (
                    <div className="space-y-2 p-3 rounded-lg bg-slate-950 border border-slate-800">
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Sort Rows</div>
                      <input
                        type="text"
                        placeholder="Column name"
                        value={String((selectedNode.data.params as any)?.column || '')}
                        onChange={(e) => updateSelectedNodeParams({ column: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded px-2.5 py-1 text-white font-mono"
                      />
                      <select
                        value={(selectedNode.data.params as any)?.ascending === false ? 'desc' : 'asc'}
                        onChange={(e) => updateSelectedNodeParams({ ascending: e.target.value === 'asc' })}
                        className="w-full bg-slate-800 border border-slate-700 rounded px-2.5 py-1 text-white font-mono"
                      >
                        <option value="asc">Ascending (A → Z / 0 → 9)</option>
                        <option value="desc">Descending (Z → A / 9 → 0)</option>
                      </select>
                    </div>
                  )}

                  {selectedNode.data.transformType === 'null_handling' && (
                    <div className="space-y-2 p-3 rounded-lg bg-slate-950 border border-slate-800">
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Null Handling</div>
                      <input
                        type="text"
                        placeholder="Column name"
                        value={String((selectedNode.data.params as any)?.column || '')}
                        onChange={(e) => updateSelectedNodeParams({ column: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded px-2.5 py-1 text-white font-mono"
                      />
                      <select
                        value={String((selectedNode.data.params as any)?.strategy || 'drop')}
                        onChange={(e) => updateSelectedNodeParams({ strategy: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded px-2.5 py-1 text-white font-mono"
                      >
                        <option value="drop">Drop Rows with NULL</option>
                        <option value="fill_constant">Fill with Constant Value</option>
                        <option value="fill_mean">Fill with Column Mean</option>
                      </select>
                      {(selectedNode.data.params as any)?.strategy === 'fill_constant' && (
                        <input
                          type="text"
                          placeholder="Fill value"
                          value={String((selectedNode.data.params as any)?.fill_value ?? '')}
                          onChange={(e) => updateSelectedNodeParams({ fill_value: e.target.value })}
                          className="w-full bg-slate-800 border border-slate-700 rounded px-2.5 py-1 text-white font-mono"
                        />
                      )}
                    </div>
                  )}

                  {selectedNode.data.transformType === 'sql_transform' && (
                    <div>
                      <label className="block text-slate-400 mb-1">In-Memory SQL Query</label>
                      <textarea
                        rows={4}
                        value={String((selectedNode.data.params as any)?.query || '')}
                        onChange={(e) => updateSelectedNodeParams({ query: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-white font-mono text-[11px]"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-slate-400 mb-1">Parameters (JSON)</label>
                    <textarea
                      rows={4}
                      value={JSON.stringify(selectedNode.data.params || {}, null, 2)}
                      onChange={(e) => {
                        try {
                          const parsed = JSON.parse(e.target.value);
                          updateSelectedNodeData({ params: parsed });
                        } catch {
                          // Allow intermediate typing while invalid JSON
                        }
                      }}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-emerald-300 font-mono text-[11px]"
                    />
                  </div>

                  <button
                    onClick={() => handlePreviewNode(selectedNode.id)}
                    className="w-full py-2 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/30 text-blue-400 font-semibold flex items-center justify-center gap-1.5 transition"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Preview This Node Diff</span>
                  </button>
                </>
              )}

              {/* Connected Wires Manager */}
              {(() => {
                const connectedEdges = edges.filter((e) => e.source === selectedNode.id || e.target === selectedNode.id);
                return (
                  <div className="pt-3 border-t border-slate-800 space-y-2">
                    <div className="text-[10px] font-bold text-slate-400 uppercase flex items-center justify-between">
                      <span>Connected Wires ({connectedEdges.length})</span>
                    </div>
                    {connectedEdges.length === 0 ? (
                      <div className="text-[11px] text-slate-500">No wires connected yet. Drag blue handle dots on canvas.</div>
                    ) : (
                      <div className="space-y-1.5">
                        {connectedEdges.map((edge) => {
                          const isOut = edge.source === selectedNode.id;
                          const peerId = isOut ? edge.target : edge.source;
                          const peerLabel = String(nodes.find((n) => n.id === peerId)?.data?.label || peerId);
                          return (
                            <div
                              key={edge.id}
                              className="flex items-center justify-between px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-[11px]"
                            >
                              <span className="truncate text-slate-300 font-mono">
                                {isOut ? `→ ${peerLabel}` : `← ${peerLabel}`}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleDeleteEdge(edge.id)}
                                className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                                title="Disconnect Wire"
                              >
                                <Unlink className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
        )}
      </div>

      {/* Node Preview Diff Modal */}
      {nodePreviewData && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-4xl bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="font-bold text-sm text-white flex items-center gap-2">
                  <Eye className="w-4 h-4 text-blue-400" />
                  <span>Node Preview: {nodePreviewData.nodeLabel}</span>
                </h3>
                <div className="text-xs text-slate-400 mt-0.5">{nodePreviewData.reason}</div>
              </div>
              <button onClick={() => setNodePreviewData(null)} className="p-1 text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs font-mono">
              <div className="p-3 rounded bg-slate-950 border border-slate-800">
                <div className="text-slate-400 text-[10px]">Rows In</div>
                <div className="text-white font-bold text-base">{nodePreviewData.rowsIn}</div>
              </div>
              <div className="p-3 rounded bg-slate-950 border border-slate-800">
                <div className="text-slate-400 text-[10px]">Rows Out</div>
                <div className="text-emerald-400 font-bold text-base">{nodePreviewData.rowsOut}</div>
              </div>
              <div className="p-3 rounded bg-slate-950 border border-slate-800">
                <div className="text-slate-400 text-[10px]">Rows Filtered / Rejected</div>
                <div className="text-amber-400 font-bold text-base">{nodePreviewData.rowsRejected}</div>
              </div>
            </div>

            {/* Before vs After Tables */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="font-bold text-xs text-slate-300">BEFORE (Feed to node)</div>
                <div className="overflow-x-auto border border-slate-800 rounded-lg max-h-56">
                  <table className="w-full text-left text-[11px] font-mono">
                    <thead className="bg-slate-950 text-slate-400 sticky top-0">
                      <tr>
                        {nodePreviewData.beforeColumns?.slice(0, 4).map((c: string) => (
                          <th key={c} className="p-2 border-b border-slate-800">{c}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {nodePreviewData.beforeSample?.slice(0, 4).map((r: any, idx: number) => (
                        <tr key={idx} className="hover:bg-slate-800/30">
                          {nodePreviewData.beforeColumns?.slice(0, 4).map((c: string) => (
                            <td key={c} className="p-2 text-slate-300 truncate max-w-[120px]">{String(r[c] ?? '')}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-2">
                <div className="font-bold text-xs text-emerald-400">AFTER (Transformed)</div>
                <div className="overflow-x-auto border border-slate-800 rounded-lg max-h-56">
                  <table className="w-full text-left text-[11px] font-mono">
                    <thead className="bg-slate-950 text-slate-400 sticky top-0">
                      <tr>
                        {nodePreviewData.afterColumns?.slice(0, 4).map((c: string) => (
                          <th key={c} className="p-2 border-b border-slate-800">{c}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {nodePreviewData.afterSample?.slice(0, 4).map((r: any, idx: number) => (
                        <tr key={idx} className="hover:bg-slate-800/30">
                          {nodePreviewData.afterColumns?.slice(0, 4).map((c: string) => (
                            <td key={c} className="p-2 text-slate-300 truncate max-w-[120px]">{String(r[c] ?? '')}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DAG Validation Modal */}
      {validationResult && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                {validationResult.isValid ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                ) : (
                  <AlertTriangle className="w-5 h-5 text-amber-400" />
                )}
                <h3 className="font-bold text-sm text-white">DAG Graph Validation</h3>
              </div>
              <button onClick={() => setValidationResult(null)} className="p-1 text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="text-xs text-slate-300">
              Status: <strong className={validationResult.isValid ? 'text-emerald-400' : 'text-rose-400'}>
                {validationResult.isValid ? 'DAG VALID — Ready to run' : 'VALIDATION ISSUES DETECTED'}
              </strong>
            </div>

            {validationResult.errors?.length > 0 && (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {validationResult.errors.map((e: any, idx: number) => (
                  <div key={idx} className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs">
                    <span className="font-bold text-amber-400 uppercase text-[10px] mr-2">[{e.level}]</span>
                    <span className="text-white">{e.message}</span>
                    {e.details && <div className="text-slate-400 text-[11px] mt-0.5">{e.details}</div>}
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button
                onClick={() => setValidationResult(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dry Run Result Modal */}
      {dryRunData && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center gap-2 text-amber-400 font-bold text-sm">
              <ShieldCheck className="w-5 h-5" />
              <span>Dry Run Analysis Complete</span>
            </div>
            <p className="text-xs text-slate-300">{dryRunData.safetyMessage}</p>
            <div className="grid grid-cols-2 gap-3 text-xs font-mono">
              <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
                <div className="text-slate-400 text-[10px]">Source Rows Detected</div>
                <div className="text-white font-bold text-lg">{dryRunData.sourceRowsDetected}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
                <div className="text-slate-400 text-[10px]">Expected Output Rows</div>
                <div className="text-emerald-400 font-bold text-lg">{dryRunData.expectedOutputRows}</div>
              </div>
            </div>
            {Array.isArray(dryRunData.targetPreviews) && dryRunData.targetPreviews.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold text-slate-400 uppercase">Target Branches ({dryRunData.targetPreviews.length})</div>
                {dryRunData.targetPreviews.map((tp: any) => (
                  <div key={tp.nodeId} className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between text-xs font-mono">
                    <span className="text-slate-200">{tp.label} ({tp.table})</span>
                    <span className="text-emerald-400 font-bold">{tp.expectedRows} rows</span>
                  </div>
                ))}
              </div>
            )}
            <div className="flex justify-end pt-2">
              <button
                onClick={() => setDryRunData(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Execution Result Modal */}
      {executionResult && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-slate-900 border border-emerald-500/40 rounded-xl shadow-2xl p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm">
              <CheckCircle2 className="w-5 h-5" />
              <span>Pipeline Execution Completed!</span>
            </div>
            <div className="grid grid-cols-3 gap-3 text-xs font-mono">
              <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
                <div className="text-slate-400 text-[10px]">Rows Read</div>
                <div className="text-white font-bold text-base">{executionResult.rowsRead}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
                <div className="text-slate-400 text-[10px]">Rows Written</div>
                <div className="text-emerald-400 font-bold text-base">{executionResult.rowsWritten}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
                <div className="text-slate-400 text-[10px]">Duration</div>
                <div className="text-blue-400 font-bold text-base">{executionResult.durationSec}s</div>
              </div>
            </div>
            {Array.isArray(executionResult.targetsExecuted) && executionResult.targetsExecuted.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold text-slate-400 uppercase">Targets Written ({executionResult.targetsExecuted.length})</div>
                {executionResult.targetsExecuted.map((tgt: any) => (
                  <div key={tgt.nodeId} className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between text-xs font-mono">
                    <div>
                      <div className="text-white font-semibold">{tgt.connectionName} → {tgt.table}</div>
                      <div className="text-[10px] text-slate-400 uppercase">{tgt.connectorType} • {tgt.mode}</div>
                    </div>
                    <span className="text-emerald-400 font-bold">{tgt.rowsWritten} rows</span>
                  </div>
                ))}
              </div>
            )}
            <div className="flex justify-end pt-2">
              <button
                onClick={() => setExecutionResult(null)}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Load Pipeline Modal */}
      {showLoadModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-6 space-y-4">
            <h3 className="font-bold text-sm text-white">Load Saved Pipeline</h3>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {savedPipelines.map(p => (
                <div
                  key={p.id}
                  onClick={() => loadSavedPipeline(p.id)}
                  className="p-3 rounded-lg bg-slate-950 border border-slate-800 hover:border-blue-500 cursor-pointer flex items-center justify-between"
                >
                  <span className="font-bold text-xs text-white">{p.name}</span>
                  <span className="text-[10px] text-slate-500 font-mono">{p.updated_at.slice(0, 10)}</span>
                </div>
              ))}
            </div>
            <div className="flex justify-end pt-2">
              <button
                onClick={() => setShowLoadModal(false)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
