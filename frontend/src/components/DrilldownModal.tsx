import React, { useState, useEffect } from 'react';
import { X, Download, Filter, Database, ChevronLeft, ChevronRight, Layers, Table } from 'lucide-react';
import { api } from '../services/api';
import { useI18n } from '../i18n/i18nContext';

interface DrilldownModalProps {
  isOpen: boolean;
  onClose: () => void;
  connectionId: string;
  tableName: string;
  filters: Array<{ column: string; operator?: string; value: any }>;
  title?: string;
}

export const DrilldownModal: React.FC<DrilldownModalProps> = ({
  isOpen,
  onClose,
  connectionId,
  tableName,
  filters,
  title
}) => {
  const { language } = useI18n();
  const [loading, setLoading] = useState<boolean>(false);
  const [data, setData] = useState<{ columns: string[]; rows: any[]; totalCount: number } | null>(null);
  const [page, setPage] = useState<number>(0);
  const pageSize = 25;

  useEffect(() => {
    if (isOpen && connectionId && tableName) {
      loadData(0);
    }
  }, [isOpen, connectionId, tableName, filters]);

  const loadData = async (targetPage: number) => {
    setLoading(true);
    try {
      const res = await api.executeDrilldown({
        connectionId,
        tableName,
        filters,
        limit: pageSize,
        offset: targetPage * pageSize
      });
      setData(res);
      setPage(targetPage);
    } catch (err: any) {
      console.error('Drilldown failed:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleExportCSV = async () => {
    if (!data || !data.rows.length) return;
    try {
      const blob = await api.exportCSV({
        rows: data.rows,
        columns: data.columns
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `drilldown_${tableName}_${Date.now()}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
    }
  };

  const handleExportExcel = async () => {
    if (!data || !data.rows.length) return;
    try {
      const blob = await api.exportExcel({
        rows: data.rows,
        columns: data.columns,
        title: `Drill-Down Data: ${tableName}`
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `drilldown_${tableName}_${Date.now()}.xlsx`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
    }
  };

  if (!isOpen) return null;

  const totalPages = data ? Math.ceil(data.totalCount / pageSize) : 1;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-6 animate-fadeIn">
      <div className="bg-[#0f172a] border border-slate-700/80 rounded-2xl w-full max-w-5xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/80">
          <div className="flex items-center gap-3">
            <span className="p-2 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400">
              <Table className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                {title || (language === 'fr' ? 'Données Sous-Jacentes (Drill-Down)' : 'Underlying Records (Drill-Down)')}
                <span className="text-xs px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20 font-mono">
                  {tableName}
                </span>
              </h2>
              <div className="flex items-center gap-2 text-xs text-slate-400 mt-1">
                <Filter className="w-3.5 h-3.5 text-blue-400" />
                <span>
                  {language === 'fr' ? 'Filtres appliqués :' : 'Active Filters:'}
                </span>
                {filters.map((f, idx) => (
                  <span key={idx} className="bg-slate-800 px-2 py-0.5 rounded text-slate-200 border border-slate-700 font-mono text-[11px]">
                    {f.column} {f.operator || '='} "{String(f.value)}"
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleExportCSV}
              disabled={loading || !data || !data.rows.length}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
            <button
              onClick={handleExportExcel}
              disabled={loading || !data || !data.rows.length}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-400 text-xs font-semibold border border-slate-700 transition cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              Excel
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer ml-2"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-auto p-6">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-20 text-slate-400">
              <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mb-3" />
              <p className="text-xs font-mono">
                {language === 'fr' ? 'Exécution de la requête pushdown...' : 'Executing SQL Pushdown drilldown query...'}
              </p>
            </div>
          ) : !data || data.rows.length === 0 ? (
            <div className="text-center py-16 text-slate-400">
              <Layers className="w-10 h-10 text-slate-600 mx-auto mb-2" />
              <p className="text-sm font-medium">{language === 'fr' ? 'Aucun enregistrement correspondant.' : 'No records match this segment.'}</p>
            </div>
          ) : (
            <div className="border border-slate-800 rounded-xl overflow-hidden bg-slate-900/50">
              <div className="overflow-x-auto max-h-[50vh]">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-950 text-slate-300 font-semibold sticky top-0 border-b border-slate-800 z-10">
                    <tr>
                      <th className="py-2.5 px-3 w-12 text-center text-slate-500 font-mono">#</th>
                      {data.columns.map((col) => (
                        <th key={col} className="py-2.5 px-4 font-semibold whitespace-nowrap">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono text-slate-300">
                    {data.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-blue-600/10 transition">
                        <td className="py-2 px-3 text-center text-slate-500 text-[10px]">
                          {page * pageSize + rIdx + 1}
                        </td>
                        {data.columns.map((col) => {
                          const val = row[col];
                          const isNum = typeof val === 'number';
                          return (
                            <td
                              key={col}
                              className={`py-2 px-4 whitespace-nowrap text-[11px] ${
                                isNum ? 'text-right text-emerald-400' : 'text-slate-300'
                              }`}
                            >
                              {val !== null && val !== undefined ? String(val) : <span className="text-slate-600 italic">null</span>}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer / Pagination */}
        <div className="px-6 py-3 border-t border-slate-800 bg-slate-900/80 flex items-center justify-between text-xs text-slate-400 font-mono">
          <div>
            {data ? (
              <span>
                {language === 'fr' ? 'Total :' : 'Total Records:'}{' '}
                <strong className="text-white">{data.totalCount.toLocaleString()}</strong> rows
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-3">
            <span>
              {language === 'fr' ? 'Page' : 'Page'} {page + 1} / {totalPages || 1}
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => loadData(Math.max(0, page - 1))}
                disabled={page === 0 || loading}
                className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => loadData(Math.min(totalPages - 1, page + 1))}
                disabled={page >= totalPages - 1 || loading}
                className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
