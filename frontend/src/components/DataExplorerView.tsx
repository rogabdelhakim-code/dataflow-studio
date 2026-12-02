import React, { useState, useEffect, useMemo } from 'react';
import {
  Table as TableIcon, Database, Search, RefreshCw, ChevronRight,
  ShieldCheck, Sparkles, Filter, ArrowUpDown, Key, Link as LinkIcon,
  PanelLeftClose, PanelLeftOpen, AlertTriangle, Loader2
} from 'lucide-react';
import { Connection, SchemaTree, TableMetadata, TableDataPage, TableProfile } from '../types';
import { api, pickDefaultConnectionId } from '../services/api';
import { useI18n } from '../i18n/i18nContext';

interface DataExplorerViewProps {
  connections: Connection[];
  onOpenAiContext?: (context: any) => void;
}

export const DataExplorerView: React.FC<DataExplorerViewProps> = ({ connections, onOpenAiContext }) => {
  const { t } = useI18n();
  const [selectedConnId, setSelectedConnId] = useState<string>(() => localStorage.getItem('dfs_explorer_conn') || pickDefaultConnectionId(connections));
  const [showTablesSidebar, setShowTablesSidebar] = useState<boolean>(true);
  const [schemaTree, setSchemaTree] = useState<SchemaTree | null>(null);
  const [loadingSchema, setLoadingSchema] = useState<boolean>(false);
  const [schemaError, setSchemaError] = useState<string | null>(null);
  const [selectedTable, setSelectedTable] = useState<string | null>(() => {
    const cid = localStorage.getItem('dfs_explorer_conn') || '';
    return cid ? localStorage.getItem(`dfs_explorer_table_${cid}`) : null;
  });
  const [tableSearch, setTableSearch] = useState('');
  const [activeTab, setActiveTab] = useState<'grid' | 'profiler' | 'er'>(() => {
    const saved = localStorage.getItem('dfs_explorer_subtab');
    return (saved === 'grid' || saved === 'profiler' || saved === 'er') ? saved : 'grid';
  });

  useEffect(() => {
    if (connections.length === 0) return;
    const isValid = selectedConnId && connections.some((c) => c.id === selectedConnId);
    if (!isValid) {
      const fallback = pickDefaultConnectionId(connections);
      setSelectedConnId(fallback);
      setSelectedTable(fallback ? localStorage.getItem(`dfs_explorer_table_${fallback}`) : null);
    }
  }, [connections, selectedConnId]);

  useEffect(() => {
    if (selectedConnId) {
      localStorage.setItem('dfs_explorer_conn', selectedConnId);
    }
  }, [selectedConnId]);

  useEffect(() => {
    if (selectedConnId && selectedTable) {
      localStorage.setItem(`dfs_explorer_table_${selectedConnId}`, selectedTable);
    }
  }, [selectedConnId, selectedTable]);

  useEffect(() => {
    localStorage.setItem('dfs_explorer_subtab', activeTab);
  }, [activeTab]);

  // Grid Data
  const [pageData, setPageData] = useState<TableDataPage | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [sortBy, setSortBy] = useState<string | undefined>();
  const [sortDesc, setSortDesc] = useState(false);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  // Profile Data
  const [tableProfile, setTableProfile] = useState<TableProfile | null>(null);

  const loadSchema = (connId: string, preserveSelection: boolean = false) => {
    if (!connId) return;
    setLoadingSchema(true);
    setSchemaError(null);
    if (!preserveSelection) {
      setSelectedTable(null);
      setPageData(null);
      setCurrentPage(1);
    }
    api.getSchema(connId)
      .then((tree) => {
        setSchemaTree(tree);
        const allNames = Object.values(tree.schemas || {}).flat().map((tbl: any) => tbl.name);
        const storedTable = localStorage.getItem(`dfs_explorer_table_${connId}`);
        const preferred = (preserveSelection ? selectedTable : null) || storedTable || selectedTable;
        if (preferred && allNames.includes(preferred)) {
          setSelectedTable(preferred);
          return;
        }
        setSelectedTable(allNames[0] || null);
      })
      .catch((err) => {
        console.error(err);
        setSchemaError(err?.message || 'Failed to inspect schema from server.');
      })
      .finally(() => setLoadingSchema(false));
  };

  // Load Schema when connection changes
  useEffect(() => {
    if (!selectedConnId) return;
    loadSchema(selectedConnId, false);
  }, [selectedConnId]);

  const allTables: TableMetadata[] = schemaTree
    ? Object.values(schemaTree.schemas).flat()
    : [];

  const selectedTableMeta = allTables.find(tbl => tbl.name === selectedTable);

  const erData = useMemo(() => {
    if (!schemaTree) return null;
    const nodes: any[] = [];
    const edges: any[] = [];
    Object.entries(schemaTree.schemas || {}).forEach(([schemaName, tables]) => {
      (tables || []).forEach((tbl) => {
        nodes.push({
          id: tbl.name,
          label: tbl.name,
          schema: schemaName,
          columns: (tbl.columns || []).map(c => ({
            name: c.name,
            type: c.data_type,
            pk: c.primary_key,
            nullable: c.nullable
          })),
          rowCount: tbl.row_count || 0
        });
        (tbl.foreign_keys || []).forEach((fk) => {
          edges.push({
            id: `${tbl.name}_${fk.constrained_column}->${fk.referred_table}_${fk.referred_column}`,
            source: tbl.name,
            target: fk.referred_table,
            label: `${fk.constrained_column} → ${fk.referred_column}`
          });
        });
      });
    });
    return { connectionId: schemaTree.connection_id, database: schemaTree.database_name, nodes, edges };
  }, [schemaTree]);

  const loadTableData = () => {
    if (!selectedConnId || !selectedTable) return;
    if (schemaTree && schemaTree.connection_id !== selectedConnId) return;
    setLoadingData(true);
    setDataError(null);
    const schemaName = selectedTableMeta?.schema_name;
    api.browseTableData(selectedConnId, selectedTable, currentPage, 50, sortBy, sortDesc, schemaName, filters)
      .then(setPageData)
      .catch((err) => {
        console.error(err);
        setDataError(err?.message || 'Failed to browse table data.');
      })
      .finally(() => setLoadingData(false));

    if (activeTab === 'profiler') {
      api.getTableProfile(selectedConnId, selectedTable, schemaName)
        .then(setTableProfile)
        .catch(console.error);
    }
  };

  // Load Table Data when table changes or pagination/sorting changes
  useEffect(() => {
    loadTableData();
  }, [selectedConnId, selectedTable, currentPage, sortBy, sortDesc, activeTab]);

  const filteredTables = allTables.filter(t =>
    t.name.toLowerCase().includes(tableSearch.toLowerCase())
  );

  return (
    <div className="h-[calc(100vh-4rem)] flex overflow-hidden relative">
      {/* Left Sidebar: Connections & Tables Tree */}
      {showTablesSidebar && (
      <div className="w-72 flex-shrink-0 bg-slate-900 border-r border-slate-800 flex flex-col justify-between">
        <div className="p-4 border-b border-slate-800">
          <div className="flex items-center justify-between mb-2">
            <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              {t('explorer.selectConnection')}
            </label>
            <div className="flex items-center gap-1">
              <button
                onClick={() => loadSchema(selectedConnId, true)}
                disabled={loadingSchema}
                className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer disabled:opacity-40"
                title="Refresh Tables & Schema"
                aria-label="Refresh Schema"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingSchema ? 'animate-spin text-blue-400' : ''}`} />
              </button>
              <button
                onClick={() => setShowTablesSidebar(false)}
                className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                title="Collapse Tables Panel"
              >
                <PanelLeftClose className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <select
            value={selectedConnId}
            onChange={(e) => {
              const nextConn = e.target.value;
              setSelectedTable(nextConn ? localStorage.getItem(`dfs_explorer_table_${nextConn}`) : null);
              setPageData(null);
              setSchemaTree(null);
              setSelectedConnId(nextConn);
            }}
            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
          >
            {connections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.connector_type.toUpperCase()})
              </option>
            ))}
          </select>
        </div>

        {/* Tables Search */}
        <div className="p-3 border-b border-slate-800">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
              placeholder={t('explorer.searchTables')}
              className="w-full bg-slate-800/60 border border-slate-700/60 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Table List */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          <div className="px-2 py-1 text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
            <span>{t('explorer.tables')} ({filteredTables.length})</span>
            {loadingSchema && <Loader2 className="w-3 h-3 animate-spin text-blue-400" />}
          </div>
          {loadingSchema && filteredTables.length === 0 ? (
            <div className="p-4 text-center text-xs text-slate-400 space-y-2">
              <Loader2 className="w-5 h-5 animate-spin text-blue-400 mx-auto" />
              <div>Inspecting tables from server...</div>
            </div>
          ) : schemaError ? (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-[11px] space-y-2">
              <div className="flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                <span>{schemaError}</span>
              </div>
              <button
                onClick={() => loadSchema(selectedConnId, false)}
                className="w-full py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : filteredTables.length === 0 ? (
            <div className="p-4 text-center text-[11px] text-slate-400">
              No tables found. Click the refresh icon above after creating tables.
            </div>
          ) : (
            filteredTables.map((t) => {
            const isSelected = selectedTable === t.name;
            return (
              <button
                key={t.name}
                onClick={() => {
                  setSelectedTable(t.name);
                  setCurrentPage(1);
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs transition ${
                  isSelected
                    ? 'bg-blue-600 text-white font-semibold shadow-md shadow-blue-600/20'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                }`}
              >
                <div className="flex items-center gap-2 truncate">
                  <TableIcon className={`w-3.5 h-3.5 ${isSelected ? 'text-white' : 'text-slate-400'}`} />
                  <span className="truncate">{t.name}</span>
                </div>
                {t.row_count !== undefined && (
                  <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                    isSelected ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-400'
                  }`}>
                    {t.row_count}
                  </span>
                )}
              </button>
            );
          })
          )}
        </div>

        <div className="p-3 border-t border-slate-800 bg-slate-950/40 text-[11px] text-slate-400 font-mono">
          DB: {schemaTree?.database_name || '...'}
        </div>
      </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col overflow-hidden bg-slate-950">
        {selectedTable ? (
          <>
            {/* Table Header & Tabs */}
            <div className="h-14 border-b border-slate-800 px-6 flex items-center justify-between bg-slate-900/60">
              <div className="flex items-center gap-3">
                {!showTablesSidebar && (
                  <button
                    onClick={() => setShowTablesSidebar(true)}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer"
                    title="Show Tables Panel"
                  >
                    <PanelLeftOpen className="w-4 h-4 text-blue-400" />
                  </button>
                )}
                <TableIcon className="w-5 h-5 text-blue-400" />
                <div>
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <span>{selectedTable}</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                      {pageData?.total_rows || 0} rows
                    </span>
                  </h2>
                </div>
              </div>

              {/* View Tabs */}
              <div className="flex items-center gap-2">
                <button
                  onClick={loadTableData}
                  disabled={loadingData}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer disabled:opacity-40"
                  title="Refresh Table Rows"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin text-blue-400' : ''}`} />
                </button>
                <div className="flex bg-slate-800 p-1 rounded-lg text-xs">
                  <button
                    onClick={() => setActiveTab('grid')}
                    className={`px-3 py-1 rounded-md font-medium transition ${
                      activeTab === 'grid' ? 'bg-blue-600 text-white font-semibold' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {t('explorer.browseTab')}
                  </button>
                  <button
                    onClick={() => setActiveTab('profiler')}
                    className={`px-3 py-1 rounded-md font-medium transition ${
                      activeTab === 'profiler' ? 'bg-blue-600 text-white font-semibold' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {t('explorer.profileTab')}
                  </button>
                  <button
                    onClick={() => setActiveTab('er')}
                    className={`px-3 py-1 rounded-md font-medium transition ${
                      activeTab === 'er' ? 'bg-blue-600 text-white font-semibold' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {t('explorer.erTab')}
                  </button>
                </div>

                {onOpenAiContext && (
                  <button
                    onClick={() => onOpenAiContext({ table: selectedTable, columns: pageData?.columns })}
                    className="px-3 py-1.5 rounded-lg bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/30 text-purple-300 text-xs font-semibold flex items-center gap-1.5 transition"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Ask AI</span>
                  </button>
                )}
              </div>
            </div>

            {/* Tab 1: Data Grid */}
            {activeTab === 'grid' && (
              <div className="flex-1 flex flex-col overflow-hidden">
                <div className="flex-1 overflow-auto">
                  <table className="w-full text-left text-xs border-collapse font-mono">
                    <thead className="bg-slate-900 sticky top-0 z-10 border-b border-slate-800 text-slate-400 select-none">
                      <tr>
                        {pageData?.columns.map((col) => (
                          <th
                            key={col}
                            onClick={() => {
                              if (sortBy === col) {
                                setSortDesc(!sortDesc);
                              } else {
                                setSortBy(col);
                                setSortDesc(false);
                              }
                            }}
                            className="px-4 py-3 font-semibold hover:text-white cursor-pointer transition whitespace-nowrap"
                          >
                            <div className="flex items-center gap-1.5">
                              <span>{col}</span>
                              <ArrowUpDown className="w-3 h-3 text-slate-500" />
                            </div>
                            <div className="text-[10px] text-slate-500 font-normal">
                              {pageData.column_types[col]}
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {pageData?.rows.map((row, rIdx) => (
                        <tr key={rIdx} className="hover:bg-slate-800/40 transition">
                          {pageData.columns.map((col) => {
                            const val = row[col];
                            const isNull = val === null || val === undefined;
                            return (
                              <td key={col} className="px-4 py-2 text-slate-300 whitespace-nowrap max-w-xs truncate">
                                {isNull ? (
                                  <span className="text-[10px] px-1 py-0.2 rounded bg-rose-500/10 text-rose-400 font-bold">NULL</span>
                                ) : (
                                  String(val)
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Bar */}
                <div className="h-12 border-t border-slate-800 px-6 flex items-center justify-between text-xs text-slate-400 bg-slate-900">
                  <div>
                    Page <strong className="text-white">{currentPage}</strong> of <strong className="text-white">{pageData?.total_pages || 1}</strong> ({pageData?.total_rows || 0} total rows)
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      disabled={currentPage <= 1}
                      onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                      className="px-3 py-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200"
                    >
                      Previous
                    </button>
                    <button
                      disabled={!pageData || currentPage >= pageData.total_pages}
                      onClick={() => setCurrentPage(p => p + 1)}
                      className="px-3 py-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 2: Column Profiler */}
            {activeTab === 'profiler' && tableProfile && (
              <div className="flex-1 overflow-auto p-6 space-y-6">
                <div className="flex items-center justify-between p-4 rounded-xl bg-slate-900 border border-slate-800">
                  <div>
                    <h3 className="font-bold text-sm text-white">Data Quality Score</h3>
                    <div className="text-xs text-slate-400">Computed across {tableProfile.total_rows} sample rows</div>
                  </div>
                  <div className="text-3xl font-extrabold font-mono text-emerald-400">
                    {tableProfile.quality_score}%
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {tableProfile.column_profiles.map((p) => (
                    <div key={p.column_name} className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="font-bold text-xs text-white">{p.column_name}</div>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-400">
                          {p.data_type}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                        <div className="p-2 rounded bg-slate-950 border border-slate-800/80">
                          <div className="text-slate-400 text-[10px]">Nulls</div>
                          <div className="text-slate-200 font-bold">{p.null_count} ({p.null_percentage}%)</div>
                        </div>
                        <div className="p-2 rounded bg-slate-950 border border-slate-800/80">
                          <div className="text-slate-400 text-[10px]">Uniques</div>
                          <div className="text-slate-200 font-bold">{p.unique_count} ({p.unique_percentage}%)</div>
                        </div>
                      </div>

                      {p.sample_values.length > 0 && (
                        <div>
                          <div className="text-[10px] text-slate-400 mb-1">Sample Values:</div>
                          <div className="flex flex-wrap gap-1">
                            {p.sample_values.map((v, i) => (
                              <span key={i} className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                                {String(v)}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Tab 3: Visual ER Diagram */}
            {activeTab === 'er' && erData && (
              <div className="flex-1 overflow-auto p-6 flex flex-col items-center justify-start">
                <div className="mb-4 text-xs text-slate-400 flex items-center gap-2">
                  <LinkIcon className="w-4 h-4 text-blue-400" />
                  <span>Showing schema relationships across tables ({erData.edges?.length || 0} foreign keys detected)</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 w-full max-w-5xl">
                  {erData.nodes?.map((node: any) => (
                    <div key={node.id} className="rounded-xl bg-slate-900 border border-slate-800 shadow-md overflow-hidden">
                      <div className="px-4 py-2.5 bg-slate-800/80 border-b border-slate-700 font-bold text-xs text-white flex items-center justify-between">
                        <span>{node.label}</span>
                        <span className="text-[10px] text-slate-400">{node.rowCount} rows</span>
                      </div>
                      <div className="p-3 divide-y divide-slate-800/60 font-mono text-xs">
                        {node.columns?.map((c: any) => (
                          <div key={c.name} className="py-1.5 flex items-center justify-between">
                            <span className="flex items-center gap-1.5 text-slate-300">
                              {c.pk && <Key className="w-3 h-3 text-amber-400" />}
                              <span>{c.name}</span>
                            </span>
                            <span className="text-[10px] text-slate-500">{c.type}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : loadingSchema ? (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-400 text-xs gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-blue-400" />
            <span>Loading tables from remote/local connection...</span>
          </div>
        ) : schemaError ? (
          <div className="flex-1 flex flex-col items-center justify-center text-rose-400 text-xs gap-3 p-6 text-center">
            <AlertTriangle className="w-8 h-8" />
            <div className="max-w-md">{schemaError}</div>
            <button
              onClick={() => loadSchema(selectedConnId, false)}
              className="px-4 py-1.5 rounded-lg bg-blue-600 text-white font-semibold cursor-pointer"
            >
              Retry Connection
            </button>
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center text-slate-500 text-xs">
            Select a table from the left sidebar to explore
          </div>
        )}
      </div>
    </div>
  );
};
