import React, { useState } from 'react';
import {
  Table as TableIcon, Download, Play, Plus, Trash2, Filter,
  Calculator, CheckSquare, Layers, ArrowUpDown
} from 'lucide-react';
import { api } from '../services/api';
import { useI18n } from '../i18n/i18nContext';
import { DrilldownModal } from './DrilldownModal';

interface PivotWorkspaceProps {
  connectionId: string;
  tableName: string;
  availableColumns: any[];
}

export const PivotWorkspace: React.FC<PivotWorkspaceProps> = ({
  connectionId,
  tableName,
  availableColumns
}) => {
  const { language } = useI18n();

  // Dimension Configuration
  const [selectedRows, setSelectedRows] = useState<Array<{ column: string; timeGrain?: string }>>([]);
  const [selectedCols, setSelectedCols] = useState<Array<{ column: string; timeGrain?: string }>>([]);
  const [valCol, setValCol] = useState<string>('');
  const [valAgg, setValAgg] = useState<string>('sum');

  // Options
  const [showRowTotals, setShowRowTotals] = useState<boolean>(true);
  const [showColTotals, setShowColTotals] = useState<boolean>(true);
  const [showGrandTotal, setShowGrandTotal] = useState<boolean>(true);

  // Results State
  const [loading, setLoading] = useState<boolean>(false);
  const [pivotResult, setPivotResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  // Drilldown State
  const [drillFilter, setDrillFilter] = useState<any[] | null>(null);
  const [drillTitle, setDrillTitle] = useState<string>('');

  // Initial Defaults if columns change
  React.useEffect(() => {
    if (availableColumns.length > 0 && selectedRows.length === 0) {
      // Pick first categorical or text column as row
      const cat = availableColumns.find(c => c.data_type?.toLowerCase().includes('char') || c.data_type?.toLowerCase().includes('text')) || availableColumns[0];
      setSelectedRows([{ column: cat.name }]);

      // Pick numeric column for value
      const num = availableColumns.find(c => ['int', 'float', 'numeric', 'double', 'decimal', 'real'].some(t => c.data_type?.toLowerCase().includes(t))) || availableColumns[0];
      setValCol(num.name);

      // If date exists, pick as column
      const dt = availableColumns.find(c => c.data_type?.toLowerCase().includes('date') || c.data_type?.toLowerCase().includes('time'));
      if (dt) {
        setSelectedCols([{ column: dt.name, timeGrain: 'year' }]);
      }
    }
  }, [availableColumns]);

  const handleCompute = async () => {
    if (!connectionId || !tableName) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.executePivot({
        connectionId,
        tableName,
        rows: selectedRows,
        columns: selectedCols,
        values: valCol ? [{ column: valCol, aggregation: valAgg }] : [],
        rowTotals: showRowTotals,
        colTotals: showColTotals,
        grandTotal: showGrandTotal,
        maxRows: 50000
      });
      setPivotResult(res);
    } catch (err: any) {
      setError(err.message || 'Failed to compute pivot');
    } finally {
      setLoading(false);
    }
  };

  const handleCellClick = (row: any, colKey: string) => {
    if (colKey === '_row_total') return;
    const filters: any[] = [];
    selectedRows.forEach(r => {
      if (row[r.column] !== undefined) {
        filters.push({ column: r.column, operator: '=', value: row[r.column] });
      }
    });
    if (selectedCols.length > 0 && colKey) {
      // colKey is the column value
      filters.push({ column: selectedCols[0].column, operator: '=', value: colKey });
    }
    setDrillTitle(`Underlying data for ${valCol} (${valAgg.toUpperCase()})`);
    setDrillFilter(filters);
  };

  const handleExportCSV = async () => {
    if (!pivotResult || !pivotResult.data.length) return;
    try {
      const cols = pivotResult.columns.map((c: any) => c.key);
      const blob = await api.exportCSV({
        rows: pivotResult.data,
        columns: cols
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pivot_${tableName}_${Date.now()}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
    }
  };

  const handleExportExcel = async () => {
    if (!pivotResult || !pivotResult.data.length) return;
    try {
      const cols = pivotResult.columns.map((c: any) => c.key);
      const blob = await api.exportExcel({
        rows: pivotResult.data,
        columns: cols,
        title: `Pivot Analysis: ${tableName} (${valAgg.toUpperCase()} of ${valCol})`
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pivot_${tableName}_${Date.now()}.xlsx`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="space-y-6">
      {/* Configuration Panel */}
      <div className="p-5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
              <TableIcon className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-white">
                {language === 'fr' ? 'Configuration du Tableau Croisé Dynamique' : 'Excel-Style Pivot & Crosstab Builder'}
              </h3>
              <p className="text-xs text-slate-400">
                {language === 'fr'
                  ? 'Glissez-déposez ou sélectionnez les dimensions de lignes, colonnes et métriques calculées avec totaux.'
                  : 'Multi-dimensional pivot aggregation with row totals, column totals, grand totals, and click-to-drill.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleExportCSV}
              disabled={!pivotResult || !pivotResult.data.length}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
            <button
              onClick={handleExportExcel}
              disabled={!pivotResult || !pivotResult.data.length}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-400 text-xs font-semibold border border-slate-700 transition cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              Excel
            </button>
            <button
              onClick={handleCompute}
              disabled={loading || !selectedRows.length}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-md shadow-blue-500/20 transition cursor-pointer disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              {loading
                ? (language === 'fr' ? 'Calcul en cours...' : 'Computing...')
                : (language === 'fr' ? 'Générer le Pivot' : 'Compute Pivot Table')}
            </button>
          </div>
        </div>

        {/* Builder Dropzones */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* 1. Rows (Lignes) */}
          <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-slate-300">
              <span className="flex items-center gap-1.5 text-blue-400">
                <Layers className="w-3.5 h-3.5" />
                {language === 'fr' ? 'Lignes (Dimensions)' : 'Row Dimensions'}
              </span>
              <button
                onClick={() => {
                  if (availableColumns.length > 0) {
                    setSelectedRows([...selectedRows, { column: availableColumns[0].name }]);
                  }
                }}
                className="text-[11px] text-blue-400 hover:text-blue-300 flex items-center gap-1"
              >
                <Plus className="w-3 h-3" /> {language === 'fr' ? 'Ajouter' : 'Add'}
              </button>
            </div>

            <div className="space-y-1.5">
              {selectedRows.map((r, idx) => (
                <div key={idx} className="flex items-center gap-2 bg-slate-900 p-1.5 rounded border border-slate-800 text-xs">
                  <select
                    value={r.column}
                    onChange={(e) => {
                      const updated = [...selectedRows];
                      updated[idx].column = e.target.value;
                      setSelectedRows(updated);
                    }}
                    className="flex-1 bg-slate-900 text-slate-100 rounded px-1.5 py-0.5 focus:outline-none"
                  >
                    {availableColumns.map(c => (
                      <option key={c.name} value={c.name} className="bg-slate-900 text-slate-100">{c.name}</option>
                    ))}
                  </select>

                  <select
                    value={r.timeGrain || ''}
                    onChange={(e) => {
                      const updated = [...selectedRows];
                      updated[idx].timeGrain = e.target.value || undefined;
                      setSelectedRows(updated);
                    }}
                    className="bg-slate-800 text-slate-200 rounded px-1.5 py-0.5 text-[10px]"
                  >
                    <option value="">Raw</option>
                    <option value="year">Year</option>
                    <option value="quarter">Quarter</option>
                    <option value="month">Month</option>
                    <option value="day">Day</option>
                  </select>

                  <button
                    onClick={() => setSelectedRows(selectedRows.filter((_, i) => i !== idx))}
                    className="text-slate-500 hover:text-rose-400 p-0.5"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* 2. Columns (Colonnes) */}
          <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-slate-300">
              <span className="flex items-center gap-1.5 text-indigo-400">
                <TableIcon className="w-3.5 h-3.5" />
                {language === 'fr' ? 'Colonnes (Dimensions)' : 'Column Dimensions'}
              </span>
              <button
                onClick={() => {
                  if (availableColumns.length > 0) {
                    setSelectedCols([...selectedCols, { column: availableColumns[0].name }]);
                  }
                }}
                className="text-[11px] text-indigo-400 hover:text-indigo-300 flex items-center gap-1"
              >
                <Plus className="w-3 h-3" /> {language === 'fr' ? 'Ajouter' : 'Add'}
              </button>
            </div>

            <div className="space-y-1.5">
              {selectedCols.map((c, idx) => (
                <div key={idx} className="flex items-center gap-2 bg-slate-900 p-1.5 rounded border border-slate-800 text-xs">
                  <select
                    value={c.column}
                    onChange={(e) => {
                      const updated = [...selectedCols];
                      updated[idx].column = e.target.value;
                      setSelectedCols(updated);
                    }}
                    className="flex-1 bg-slate-900 text-slate-100 rounded px-1.5 py-0.5 focus:outline-none"
                  >
                    {availableColumns.map(col => (
                      <option key={col.name} value={col.name} className="bg-slate-900 text-slate-100">{col.name}</option>
                    ))}
                  </select>

                  <select
                    value={c.timeGrain || ''}
                    onChange={(e) => {
                      const updated = [...selectedCols];
                      updated[idx].timeGrain = e.target.value || undefined;
                      setSelectedCols(updated);
                    }}
                    className="bg-slate-800 text-slate-200 rounded px-1.5 py-0.5 text-[10px]"
                  >
                    <option value="">Raw</option>
                    <option value="year">Year</option>
                    <option value="quarter">Quarter</option>
                    <option value="month">Month</option>
                    <option value="day">Day</option>
                  </select>

                  <button
                    onClick={() => setSelectedCols(selectedCols.filter((_, i) => i !== idx))}
                    className="text-slate-500 hover:text-rose-400 p-0.5"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
              {selectedCols.length === 0 && (
                <div className="text-[11px] text-slate-500 italic py-2">
                  {language === 'fr' ? 'Facultatif : ajoutez pour croiser les données' : 'Optional: add column dimension to cross-tabulate'}
                </div>
              )}
            </div>
          </div>

          {/* 3. Values & Metric Aggregations */}
          <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800 space-y-2">
            <div className="text-xs font-bold text-slate-300 flex items-center gap-1.5 text-emerald-400">
              <Calculator className="w-3.5 h-3.5" />
              {language === 'fr' ? 'Valeur & Agrégation' : 'Metric & Aggregation'}
            </div>

            <div className="flex items-center gap-2">
              <select
                value={valCol}
                onChange={(e) => setValCol(e.target.value)}
                className="flex-1 bg-slate-900 text-slate-100 border border-slate-800 rounded p-1.5 text-xs focus:outline-none"
              >
                {availableColumns.map(c => (
                  <option key={c.name} value={c.name} className="bg-slate-900 text-slate-100">{c.name}</option>
                ))}
              </select>

              <select
                value={valAgg}
                onChange={(e) => setValAgg(e.target.value)}
                className="w-32 bg-slate-900 text-emerald-400 font-bold border border-slate-800 rounded p-1.5 text-xs focus:outline-none"
              >
                <option value="sum">SUM</option>
                <option value="avg">AVERAGE</option>
                <option value="count">COUNT</option>
                <option value="count_distinct">COUNT DISTINCT</option>
                <option value="min">MIN</option>
                <option value="max">MAX</option>
                <option value="median">MEDIAN</option>
              </select>
            </div>

            {/* Totals toggles */}
            <div className="pt-2 border-t border-slate-800/80 flex items-center gap-4 text-[11px] text-slate-400">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showRowTotals}
                  onChange={(e) => setShowRowTotals(e.target.checked)}
                  className="rounded bg-slate-800 border-slate-700 text-blue-600 focus:ring-0"
                />
                <span>Row Totals</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showColTotals}
                  onChange={(e) => setShowColTotals(e.target.checked)}
                  className="rounded bg-slate-800 border-slate-700 text-blue-600 focus:ring-0"
                />
                <span>Col Totals</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showGrandTotal}
                  onChange={(e) => setShowGrandTotal(e.target.checked)}
                  className="rounded bg-slate-800 border-slate-700 text-blue-600 focus:ring-0"
                />
                <span>Grand Total</span>
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs">
          {error}
        </div>
      )}

      {/* Pivot Output Table */}
      {pivotResult && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden shadow-xl">
          <div className="px-5 py-3 border-b border-slate-800 bg-slate-950 flex items-center justify-between text-xs">
            <div className="flex items-center gap-3">
              <span className="font-semibold text-white">
                {language === 'fr' ? 'Résultat du Pivot' : 'Cross-Tabulation Result'}
              </span>
              <span className="text-[11px] font-mono text-slate-400">
                {pivotResult.rowCount} rows × {pivotResult.columns.length} columns • Computed in {pivotResult.durationMs}ms
              </span>
            </div>
            <div className="text-[11px] text-blue-400 font-mono">
              💡 {language === 'fr' ? 'Cliquez sur une cellule pour voir les lignes sources (drill-down)' : 'Click any value cell to drill down into source rows'}
            </div>
          </div>

          <div className="overflow-x-auto max-h-[60vh]">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-950 text-slate-200 sticky top-0 border-b border-slate-800 z-10">
                <tr>
                  {pivotResult.columns.map((col: any) => (
                    <th
                      key={col.key}
                      className={`py-3 px-4 font-bold whitespace-nowrap ${
                        col.isTotal
                          ? 'bg-blue-950/60 text-blue-300 text-right'
                          : col.isDimension
                          ? 'text-slate-300 bg-slate-950'
                          : 'text-right text-slate-300'
                      }`}
                    >
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono">
                {pivotResult.data.map((row: any, rIdx: number) => (
                  <tr key={rIdx} className="hover:bg-blue-600/10 transition">
                    {pivotResult.columns.map((col: any) => {
                      const val = row[col.key];
                      const isDim = col.isDimension;
                      const isTotal = col.isTotal;
                      return (
                        <td
                          key={col.key}
                          onClick={() => !isDim && handleCellClick(row, col.key)}
                          className={`py-2.5 px-4 whitespace-nowrap text-[11px] ${
                            isDim
                              ? 'text-slate-200 font-semibold bg-slate-950/30'
                              : isTotal
                              ? 'text-right font-bold text-blue-300 bg-blue-950/20'
                              : 'text-right text-slate-300 hover:text-blue-400 hover:underline cursor-pointer'
                          }`}
                        >
                          {val !== undefined && val !== null ? (
                            typeof val === 'number' ? val.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 }) : String(val)
                          ) : '0.00'}
                        </td>
                      );
                    })}
                  </tr>
                ))}

                {/* Column Totals Row */}
                {showColTotals && pivotResult.columnTotals && Object.keys(pivotResult.columnTotals).length > 0 && (
                  <tr className="bg-slate-950 text-white font-bold border-t-2 border-slate-700">
                    {pivotResult.columns.map((col: any, idx: number) => {
                      if (col.isDimension) {
                        return idx === 0 ? (
                          <td key={col.key} className="py-3 px-4 uppercase text-[11px] text-blue-400 font-black">
                            {language === 'fr' ? 'TOTAL' : 'TOTAL'}
                          </td>
                        ) : (
                          <td key={col.key} className="py-3 px-4"></td>
                        );
                      }
                      const totalVal = pivotResult.columnTotals[col.key];
                      const isTotal = col.isTotal;
                      return (
                        <td
                          key={col.key}
                          className={`py-3 px-4 text-right text-[11px] font-extrabold ${
                            isTotal ? 'text-emerald-400 bg-emerald-950/30' : 'text-slate-100'
                          }`}
                        >
                          {totalVal !== undefined ? totalVal.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 }) : '0.00'}
                        </td>
                      );
                    })}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Drill-down Modal */}
      <DrilldownModal
        isOpen={!!drillFilter}
        onClose={() => setDrillFilter(null)}
        connectionId={connectionId}
        tableName={tableName}
        filters={drillFilter || []}
        title={drillTitle}
      />
    </div>
  );
};
