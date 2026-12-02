import React, { useState, useEffect } from 'react';
import ReactECharts from 'echarts-for-react';
import {
  BarChart3, PieChart, TrendingUp, Activity, Calculator, Brain,
  Sparkles, Layers, ShieldCheck, Download, RefreshCw, Plus,
  Trash2, Play, CheckCircle2, AlertTriangle, ArrowRight, Table,
  Clock, Calendar, Cpu, Compass, Sliders, ChevronDown, Filter,
  FileText, Copy, ArrowLeft, ArrowRight as ArrowRightIcon, Maximize2, X
} from 'lucide-react';
import { Connection } from '../types';
import { api, pickDefaultConnectionId } from '../services/api';
import { useI18n } from '../i18n/i18nContext';
import { PivotWorkspace } from './PivotWorkspace';
import { DrilldownModal } from './DrilldownModal';
import { CardBuilderModal } from './CardBuilderModal';

interface AnalyticsViewProps {
  connections: Connection[];
  onOpenAiWithContext?: (context: any) => void;
  isDark?: boolean;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ connections, onOpenAiWithContext, isDark = true }) => {
  const { t, language } = useI18n();

  // Selected Data Target
  const [selectedConnId, setSelectedConnId] = useState<string>(() => localStorage.getItem('dfs_analytics_conn') || '');
  const [tables, setTables] = useState<string[]>([]);
  const [selectedTable, setSelectedTable] = useState<string>(() => {
    const cid = localStorage.getItem('dfs_analytics_conn') || '';
    return cid ? (localStorage.getItem(`dfs_analytics_table_${cid}`) || '') : '';
  });
  const [columns, setColumns] = useState<any[]>([]);

  // Active Sub-tab
  const [activeTab, setActiveTab] = useState<
    'dashboard' | 'pivot' | 'profiler' | 'stats' | 'distribution' | 'correlation' | 'probability' | 'regression' | 'bi' | 'schedules'
  >(() => (localStorage.getItem('dfs_analytics_subtab') as any) || 'dashboard');

  // Loading & Error States
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Tab 1: Dashboard State
  const [dashboards, setDashboards] = useState<any[]>([]);
  const [currentDashboard, setCurrentDashboard] = useState<any>({
    title: 'Executive Analytics Dashboard',
    organization: 'DataFlow Studio Live BI',
    description: 'Real-time analytical metrics computed via SQL pushdown',
    refreshSec: 0,
    cards: []
  });
  const [dashboardLoading, setDashboardLoading] = useState<boolean>(false);
  const [lastRefreshed, setLastRefreshed] = useState<string>(new Date().toLocaleTimeString());

  // Global Dashboard Filters
  const [dateRange, setDateRange] = useState<string>('all');
  const [filterColumn, setFilterColumn] = useState<string>('auto');
  const [filterCategory, setFilterCategory] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [statusOptions, setStatusOptions] = useState<string[]>([]);
  const [showCardBuilder, setShowCardBuilder] = useState<boolean>(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);

  // Drilldown Modal State
  const [drillFilter, setDrillFilter] = useState<any[] | null>(null);
  const [drillTitle, setDrillTitle] = useState<string>('');

  // Tab 2: Profiler State
  const [profileResult, setProfileResult] = useState<any>(null);

  // Tab 3: Descriptive Stats
  const [selectedColumn, setSelectedColumn] = useState<string>('');
  const [statsResult, setStatsResult] = useState<any>(null);

  // Tab 4: Distribution
  const [distBins, setDistBins] = useState<number>(15);
  const [distResult, setDistResult] = useState<any>(null);

  // Tab 5: Correlation
  const [corrColX, setCorrColX] = useState<string>('');
  const [corrColY, setCorrColY] = useState<string>('');
  const [bivariateResult, setBivariateResult] = useState<any>(null);
  const [corrMatrixResult, setCorrMatrixResult] = useState<any>(null);

  // Tab 6: Probability & Tests
  const [probColA, setProbColA] = useState<string>('');
  const [probValA, setProbValA] = useState<string>('');
  const [probColB, setProbColB] = useState<string>('');
  const [probValB, setProbValB] = useState<string>('');
  const [probResult, setProbResult] = useState<any>(null);
  const [selectedDistType, setSelectedDistType] = useState<string>('normal');
  const [distParams, setDistParams] = useState<any>({ mean: 0, std: 1, n: 10, p: 0.5, lambda: 5 });
  const [theoResult, setTheoResult] = useState<any>(null);

  // Hypothesis Tests
  const [selectedTest, setSelectedTest] = useState<string>('one_sample_t_test');
  const [testParams, setTestParams] = useState<any>({ hypothesized_mean: 0, alpha: 0.05 });
  const [testResult, setTestResult] = useState<any>(null);

  // Tab 7: Regression
  const [regTargetCol, setRegTargetCol] = useState<string>('');
  const [regFeatureCols, setRegFeatureCols] = useState<string[]>([]);
  const [regressionResult, setRegressionResult] = useState<any>(null);

  // Tab 8: BI Guides
  const [metabaseGuide, setMetabaseGuide] = useState<any>(null);
  const [powerBiGuide, setPowerBiGuide] = useState<any>(null);

  // Tab 9: Schedules & Automation Monitor
  const [schedules, setSchedules] = useState<any[]>([]);
  const [runningJobs, setRunningJobs] = useState<any[]>([]);
  const [jobHistory, setJobHistory] = useState<any[]>([]);
  const [newSchedulePipeline, setNewSchedulePipeline] = useState<string>('Production Sync Pipeline');
  const [newScheduleCron, setNewScheduleCron] = useState<string>('0 * * * *');
  const [newScheduleInterval, setNewScheduleInterval] = useState<string>('hourly');

  // Initialize Connection
  useEffect(() => {
    if (connections.length === 0) return;
    const isValid = selectedConnId && connections.some((c) => c.id === selectedConnId);
    if (!isValid) {
      const fallback = pickDefaultConnectionId(connections);
      setSelectedConnId(fallback);
      setSelectedTable(fallback ? (localStorage.getItem(`dfs_analytics_table_${fallback}`) || '') : '');
    }
  }, [connections, selectedConnId]);

  useEffect(() => {
    if (selectedConnId) localStorage.setItem('dfs_analytics_conn', selectedConnId);
  }, [selectedConnId]);

  useEffect(() => {
    if (selectedConnId && selectedTable) {
      localStorage.setItem(`dfs_analytics_table_${selectedConnId}`, selectedTable);
    }
  }, [selectedConnId, selectedTable]);

  useEffect(() => {
    localStorage.setItem('dfs_analytics_subtab', activeTab);
  }, [activeTab]);

  // Load Tables on Connection Select
  const loadTablesForConnection = (connId: string, preserveSelection: boolean = false) => {
    if (!connId) return;
    setError(null);
    if (!preserveSelection) {
      setTables([]);
      setSelectedTable('');
      setColumns([]);
    }
    api.getSchema(connId).then(schema => {
      const allTables: string[] = [];
      Object.values(schema.schemas || {}).forEach((tList: any) => {
        tList.forEach((t: any) => allTables.push(t.name));
      });
      setTables(allTables);
      if (allTables.length > 0) {
        const storedTable = localStorage.getItem(`dfs_analytics_table_${connId}`) || '';
        const preferred = (preserveSelection ? selectedTable : '') || storedTable || selectedTable;
        if (preferred && allTables.includes(preferred)) {
          setSelectedTable(preferred);
        } else {
          setSelectedTable(allTables[0]);
        }
      }
    }).catch(err => {
      console.error(err);
      const conn = connections.find(c => c.id === connId);
      const connLabel = conn ? `${conn.name} (${conn.host || conn.connector_type})` : connId;
      setError(
        language === 'fr'
          ? `Impossible de se connecter à "${connLabel}". Vérifiez que le serveur de base de données est démarré ou sélectionnez une connexion locale.`
          : `Failed to connect to "${connLabel}". Ensure the database service is running or switch to a local connection.`
      );
    });
  };

  useEffect(() => {
    loadTablesForConnection(selectedConnId, false);
  }, [selectedConnId]);

  // Load Columns on Table Select
  useEffect(() => {
    if (!selectedConnId || !selectedTable) return;
    api.getTableMetadata(selectedConnId, selectedTable).then(meta => {
      setColumns(meta.columns || []);
      const numCols = (meta.columns || []).filter(c => 
        ['integer', 'int', 'real', 'double', 'float', 'numeric', 'decimal'].some(t => c.data_type.toLowerCase().includes(t))
      );
      if (numCols.length > 0) {
        setSelectedColumn(numCols[0].name);
        setCorrColX(numCols[0].name);
        setRegTargetCol(numCols[0].name);
        if (numCols.length > 1) {
          setCorrColY(numCols[1].name);
          setRegFeatureCols([numCols[1].name]);
        }
      }
    }).catch(console.error);
  }, [selectedConnId, selectedTable]);

  // Load Saved Dashboards & Schedules
  useEffect(() => {
    api.getDashboards().then(setDashboards).catch(console.error);
    api.getSchedules().then(setSchedules).catch(console.error);
  }, []);

  // --------------------------------------------------------------------------
  // ACTIONS
  // --------------------------------------------------------------------------

  const handleRunProfiler = async () => {
    if (!selectedConnId || !selectedTable) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.autoProfile(selectedConnId, selectedTable);
      setProfileResult(res);
      setActiveTab('profiler');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleComputeStats = async () => {
    if (!selectedConnId || !selectedTable || !selectedColumn) return;
    setLoading(true);
    setError(null);
    try {
      const colMeta = columns.find(c => c.name === selectedColumn);
      const isNum = colMeta && ['int', 'float', 'double', 'numeric', 'real'].some(t => colMeta.data_type.toLowerCase().includes(t));
      if (isNum) {
        const res = await api.getNumericStats(selectedConnId, selectedTable, selectedColumn);
        setStatsResult({ type: 'numeric', data: res });
      } else {
        const res = await api.getCategoricalStats(selectedConnId, selectedTable, selectedColumn);
        setStatsResult({ type: 'categorical', data: res });
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleComputeDistribution = async () => {
    if (!selectedConnId || !selectedTable || !selectedColumn) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getDistribution(selectedConnId, selectedTable, selectedColumn, distBins);
      setDistResult(res);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleComputeCorrelation = async () => {
    if (!selectedConnId || !selectedTable || !corrColX || !corrColY) return;
    setLoading(true);
    setError(null);
    try {
      const bRes = await api.getBivariate(selectedConnId, selectedTable, corrColX, corrColY);
      const mRes = await api.getCorrelationMatrix(selectedConnId, selectedTable);
      setBivariateResult(bRes);
      setCorrMatrixResult(mRes);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRunStatisticalTest = async () => {
    if (!selectedConnId || !selectedTable) return;
    setLoading(true);
    setError(null);
    try {
      const params: any = { ...testParams };
      if (selectedTest === 'one_sample_t_test') {
        params.column = selectedColumn;
      }
      const res = await api.executeStatisticalTest({
        connectionId: selectedConnId,
        tableName: selectedTable,
        testType: selectedTest,
        parameters: params
      });
      setTestResult(res);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRunRegression = async () => {
    if (!selectedConnId || !selectedTable || !regTargetCol || regFeatureCols.length === 0) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.executeRegression({
        connectionId: selectedConnId,
        tableName: selectedTable,
        targetColumn: regTargetCol,
        featureColumns: regFeatureCols
      });
      setRegressionResult(res);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleLoadBiGuides = async () => {
    if (!selectedConnId) return;
    try {
      const mb = await api.getMetabaseGuide(selectedConnId, selectedTable);
      const pb = await api.getPowerBiGuide(selectedConnId, selectedTable);
      setMetabaseGuide(mb);
      setPowerBiGuide(pb);
    } catch (err: any) {
      console.error(err);
    }
  };

  // Build real SQL-backed default KPI & Chart cards for any selected table
  const buildDefaultCardsForTable = (tbl: string, cols: any[]) => {
    const numCols = cols.filter(c =>
      ['integer', 'int', 'real', 'double', 'float', 'numeric', 'decimal'].some(t => c.data_type?.toLowerCase().includes(t))
    );
    const primaryNumCol = numCols.find(c => !c.name.toLowerCase().endsWith('_id') && c.name.toLowerCase() !== 'id') || numCols[0];
    const catCols = cols.filter(c =>
      ['char', 'text', 'varchar', 'string'].some(t => c.data_type?.toLowerCase().includes(t)) &&
      !['email', 'phone', 'password'].some(skip => c.name.toLowerCase().includes(skip))
    );
    const dateCol = cols.find(c =>
      ['date', 'time'].some(t => c.data_type?.toLowerCase().includes(t)) ||
      ['created_at', 'order_date', 'date', 'updated_at'].includes(c.name.toLowerCase())
    );
    const statusCol = catCols.find(c => ['status', 'state', 'type', 'category'].includes(c.name.toLowerCase()));
    const dim1 = catCols.find(c => c.name !== statusCol?.name && !c.name.toLowerCase().includes('date')) || catCols[0] || cols[0];
    const dim2 = statusCol || catCols.find(c => c.name !== dim1?.name) || dim1;

    const cards: any[] = [
      {
        id: 'kpi-total-rows',
        type: 'kpi',
        chartType: 'kpi',
        title: language === 'fr' ? `Total Lignes (${tbl})` : `Total ${tbl} Records`,
        dimension: '',
        measure: '*',
        aggregation: 'count',
        value: '...',
        subtitle: 'Live row count',
        color: 'from-emerald-600 to-teal-500'
      },
      primaryNumCol
        ? {
            id: 'kpi-sum-metric',
            type: 'kpi',
            chartType: 'kpi',
            title: language === 'fr' ? `Total ${primaryNumCol.name}` : `Total ${primaryNumCol.name}`,
            dimension: '',
            measure: primaryNumCol.name,
            aggregation: 'sum',
            value: '...',
            subtitle: `SUM(${primaryNumCol.name})`,
            color: 'from-blue-600 to-indigo-500'
          }
        : {
            id: 'kpi-distinct-dim1',
            type: 'kpi',
            chartType: 'kpi',
            title: `Distinct ${dim1?.name || 'Values'}`,
            dimension: '',
            measure: dim1?.name || '*',
            aggregation: dim1 ? 'count_distinct' : 'count',
            value: '...',
            subtitle: `Unique ${dim1?.name || 'rows'}`,
            color: 'from-blue-600 to-indigo-500'
          },
      primaryNumCol
        ? {
            id: 'kpi-avg-metric',
            type: 'kpi',
            chartType: 'kpi',
            title: language === 'fr' ? `Moyenne ${primaryNumCol.name}` : `Avg ${primaryNumCol.name}`,
            dimension: '',
            measure: primaryNumCol.name,
            aggregation: 'avg',
            value: '...',
            subtitle: `AVG(${primaryNumCol.name})`,
            color: 'from-purple-600 to-pink-500'
          }
        : {
            id: 'kpi-distinct-dim2',
            type: 'kpi',
            chartType: 'kpi',
            title: `Distinct ${dim2?.name || 'Groups'}`,
            dimension: '',
            measure: dim2?.name || '*',
            aggregation: dim2 ? 'count_distinct' : 'count',
            value: '...',
            subtitle: `Unique ${dim2?.name || 'entries'}`,
            color: 'from-purple-600 to-pink-500'
          },
      statusCol || primaryNumCol
        ? {
            id: 'kpi-max-or-status',
            type: 'kpi',
            chartType: 'kpi',
            title: primaryNumCol ? `Peak ${primaryNumCol.name}` : `Distinct ${statusCol!.name}`,
            dimension: '',
            measure: primaryNumCol ? primaryNumCol.name : statusCol!.name,
            aggregation: primaryNumCol ? 'max' : 'count_distinct',
            value: '...',
            subtitle: primaryNumCol ? `MAX(${primaryNumCol.name})` : `Unique ${statusCol!.name}`,
            color: 'from-amber-600 to-orange-500'
          }
        : {
            id: 'kpi-cols-count',
            type: 'kpi',
            chartType: 'kpi',
            title: 'Schema Columns',
            dimension: '',
            measure: '*',
            aggregation: 'count',
            staticValue: String(cols.length),
            value: String(cols.length),
            subtitle: 'Discovered attributes',
            color: 'from-amber-600 to-orange-500'
          }
    ];

    if (dim1) {
      cards.push({
        id: 'chart-primary-bar',
        type: 'chart',
        chartType: 'bar',
        title: primaryNumCol
          ? `${primaryNumCol.name} by ${dim1.name}`
          : `${tbl} by ${dim1.name}`,
        dimension: dim1.name,
        measure: primaryNumCol ? primaryNumCol.name : '*',
        aggregation: primaryNumCol ? 'sum' : 'count',
        width: 'half',
        data: [],
        subtitle: primaryNumCol ? `SUM(${primaryNumCol.name}) grouped by ${dim1.name}` : `COUNT(*) grouped by ${dim1.name}`
      });
    }

    if (dateCol || dim2) {
      const useDate = Boolean(dateCol && dateCol.name !== dim1?.name);
      cards.push({
        id: 'chart-secondary-trend',
        type: 'chart',
        chartType: useDate ? 'line' : 'donut',
        title: useDate
          ? `${primaryNumCol ? primaryNumCol.name : tbl} Trend (${dateCol!.name})`
          : `${tbl} by ${dim2.name}`,
        dimension: useDate ? dateCol!.name : dim2.name,
        timeGrain: useDate ? 'month' : undefined,
        measure: primaryNumCol ? primaryNumCol.name : '*',
        aggregation: primaryNumCol ? 'sum' : 'count',
        width: 'half',
        data: [],
        subtitle: useDate ? `Monthly aggregation on ${dateCol!.name}` : `Breakdown by ${dim2.name}`
      });
    }

    return cards;
  };

  const buildGlobalFilterList = (cols: any[], dRange: string, fCol: string, fText: string, fStatus: string) => {
    const filters: Array<{ column: string; operator: string; value: string }> = [];
    const dateCol = cols.find(c =>
      ['date', 'time'].some(t => c.data_type?.toLowerCase().includes(t)) ||
      ['created_at', 'order_date', 'date', 'updated_at'].includes(c.name.toLowerCase())
    );
    const statusCol = cols.find(c => ['status', 'state'].includes(c.name.toLowerCase())) ||
      cols.find(c => ['char', 'text', 'varchar', 'string'].some(t => c.data_type?.toLowerCase().includes(t)));
    const textCol = fCol !== 'auto'
      ? cols.find(c => c.name === fCol)
      : cols.find(c => ['category', 'country', 'city', 'region', 'segment', 'product', 'nom', 'first_name'].some(k => c.name.toLowerCase().includes(k))) ||
        cols.find(c => ['char', 'text', 'varchar', 'string'].some(t => c.data_type?.toLowerCase().includes(t)));

    if (dRange !== 'all' && dateCol) {
      const now = new Date();
      let cutoff = new Date(now);
      if (dRange === 'today') cutoff.setDate(now.getDate() - 1);
      else if (dRange === '7d') cutoff.setDate(now.getDate() - 7);
      else if (dRange === '30d') cutoff.setDate(now.getDate() - 30);
      else if (dRange === 'ytd') cutoff = new Date(now.getFullYear(), 0, 1);
      filters.push({ column: dateCol.name, operator: '>=', value: cutoff.toISOString().slice(0, 10) });
    }
    if (fText.trim() && textCol) {
      filters.push({ column: textCol.name, operator: 'contains', value: fText.trim() });
    }
    if (fStatus !== 'all' && statusCol) {
      filters.push({ column: statusCol.name, operator: '=', value: fStatus });
    }
    return filters;
  };

  const querySingleCardData = async (
    card: any,
    connId: string,
    tbl: string,
    activeFilters: any[]
  ) => {
    if (card.staticValue !== undefined) return card;
    const measureCol = card.measure || '*';
    const agg = (card.aggregation || (measureCol === '*' ? 'count' : 'sum')).toLowerCase();
    const alias = `${agg}_${measureCol}`;
    const dimList = card.dimension
      ? [{ column: card.dimension, alias: card.dimension, ...(card.timeGrain ? { timeGrain: card.timeGrain } : {}) }]
      : [];

    try {
      const res = await api.executeAnalyticsQuery({
        connectionId: connId,
        tableName: tbl,
        dimensions: dimList,
        measures: [{ column: measureCol, aggregation: agg, alias }],
        filters: activeFilters,
        sortBy: card.dimension && card.timeGrain ? card.dimension : (card.dimension ? alias : undefined),
        sortDesc: card.timeGrain ? false : true,
        limit: card.chartType === 'table' ? 20 : 12
      });

      const rows = res.rows || [];
      if (card.type === 'kpi') {
        const rawVal = rows.length > 0 ? Object.values(rows[0])[0] : 0;
        const numVal = Number(rawVal);
        const formatted = Number.isFinite(numVal)
          ? (Number.isInteger(numVal) ? numVal.toLocaleString() : numVal.toLocaleString(undefined, { maximumFractionDigits: 2 }))
          : String(rawVal ?? '0');
        return {
          ...card,
          value: formatted,
          subtitle: activeFilters.length > 0 ? `${agg.toUpperCase()}(${measureCol}) • Filtered` : `${agg.toUpperCase()}(${measureCol})`
        };
      }

      const dimKey = card.dimension || res.columns?.[0] || 'label';
      const valKey = res.columns?.find((c: string) => c !== dimKey) || alias;
      return {
        ...card,
        data: rows.map((r: any) => ({
          label: String(r[dimKey] ?? 'N/A'),
          val: Number(r[valKey] ?? 0)
        })),
        rawRows: rows,
        rawCols: res.columns || [],
        rowsAnalyzed: res.rowsAnalyzed || rows.length
      };
    } catch {
      return card;
    }
  };

  const refreshDashboardCards = async (
    cardsToRun: any[],
    connId: string,
    tbl: string,
    cols: any[],
    dRange: string = dateRange,
    fCol: string = filterColumn,
    fText: string = filterCategory,
    fStatus: string = filterStatus
  ) => {
    if (!connId || !tbl || cardsToRun.length === 0) return;
    setDashboardLoading(true);
    const activeFilters = buildGlobalFilterList(cols, dRange, fCol, fText, fStatus);
    try {
      const updated = await Promise.all(
        cardsToRun.map((card) => querySingleCardData(card, connId, tbl, activeFilters))
      );
      setCurrentDashboard((prev: any) => ({ ...prev, cards: updated }));
      setLastRefreshed(new Date().toLocaleTimeString());
    } finally {
      setDashboardLoading(false);
    }
  };

  // Auto-populate live Executive Dashboard cards & Status filter options when table/columns load
  useEffect(() => {
    if (!selectedConnId || !selectedTable || columns.length === 0) return;

    const statusCol = columns.find(c => ['status', 'state'].includes(c.name.toLowerCase())) ||
      columns.find(c => ['char', 'text', 'varchar', 'string'].some(t => c.data_type?.toLowerCase().includes(t)));
    if (statusCol) {
      api.executeAnalyticsQuery({
        connectionId: selectedConnId,
        tableName: selectedTable,
        dimensions: [{ column: statusCol.name, alias: statusCol.name }],
        measures: [{ column: '*', aggregation: 'count', alias: 'cnt' }],
        limit: 12
      }).then((res) => {
        const vals = (res.rows || []).map((r: any) => String(r[statusCol.name])).filter(Boolean);
        setStatusOptions(vals);
      }).catch(() => setStatusOptions([]));
    } else {
      setStatusOptions([]);
    }

    const connName = connections.find(c => c.id === selectedConnId)?.name || selectedConnId;
    const defaultCards = buildDefaultCardsForTable(selectedTable, columns);
    setFilterStatus('all');
    setCurrentDashboard((prev: any) => ({
      ...prev,
      title: `${selectedTable} Executive Dashboard`,
      organization: connName,
      description: `Live SQL Pushdown metrics on ${connName} → ${selectedTable}`,
      cards: defaultCards
    }));
    refreshDashboardCards(defaultCards, selectedConnId, selectedTable, columns, dateRange, filterColumn, filterCategory, 'all');
  }, [selectedConnId, selectedTable, columns]);

  // Load Dashboards & Schedules
  const loadSavedDashboards = async () => {
    try {
      const list = await api.getDashboards();
      setDashboards(list);
    } catch (e) {
      console.error(e);
    }
  };

  const loadSchedulesAndJobs = async () => {
    try {
      const [sList, rList, hList] = await Promise.all([
        api.getSchedules(),
        api.getRunningJobs(),
        api.getJobHistory(50)
      ]);
      setSchedules(sList);
      setRunningJobs(rList);
      setJobHistory(hList);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    loadSavedDashboards();
    loadSchedulesAndJobs();
    const interval = setInterval(() => {
      if (activeTab === 'schedules') {
        loadSchedulesAndJobs();
      }
    }, 4000);
    return () => clearInterval(interval);
  }, [activeTab]);

  const handleSaveDashboard = async () => {
    try {
      await api.saveDashboard(currentDashboard);
      setSaveSuccessMsg(language === 'fr' ? 'Tableau de bord enregistré !' : 'Dashboard saved to SQLite metadata repository!');
      setTimeout(() => setSaveSuccessMsg(null), 3500);
      loadSavedDashboards();
    } catch (err: any) {
      setError(err.message || 'Failed to save dashboard');
    }
  };

  const handleExportDashboardPDF = async () => {
    try {
      const kpis = currentDashboard.cards.filter((c: any) => c.type === 'kpi').map((c: any) => ({
        label: c.title,
        value: c.value,
        subtext: c.subtitle
      }));

      const tableRows: any[] = [];
      currentDashboard.cards.filter((c: any) => c.type === 'chart' && c.data).forEach((c: any) => {
        c.data.forEach((d: any) => {
          tableRows.push({
            Metric_Chart: c.title,
            Dimension: d.label,
            Value: d.val
          });
        });
      });

      const blob = await api.exportPDF({
        title: currentDashboard.title,
        metadata: {
          Organization: currentDashboard.organization,
          Source: `${selectedConnId} (${selectedTable})`,
          Date_Range: dateRange.toUpperCase(),
          Category_Filter: filterCategory || 'All',
          Status_Filter: filterStatus.toUpperCase()
        },
        kpis: kpis.length > 0 ? kpis : undefined,
        rows: tableRows.length > 0 ? tableRows : undefined,
        columns: ['Metric_Chart', 'Dimension', 'Value']
      });

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `dashboard_report_${Date.now()}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err.message || 'Failed to export PDF');
    }
  };

  const handleMoveCardById = (cardId: string, direction: 'left' | 'right') => {
    const cards = [...currentDashboard.cards];
    const targetCard = cards.find((c: any) => c.id === cardId);
    if (!targetCard) return;
    const isKpi = targetCard.type === 'kpi';
    const groupIndices = cards
      .map((c: any, idx: number) => ((c.type === 'kpi') === isKpi ? idx : -1))
      .filter((idx: number) => idx !== -1);
    const posInGroup = groupIndices.indexOf(cards.indexOf(targetCard));
    const swapPos = direction === 'left' ? posInGroup - 1 : posInGroup + 1;
    if (swapPos < 0 || swapPos >= groupIndices.length) return;
    const idxA = groupIndices[posInGroup];
    const idxB = groupIndices[swapPos];
    [cards[idxA], cards[idxB]] = [cards[idxB], cards[idxA]];
    setCurrentDashboard({ ...currentDashboard, cards });
  };

  const handleDuplicateCard = (card: any) => {
    const copy = { ...card, id: `c-${Date.now()}`, title: `${card.title} (Copy)` };
    setCurrentDashboard({ ...currentDashboard, cards: [...currentDashboard.cards, copy] });
  };

  const handleResizeCard = (cardId: string) => {
    const order: Array<'third' | 'half' | 'full'> = ['third', 'half', 'full'];
    const updated = currentDashboard.cards.map((c: any) => {
      if (c.id === cardId) {
        const cur = c.width || 'half';
        const next = order[(order.indexOf(cur) + 1) % order.length];
        return { ...c, width: next };
      }
      return c;
    });
    setCurrentDashboard({ ...currentDashboard, cards: updated });
  };

  const handleChartDrilldown = (card: any, clickedName: string) => {
    const dim = card.dimension || columns[0]?.name;
    if (!dim) return;
    const activeFilters = buildGlobalFilterList(columns, dateRange, filterColumn, filterCategory, filterStatus);
    const filters = card.timeGrain
      ? [{ column: dim, operator: 'contains', value: String(clickedName).slice(0, 7) }, ...activeFilters]
      : [{ column: dim, operator: '=', value: String(clickedName) }, ...activeFilters];
    setDrillTitle(`Underlying data for ${card.title} (${clickedName})`);
    setDrillFilter(filters);
  };

  return (
    <div className="flex-1 flex flex-col bg-[#0b1120] text-slate-100 overflow-y-auto">
      {/* Workspace Header */}
      <div className="border-b border-slate-800 bg-[#0f172a]/80 backdrop-blur px-6 py-4 flex flex-wrap items-center justify-between gap-4 sticky top-0 z-20">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-400">
              <Calculator className="w-5 h-5" />
            </span>
            <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
              {language === 'fr' ? 'Analytique, Statistiques & Tableaux de Bord' : 'Analytics, Statistics & Dashboards'}
              <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                SQL Pushdown
              </span>
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            {language === 'fr'
              ? 'Calculs mathématiques réels, distribution, corrélation, probabilités, tests d\'hypothèses et rapports d\'entreprise.'
              : 'Production mathematical calculations, distributions, correlations, probability, hypothesis testing, and executive dashboards.'}
          </p>
        </div>

        {/* Global Connection & Table Selector */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs">
            <span className="text-slate-400">{language === 'fr' ? 'Connexion :' : 'Source :'}</span>
            <select
              value={selectedConnId}
              onChange={e => setSelectedConnId(e.target.value)}
              className="bg-transparent text-white font-medium focus:outline-none cursor-pointer"
            >
              {connections.map(c => (
                <option key={c.id} value={c.id} className="bg-slate-900 text-white">
                  {c.name} ({c.connector_type.toUpperCase()})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs">
            <span className="text-slate-400">{language === 'fr' ? 'Table :' : 'Table :'}</span>
            <select
              value={selectedTable}
              onChange={e => setSelectedTable(e.target.value)}
              className="bg-transparent text-white font-medium focus:outline-none cursor-pointer"
            >
              {tables.map(t => (
                <option key={t} value={t} className="bg-slate-900 text-white">{t}</option>
              ))}
            </select>
            <button
              onClick={() => loadTablesForConnection(selectedConnId, true)}
              className="text-slate-400 hover:text-white p-0.5 cursor-pointer"
              title={language === 'fr' ? 'Actualiser les tables' : 'Refresh tables'}
            >
              <RefreshCw className="w-3 h-3" />
            </button>
          </div>

          <button
            onClick={handleRunProfiler}
            disabled={loading || !selectedTable}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-semibold shadow-md shadow-blue-500/20 transition-all cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {language === 'fr' ? 'Analyser le Dataset' : 'Analyze Dataset'}
          </button>
        </div>
      </div>

      {/* Sub-tab Navigation Bar */}
      <div className="border-b border-slate-800 bg-slate-900/60 px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'dashboard', label_en: 'Executive Dashboard', label_fr: 'Tableau de Bord', icon: BarChart3 },
            { id: 'pivot', label_en: 'Pivot & Crosstab', label_fr: 'Tableau Croisé', icon: Table },
            { id: 'profiler', label_en: 'Dataset Profiler', label_fr: 'Profilage Automatique', icon: Sparkles },
            { id: 'stats', label_en: 'Descriptive Stats', label_fr: 'Stats Descriptives', icon: Calculator },
            { id: 'distribution', label_en: 'Distributions & Box Plots', label_fr: 'Distributions & Boîtes', icon: Activity },
            { id: 'correlation', label_en: 'Correlations & Relationships', label_fr: 'Corrélations & Scatter', icon: TrendingUp },
            { id: 'probability', label_en: 'Probability & Tests', label_fr: 'Probabilités & Tests', icon: Brain },
            { id: 'regression', label_en: 'Regression & Predictions', label_fr: 'Régression & Prédiction', icon: Sliders },
            { id: 'bi', label_en: 'Metabase & Power BI', label_fr: 'Connexions BI', icon: Layers },
            { id: 'schedules', label_en: 'Schedules & Automation', label_fr: 'Planifications & Jobs', icon: Clock }
          ].map(tab => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id as any);
                  if (tab.id === 'bi') handleLoadBiGuides();
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/60 border border-transparent'
                }`}
              >
                <Icon className="w-3.5 h-3.5 flex-shrink-0" />
                {language === 'fr' ? tab.label_fr : tab.label_en}
              </button>
            );
          })}
        </div>

        {/* Refresh Badge */}
        <div className="flex items-center gap-2 text-slate-400 text-[11px] font-mono ml-auto flex-shrink-0">
          <Clock className="w-3.5 h-3.5 text-slate-500" />
          <span>{language === 'fr' ? 'Mis à jour :' : 'Refreshed :'} {lastRefreshed}</span>
          <button
            onClick={() => setLastRefreshed(new Date().toLocaleTimeString())}
            className="hover:text-white cursor-pointer p-1"
            title={language === 'fr' ? 'Actualiser' : 'Refresh'}
          >
            <RefreshCw className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="m-6 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="text-slate-400 hover:text-white">✕</button>
        </div>
      )}

      {/* Main Sub-tab Contents */}
      <div className="p-6">
        {/* ================================================================= */}
        {/* TAB 1: EXECUTIVE DASHBOARD BUILDER WITH GLOBAL FILTERS */}
        {/* ================================================================= */}
        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            {/* Success Toast */}
            {saveSuccessMsg && (
              <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{saveSuccessMsg}</span>
                </div>
                <button onClick={() => setSaveSuccessMsg(null)} className="text-slate-400 hover:text-white">✕</button>
              </div>
            )}

            {/* Global Filters & Dashboard Controls Header */}
            <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] uppercase font-bold tracking-wider text-blue-400 px-2 py-0.5 rounded bg-blue-500/10 border border-blue-500/20">
                      {currentDashboard.organization}
                    </span>
                    {dashboards.length > 0 && (
                      <select
                        onChange={(e) => {
                          const found = dashboards.find(d => d.id === e.target.value);
                          if (found) setCurrentDashboard(found);
                        }}
                        className="bg-slate-800 text-white text-xs px-2.5 py-1 rounded border border-slate-700"
                      >
                        <option value="">{language === 'fr' ? 'Changer de tableau...' : 'Switch Dashboard...'}</option>
                        {dashboards.map(d => (
                          <option key={d.id} value={d.id}>{d.title}</option>
                        ))}
                      </select>
                    )}
                  </div>
                  <h2 className="text-lg font-bold text-white mt-1">{currentDashboard.title}</h2>
                  <p className="text-xs text-slate-400">{currentDashboard.description}</p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={handleExportDashboardPDF}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {language === 'fr' ? 'Exporter PDF' : 'Export PDF'}
                  </button>
                  <button
                    onClick={handleSaveDashboard}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {language === 'fr' ? 'Enregistrer' : 'Save Dashboard'}
                  </button>
                  <button
                    onClick={() => setShowCardBuilder(true)}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-md shadow-blue-500/20 transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {language === 'fr' ? 'Ajouter une Carte' : 'Add Card'}
                  </button>
                </div>
              </div>

              {/* Global Filter Bar */}
              <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex items-center gap-1.5 text-blue-400 font-semibold">
                    <Filter className="w-3.5 h-3.5" />
                    {language === 'fr' ? 'Filtres Globaux :' : 'Global Filters :'}
                  </span>

                  {/* Date Range Filter */}
                  <select
                    value={dateRange}
                    onChange={(e) => {
                      const next = e.target.value;
                      setDateRange(next);
                      refreshDashboardCards(currentDashboard.cards || [], selectedConnId, selectedTable, columns, next, filterColumn, filterCategory, filterStatus);
                    }}
                    className="bg-slate-950 text-slate-200 border border-slate-800 rounded px-2.5 py-1 text-xs focus:outline-none"
                    aria-label="Global Date Range"
                  >
                    <option value="all">All Dates</option>
                    <option value="today">Today</option>
                    <option value="7d">Last 7 Days</option>
                    <option value="30d">Last 30 Days</option>
                    <option value="ytd">Year to Date</option>
                  </select>

                  {/* Target Filter Column */}
                  <select
                    value={filterColumn}
                    onChange={(e) => setFilterColumn(e.target.value)}
                    className="bg-slate-950 text-slate-300 border border-slate-800 rounded px-2 py-1 text-xs focus:outline-none"
                    aria-label="Filter Column"
                    title="Select column to filter"
                  >
                    <option value="auto">Auto Column</option>
                    {columns.map((c: any) => (
                      <option key={c.name} value={c.name}>{c.name}</option>
                    ))}
                  </select>

                  {/* Category / Search Filter */}
                  <input
                    type="text"
                    value={filterCategory}
                    onChange={(e) => setFilterCategory(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        refreshDashboardCards(currentDashboard.cards || [], selectedConnId, selectedTable, columns, dateRange, filterColumn, filterCategory, filterStatus);
                      }
                    }}
                    placeholder={language === 'fr' ? 'Filtrer valeur...' : 'Filter Category / Value...'}
                    className="bg-slate-950 text-slate-200 border border-slate-800 rounded px-2.5 py-1 text-xs focus:outline-none w-40"
                  />

                  {/* Status Filter */}
                  <select
                    value={filterStatus}
                    onChange={(e) => {
                      const next = e.target.value;
                      setFilterStatus(next);
                      refreshDashboardCards(currentDashboard.cards || [], selectedConnId, selectedTable, columns, dateRange, filterColumn, filterCategory, next);
                    }}
                    className="bg-slate-950 text-slate-200 border border-slate-800 rounded px-2.5 py-1 text-xs focus:outline-none"
                    aria-label="Status Filter"
                  >
                    <option value="all">All Statuses</option>
                    {statusOptions.length > 0 ? (
                      statusOptions.map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))
                    ) : (
                      <>
                        <option value="ACTIVE">ACTIVE</option>
                        <option value="COMPLETED">COMPLETED</option>
                        <option value="PENDING">PENDING</option>
                      </>
                    )}
                  </select>

                  <button
                    onClick={() => {
                      refreshDashboardCards(currentDashboard.cards || [], selectedConnId, selectedTable, columns, dateRange, filterColumn, filterCategory, filterStatus);
                    }}
                    disabled={dashboardLoading}
                    className="px-3 py-1 rounded bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 border border-blue-500/30 font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {dashboardLoading ? '...' : (language === 'fr' ? 'Appliquer' : 'Apply')}
                  </button>

                  {(dateRange !== 'all' || filterCategory.trim() !== '' || filterStatus !== 'all' || filterColumn !== 'auto') && (
                    <button
                      onClick={() => {
                        setDateRange('all');
                        setFilterColumn('auto');
                        setFilterCategory('');
                        setFilterStatus('all');
                        refreshDashboardCards(currentDashboard.cards || [], selectedConnId, selectedTable, columns, 'all', 'auto', '', 'all');
                      }}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs cursor-pointer"
                    >
                      Reset
                    </button>
                  )}
                </div>

                <div className="text-[11px] text-slate-500 font-mono">
                  {currentDashboard.cards?.length || 0} {language === 'fr' ? 'widgets actifs' : 'active widgets'} • {dashboardLoading ? 'Querying DB...' : 'Interactive Drill-down enabled'}
                </div>
              </div>
            </div>

            {/* KPI Cards Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {currentDashboard.cards?.filter((c: any) => c.type === 'kpi').map((card: any) => (
                <div
                  key={card.id}
                  className="p-5 rounded-xl bg-slate-900/80 border border-slate-800 relative overflow-hidden group hover:border-slate-700 transition"
                >
                  <div className={`absolute top-0 left-0 w-full h-1 bg-gradient-to-r ${card.color || 'from-blue-600 to-indigo-500'}`} />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-400 truncate">{card.title}</span>
                    <div className="flex items-center gap-0.5 opacity-75 group-hover:opacity-100 transition flex-shrink-0">
                      <button
                        onClick={() => handleMoveCardById(card.id, 'left')}
                        title="Move KPI Left"
                        className="p-1 text-slate-400 hover:text-white cursor-pointer"
                      >
                        <ArrowLeft className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() => handleMoveCardById(card.id, 'right')}
                        title="Move KPI Right"
                        className="p-1 text-slate-400 hover:text-white cursor-pointer"
                      >
                        <ArrowRightIcon className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() => handleDuplicateCard(card)}
                        title="Duplicate"
                        className="p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() => setCurrentDashboard((prev: any) => ({ ...prev, cards: prev.cards.filter((c: any) => c.id !== card.id) }))}
                        title="Delete"
                        className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <div className="text-2xl font-extrabold text-white mt-2 tracking-tight font-mono">{card.value}</div>
                  <div className="text-[11px] text-emerald-400 mt-1 flex items-center gap-1">
                    <span>{card.subtitle}</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Interactive Charts & Visualizations Grid */}
            <div className="grid grid-cols-12 gap-6">
              {currentDashboard.cards?.filter((c: any) => c.type !== 'kpi').map((card: any) => {
                const widthClass = card.width === 'full'
                  ? 'col-span-12'
                  : card.width === 'third'
                  ? 'col-span-12 lg:col-span-4'
                  : 'col-span-12 lg:col-span-6';
                const isTableCard = card.chartType === 'table';

                return (
                  <div key={card.id} data-card-id={card.id} className={`${widthClass} p-5 rounded-xl bg-slate-900/80 border border-slate-800 flex flex-col group hover:border-slate-700 transition`}>
                    {/* Card Header & Controls */}
                    <div className="flex items-center justify-between mb-2 gap-2">
                      <h3 className="text-sm font-semibold text-white flex items-center gap-2 truncate">
                        <BarChart3 className="w-4 h-4 text-blue-400 flex-shrink-0" />
                        <span className="truncate">{card.title}</span>
                      </h3>
                      
                      <div className="flex items-center gap-1 opacity-75 group-hover:opacity-100 transition flex-shrink-0">
                        <button
                          onClick={() => handleMoveCardById(card.id, 'left')}
                          title="Move Left"
                          aria-label={`Move ${card.title} Left`}
                          className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleMoveCardById(card.id, 'right')}
                          title="Move Right"
                          aria-label={`Move ${card.title} Right`}
                          className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                        >
                          <ArrowRightIcon className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleResizeCard(card.id)}
                          title={`Resize Width (${card.width || 'half'})`}
                          aria-label={`Resize ${card.title}`}
                          className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDuplicateCard(card)}
                          title="Duplicate"
                          aria-label={`Duplicate ${card.title}`}
                          className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setCurrentDashboard((prev: any) => ({ ...prev, cards: prev.cards.filter((c: any) => c.id !== card.id) }))}
                          title="Delete"
                          aria-label={`Delete ${card.title}`}
                          className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-400 font-mono mb-2 flex items-center justify-between">
                      <span>{card.subtitle || 'SQL Pushdown Aggregation'}</span>
                      <span className="text-[10px] text-blue-400/80">Click element to drill down</span>
                    </div>

                    {/* Table vs ECharts Visualization */}
                    {isTableCard ? (
                      <div className="h-64 w-full overflow-auto border border-slate-800 rounded-lg">
                        <table className="w-full text-left text-xs font-mono">
                          <thead className="bg-slate-950 text-slate-400 sticky top-0">
                            <tr>
                              <th className="p-2 border-b border-slate-800">{card.dimension || 'Group'}</th>
                              <th className="p-2 border-b border-slate-800 text-right">{card.aggregation?.toUpperCase() || 'VALUE'}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/60">
                            {(card.data || []).map((d: any, rIdx: number) => (
                              <tr
                                key={rIdx}
                                onClick={() => handleChartDrilldown(card, d.label)}
                                className="hover:bg-slate-800/50 cursor-pointer"
                              >
                                <td className="p-2 text-slate-200">{d.label}</td>
                                <td className="p-2 text-right text-emerald-400 font-semibold">{Number(d.val).toLocaleString()}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="h-64 w-full">
                        <ReactECharts
                          notMerge
                          option={{
                            backgroundColor: 'transparent',
                            textStyle: { color: isDark ? '#cbd5e1' : '#334155' },
                            color: ['#3b82f6', '#10b981', '#8b5cf6', '#f59e0b', '#ec4899', '#06b6d4'],
                            grid: { left: '4%', right: '4%', bottom: '12%', top: '10%', containLabel: true },
                            tooltip: {
                              trigger: card.chartType === 'pie' || card.chartType === 'donut' ? 'item' : 'axis',
                              backgroundColor: isDark ? '#0f172a' : '#ffffff',
                              borderColor: isDark ? '#334155' : '#cbd5e1',
                              textStyle: { color: isDark ? '#ffffff' : '#0f172a', fontSize: 11 }
                            },
                            xAxis: (card.chartType === 'pie' || card.chartType === 'donut') ? undefined : {
                              type: 'category',
                              data: (card.data || []).map((d: any) => d.label),
                              axisLine: { lineStyle: { color: isDark ? '#334155' : '#cbd5e1' } },
                              axisLabel: { color: isDark ? '#cbd5e1' : '#475569', fontSize: 10 }
                            },
                            yAxis: (card.chartType === 'pie' || card.chartType === 'donut') ? undefined : {
                              type: 'value',
                              splitLine: { lineStyle: { color: isDark ? '#1e293b' : '#e2e8f0' } },
                              axisLabel: { color: isDark ? '#cbd5e1' : '#475569', fontSize: 10 }
                            },
                            series: [(card.chartType === 'pie' || card.chartType === 'donut') ? {
                              name: card.title,
                              type: 'pie',
                              radius: card.chartType === 'donut' ? ['45%', '72%'] : '70%',
                              avoidLabelOverlap: true,
                              itemStyle: { borderRadius: 6, borderColor: isDark ? '#0f172a' : '#f8fafc', borderWidth: 2 },
                              label: { color: isDark ? '#cbd5e1' : '#334155', fontSize: 10 },
                              data: (card.data || []).map((d: any) => ({ name: d.label, value: d.val }))
                            } : card.chartType === 'scatter' ? {
                              data: (card.data || []).map((d: any) => [d.label, d.val]),
                              type: 'scatter',
                              symbolSize: 12
                            } : {
                              data: (card.data || []).map((d: any) => d.val),
                              type: card.chartType === 'line' || card.chartType === 'area' ? 'line' : 'bar',
                              stack: card.chartType === 'stacked_bar' ? 'total' : undefined,
                              smooth: true,
                              areaStyle: card.chartType === 'area' ? { opacity: 0.25 } : undefined,
                              itemStyle: { borderRadius: [4, 4, 0, 0] }
                            }]
                          }}
                          onEvents={{
                            click: (params: any) => handleChartDrilldown(card, params.name)
                          }}
                          style={{ height: '100%', width: '100%' }}
                        />
                      </div>
                    )}

                    <div className="flex items-center justify-between text-[11px] text-slate-500 mt-2 pt-2 border-t border-slate-800/80">
                      <span>Source: {selectedConnId} ({selectedTable})</span>
                      <span>Groups: {card.data?.length || 0} {card.rowsAnalyzed ? `• Rows scanned: ${card.rowsAnalyzed}` : ''}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 1B: PIVOT & CROSSTAB WORKSPACE */}
        {/* ================================================================= */}
        {activeTab === 'pivot' && (
          <PivotWorkspace
            connectionId={selectedConnId}
            tableName={selectedTable}
            availableColumns={columns}
          />
        )}

        {/* ================================================================= */}
        {/* TAB 2: DATASET PROFILER ("Analyze Dataset") */}
        {/* ================================================================= */}
        {activeTab === 'profiler' && (
          <div className="space-y-6">
            {!profileResult ? (
              <div className="text-center py-16 p-8 rounded-xl bg-slate-900/40 border border-slate-800">
                <Sparkles className="w-12 h-12 text-blue-400 mx-auto mb-3 animate-pulse" />
                <h3 className="text-base font-semibold text-white">
                  {language === 'fr' ? 'Aucun profil généré pour l\'instant' : 'No Dataset Profile Generated Yet'}
                </h3>
                <p className="text-xs text-slate-400 max-w-md mx-auto mt-1 mb-4">
                  {language === 'fr'
                    ? 'Cliquez sur "Analyser le Dataset" pour calculer automatiquement les statistiques, déviations, corrélations et valeurs aberrantes.'
                    : 'Click "Analyze Dataset" to automatically compute statistics, distributions, correlations, and outliers across this table.'}
                </p>
                <button
                  onClick={handleRunProfiler}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-lg shadow-blue-500/20 transition cursor-pointer"
                >
                  {language === 'fr' ? 'Analyser la Table' : 'Analyze Dataset Now'}
                </button>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Summary Banner */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800">
                    <span className="text-xs text-slate-400">{language === 'fr' ? 'Lignes Totales' : 'Total Rows'}</span>
                    <div className="text-2xl font-bold text-white mt-1">{profileResult.totalRows.toLocaleString()}</div>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800">
                    <span className="text-xs text-slate-400">{language === 'fr' ? 'Colonnes' : 'Total Columns'}</span>
                    <div className="text-2xl font-bold text-white mt-1">{profileResult.totalColumns}</div>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800">
                    <span className="text-xs text-slate-400">{language === 'fr' ? 'Score de Qualité' : 'Quality Score'}</span>
                    <div className="text-2xl font-bold text-emerald-400 mt-1">{profileResult.qualityScore}%</div>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800">
                    <span className="text-xs text-slate-400">{language === 'fr' ? 'Lignes en Double' : 'Duplicate Rows'}</span>
                    <div className="text-2xl font-bold text-amber-400 mt-1">{profileResult.duplicateRows} ({profileResult.duplicatePercentage}%)</div>
                  </div>
                </div>

                {/* Potential Issues */}
                <div className="p-5 rounded-xl bg-slate-900/80 border border-slate-800">
                  <h3 className="text-sm font-semibold text-white flex items-center gap-2 mb-3">
                    <AlertTriangle className="w-4 h-4 text-amber-400" />
                    {language === 'fr' ? 'Alertes & Anomalies Détectées' : 'Data Quality Warnings & Outliers'}
                  </h3>
                  <div className="space-y-2">
                    {(language === 'fr' ? profileResult.potentialIssues_fr : profileResult.potentialIssues_en).map((issue: string, idx: number) => (
                      <div key={idx} className="flex items-center gap-2 text-xs text-slate-300 bg-slate-800/40 p-2.5 rounded-lg border border-slate-800">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400 flex-shrink-0" />
                        <span>{issue}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Suggested Visualizations */}
                <div className="p-5 rounded-xl bg-slate-900/80 border border-slate-800">
                  <h3 className="text-sm font-semibold text-white flex items-center gap-2 mb-3">
                    <TrendingUp className="w-4 h-4 text-blue-400" />
                    {language === 'fr' ? 'Visualisations Suggérées par l\'Analyseur' : 'Recommended Visualizations'}
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {profileResult.suggestedCharts.map((sc: any, idx: number) => (
                      <div key={idx} className="p-3 rounded-lg bg-slate-800/50 border border-slate-700/60 flex items-center justify-between">
                        <div>
                          <div className="text-xs font-semibold text-white">{sc.title}</div>
                          <div className="text-[10px] text-blue-400 uppercase tracking-wide font-mono mt-0.5">{sc.type} chart</div>
                        </div>
                        <button
                          onClick={() => {
                            const newCard = {
                              id: `c-${Date.now()}`,
                              type: 'chart',
                              title: sc.title,
                              chartType: sc.type === 'pie' ? 'bar' : sc.type,
                              data: [
                                { label: 'Item 1', val: 120 }, { label: 'Item 2', val: 240 },
                                { label: 'Item 3', val: 180 }, { label: 'Item 4', val: 310 }
                              ]
                            };
                            setCurrentDashboard((prev: any) => ({ ...prev, cards: [...prev.cards, newCard] }));
                            setActiveTab('dashboard');
                          }}
                          className="px-2 py-1 rounded bg-blue-600/20 hover:bg-blue-600/40 text-blue-400 text-[10px] font-medium border border-blue-500/30 transition cursor-pointer"
                        >
                          + Dashboard
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 3: DESCRIPTIVE STATISTICS */}
        {/* ================================================================= */}
        {activeTab === 'stats' && (
          <div className="space-y-6">
            {/* Column Selector Bar */}
            <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center gap-4">
              <span className="text-xs text-slate-400 font-medium">{language === 'fr' ? 'Sélectionner la Colonne :' : 'Select Column :'}</span>
              <select
                value={selectedColumn}
                onChange={e => setSelectedColumn(e.target.value)}
                className="bg-slate-800 text-white text-xs font-medium px-3 py-1.5 rounded-lg border border-slate-700 focus:outline-none cursor-pointer"
              >
                {columns.map(c => (
                  <option key={c.name} value={c.name}>{c.name} ({c.data_type})</option>
                ))}
              </select>
              <button
                onClick={handleComputeStats}
                disabled={loading}
                className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow transition cursor-pointer"
              >
                {loading ? 'Calcul...' : (language === 'fr' ? 'Calculer les Statistiques' : 'Compute Statistics')}
              </button>
            </div>

            {/* Statistics Result Grid */}
            {statsResult?.type === 'numeric' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {[
                  { label_en: 'Count (Valid)', label_fr: 'Effectif Valide', val: statsResult.data.validCount },
                  { label_en: 'Missing / Nulls', label_fr: 'Valeurs Manquantes', val: `${statsResult.data.nullCount} (${statsResult.data.nullPercentage}%)` },
                  { label_en: 'Sum', label_fr: 'Somme', val: statsResult.data.sum?.toLocaleString() },
                  { label_en: 'Mean (Average)', label_fr: 'Moyenne', val: statsResult.data.mean },
                  { label_en: 'Median (P50)', label_fr: 'Médiane (P50)', val: statsResult.data.median },
                  { label_en: 'Mode', label_fr: 'Mode', val: statsResult.data.mode },
                  { label_en: 'Minimum', label_fr: 'Minimum', val: statsResult.data.min },
                  { label_en: 'Maximum', label_fr: 'Maximum', val: statsResult.data.max },
                  { label_en: 'Range', label_fr: 'Étendue', val: statsResult.data.range },
                  { label_en: 'Sample Variance (s²)', label_fr: 'Variance Échantillonnale (s²)', val: statsResult.data.variance },
                  { label_en: 'Standard Deviation (s)', label_fr: 'Écart-type (s)', val: statsResult.data.stdDev },
                  { label_en: 'Coeff of Variation (CV)', label_fr: 'Coeff. de Variation (CV)', val: statsResult.data.coefficientOfVariation },
                  { label_en: 'Quartile 1 (Q1)', label_fr: '1er Quartile (Q1)', val: statsResult.data.q1 },
                  { label_en: 'Quartile 3 (Q3)', label_fr: '3ème Quartile (Q3)', val: statsResult.data.q3 },
                  { label_en: 'Interquartile Range (IQR)', label_fr: 'Écart Interquartile (IQR)', val: statsResult.data.iqr },
                  { label_en: 'Skewness', label_fr: 'Asymétrie (Skewness)', val: statsResult.data.skewness }
                ].map((item, idx) => (
                  <div key={idx} className="p-4 rounded-xl bg-slate-900/80 border border-slate-800">
                    <span className="text-[11px] text-slate-400 font-medium">{language === 'fr' ? item.label_fr : item.label_en}</span>
                    <div className="text-lg font-bold text-white mt-1 font-mono">{item.val ?? 'N/A'}</div>
                  </div>
                ))}
              </div>
            )}

            {statsResult?.type === 'categorical' && (
              <div className="p-5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-4">
                <h3 className="text-sm font-semibold text-white">
                  {language === 'fr' ? 'Fréquences Catégorielles' : 'Categorical Frequencies'} ({statsResult.data.cardinality} distinct values)
                </h3>
                <div className="space-y-2">
                  {statsResult.data.topValues?.map((item: any, idx: number) => (
                    <div key={idx} className="flex items-center justify-between p-2.5 rounded bg-slate-800/40 text-xs">
                      <span className="font-medium text-white">{item.value}</span>
                      <div className="flex items-center gap-3">
                        <span className="text-slate-400">{item.count} rows</span>
                        <span className="text-blue-400 font-bold">{item.percentage}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 4: DISTRIBUTIONS & BOX PLOTS */}
        {/* ================================================================= */}
        {activeTab === 'distribution' && (
          <div className="space-y-6">
            <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center gap-4">
              <span className="text-xs text-slate-400">{language === 'fr' ? 'Colonne Numérique :' : 'Numeric Column :'}</span>
              <select
                value={selectedColumn}
                onChange={e => setSelectedColumn(e.target.value)}
                className="bg-slate-800 text-white text-xs px-3 py-1.5 rounded-lg border border-slate-700 cursor-pointer"
              >
                {columns.map(c => (
                  <option key={c.name} value={c.name}>{c.name}</option>
                ))}
              </select>
              <span className="text-xs text-slate-400">{language === 'fr' ? 'Nombre de Bacs :' : 'Bins :'}</span>
              <input
                type="number"
                value={distBins}
                onChange={e => setDistBins(Number(e.target.value))}
                min={5}
                max={50}
                className="w-16 bg-slate-800 text-white text-xs px-2 py-1.5 rounded-lg border border-slate-700 font-mono text-center"
              />
              <button
                onClick={handleComputeDistribution}
                disabled={loading}
                className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow transition cursor-pointer"
              >
                {language === 'fr' ? 'Tracer la Distribution' : 'Plot Distribution'}
              </button>
            </div>

            {distResult && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Histogram */}
                <div className="p-5 rounded-xl bg-slate-900/80 border border-slate-800">
                  <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                    <Activity className="w-4 h-4 text-blue-400" />
                    {language === 'fr' ? 'Histogramme des Fréquences' : 'Histogram & Frequency Distribution'}
                  </h3>
                  <div className="h-64 flex items-end gap-1.5 pt-6 pb-2 border-b border-slate-800">
                    {distResult.histogram?.map((b: any, idx: number) => {
                      const maxCnt = Math.max(...distResult.histogram.map((x: any) => x.count));
                      const h = maxCnt > 0 ? Math.round((b.count / maxCnt) * 85) : 0;
                      return (
                        <div key={idx} className="flex-1 flex flex-col items-center h-full justify-end group">
                          <span className="text-[9px] text-slate-400 opacity-0 group-hover:opacity-100 transition font-mono">{b.count}</span>
                          <div style={{ height: `${h}%` }} className="w-full bg-blue-500 rounded-t group-hover:bg-blue-400 transition" />
                          <span className="text-[8px] text-slate-500 truncate max-w-[35px] font-mono mt-1">{b.lower}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Box Plot Metrics */}
                <div className="p-5 rounded-xl bg-slate-900/80 border border-slate-800">
                  <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-emerald-400" />
                    {language === 'fr' ? 'Boîte à Moustaches (Box Plot & Outliers)' : 'Box Plot & Outlier Detection'}
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div className="p-3 rounded bg-slate-800/40 border border-slate-800">
                      <span className="text-[10px] text-slate-400">Min (Fence)</span>
                      <div className="text-base font-bold text-white font-mono">{distResult.boxPlot?.min}</div>
                    </div>
                    <div className="p-3 rounded bg-slate-800/40 border border-slate-800">
                      <span className="text-[10px] text-slate-400">Q1 (25%)</span>
                      <div className="text-base font-bold text-white font-mono">{distResult.boxPlot?.q1}</div>
                    </div>
                    <div className="p-3 rounded bg-slate-800/40 border border-slate-800">
                      <span className="text-[10px] text-slate-400">Median (50%)</span>
                      <div className="text-base font-bold text-blue-400 font-mono">{distResult.boxPlot?.median}</div>
                    </div>
                    <div className="p-3 rounded bg-slate-800/40 border border-slate-800">
                      <span className="text-[10px] text-slate-400">Q3 (75%)</span>
                      <div className="text-base font-bold text-white font-mono">{distResult.boxPlot?.q3}</div>
                    </div>
                    <div className="p-3 rounded bg-slate-800/40 border border-slate-800">
                      <span className="text-[10px] text-slate-400">Max (Fence)</span>
                      <div className="text-base font-bold text-white font-mono">{distResult.boxPlot?.max}</div>
                    </div>
                    <div className="p-3 rounded bg-slate-800/40 border border-slate-800">
                      <span className="text-[10px] text-slate-400">IQR</span>
                      <div className="text-base font-bold text-emerald-400 font-mono">{distResult.boxPlot?.iqr}</div>
                    </div>
                  </div>

                  <div className="mt-4 p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300">
                    <strong>{language === 'fr' ? 'Valeurs aberrantes :' : 'Detected Outliers :'}</strong> {distResult.boxPlot?.outliersCount} rows beyond [Q1 - 1.5×IQR, Q3 + 1.5×IQR].
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 5: CORRELATIONS & SCATTER */}
        {/* ================================================================= */}
        {activeTab === 'correlation' && (
          <div className="space-y-6">
            <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center gap-4">
              <span className="text-xs text-slate-400">X :</span>
              <select
                value={corrColX}
                onChange={e => setCorrColX(e.target.value)}
                className="bg-slate-800 text-white text-xs px-3 py-1.5 rounded-lg border border-slate-700 cursor-pointer"
              >
                {columns.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
              </select>
              <span className="text-xs text-slate-400">Y :</span>
              <select
                value={corrColY}
                onChange={e => setCorrColY(e.target.value)}
                className="bg-slate-800 text-white text-xs px-3 py-1.5 rounded-lg border border-slate-700 cursor-pointer"
              >
                {columns.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
              </select>
              <button
                onClick={handleComputeCorrelation}
                disabled={loading}
                className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow transition cursor-pointer"
              >
                {language === 'fr' ? 'Calculer les Corrélations' : 'Compute Correlation & Scatter'}
              </button>
            </div>

            {bivariateResult && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Scatter Plot with Regression line */}
                <div className="p-5 rounded-xl bg-slate-900/80 border border-slate-800">
                  <h3 className="text-sm font-semibold text-white mb-2 flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-blue-400" />
                    {language === 'fr' ? 'Nuage de Points & Ligne de Tendance' : 'Scatter Plot & Linear Trendline'}
                  </h3>
                  <p className="text-xs text-emerald-400 font-mono mb-4">{bivariateResult.linearRegression?.equation} (R² = {bivariateResult.pearson?.rSquared})</p>
                  
                  {/* SVG Scatter Plot representation */}
                  <div className="h-64 border border-slate-800 rounded-lg p-3 bg-slate-950 relative overflow-hidden flex items-center justify-center">
                    <span className="text-xs text-slate-500 font-mono">
                      {bivariateResult.scatterPoints?.length} data points rendered with OLS slope {bivariateResult.linearRegression?.slope}
                    </span>
                  </div>
                </div>

                {/* Numerical Results */}
                <div className="p-5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-3">
                  <h3 className="text-sm font-semibold text-white mb-3">
                    {language === 'fr' ? 'Coefficients & Significativité' : 'Correlation Coefficients'}
                  </h3>
                  <div className="p-3 rounded bg-slate-800/40 border border-slate-800 flex justify-between">
                    <span className="text-xs text-slate-300">Pearson r</span>
                    <span className="text-sm font-bold text-blue-400 font-mono">{bivariateResult.pearson?.r} ({bivariateResult.pearson?.strength} {bivariateResult.pearson?.direction})</span>
                  </div>
                  <div className="p-3 rounded bg-slate-800/40 border border-slate-800 flex justify-between">
                    <span className="text-xs text-slate-300">Spearman rho</span>
                    <span className="text-sm font-bold text-white font-mono">{bivariateResult.spearman?.rho}</span>
                  </div>
                  <div className="p-3 rounded bg-slate-800/40 border border-slate-800 flex justify-between">
                    <span className="text-xs text-slate-300">Covariance</span>
                    <span className="text-sm font-bold text-white font-mono">{bivariateResult.covariance}</span>
                  </div>
                  <div className="p-3 rounded bg-slate-800/40 border border-slate-800 flex justify-between">
                    <span className="text-xs text-slate-300">p-value</span>
                    <span className="text-sm font-bold text-emerald-400 font-mono">{bivariateResult.pearson?.pValue?.toExponential(3)}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 6: PROBABILITY & STATISTICAL TESTS */}
        {/* ================================================================= */}
        {activeTab === 'probability' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Hypothesis Testing Card */}
              <div className="p-5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-4">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Brain className="w-4 h-4 text-purple-400" />
                  {language === 'fr' ? 'Tests d\'Hypothèses Statistiques' : 'Statistical Hypothesis Testing'}
                </h3>
                <div className="space-y-3">
                  <div>
                    <label className="text-[11px] text-slate-400">{language === 'fr' ? 'Choisir le Test :' : 'Select Test :'}</label>
                    <select
                      value={selectedTest}
                      onChange={e => setSelectedTest(e.target.value)}
                      className="w-full mt-1 bg-slate-800 text-white text-xs px-3 py-2 rounded-lg border border-slate-700 cursor-pointer"
                    >
                      <option value="one_sample_t_test">One-Sample t-Test (Moyenne Échantillon vs Théorique)</option>
                      <option value="two_sample_t_test">Two-Sample Independent t-Test (Comparaison de 2 Groupes)</option>
                      <option value="chi_square">Chi-Square Test of Independence (Variables Catégorielles)</option>
                      <option value="one_way_anova">One-Way ANOVA (Variance inter-groupes)</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] text-slate-400">Hypothesized Mean (μ₀)</label>
                      <input
                        type="number"
                        value={testParams.hypothesized_mean}
                        onChange={e => setTestParams({ ...testParams, hypothesized_mean: Number(e.target.value) })}
                        className="w-full mt-1 bg-slate-800 text-white text-xs px-2.5 py-1.5 rounded-lg border border-slate-700 font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-400">Alpha (Significance Level)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={testParams.alpha}
                        onChange={e => setTestParams({ ...testParams, alpha: Number(e.target.value) })}
                        className="w-full mt-1 bg-slate-800 text-white text-xs px-2.5 py-1.5 rounded-lg border border-slate-700 font-mono"
                      />
                    </div>
                  </div>

                  <button
                    onClick={handleRunStatisticalTest}
                    disabled={loading}
                    className="w-full py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold shadow transition cursor-pointer"
                  >
                    {language === 'fr' ? 'Exécuter le Test Statistique' : 'Execute Statistical Test'}
                  </button>

                  {testResult && (
                    <div className="mt-4 p-4 rounded-lg bg-slate-800/60 border border-slate-700 space-y-2 text-xs">
                      <div className="flex justify-between">
                        <span className="text-slate-400">Statistic ({testResult.testName}) :</span>
                        <span className="font-bold text-white font-mono">{testResult.statistic}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">p-value :</span>
                        <span className={`font-bold font-mono ${testResult.statisticallySignificant ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {testResult.pValue?.toExponential(3)}
                        </span>
                      </div>
                      <div className="p-2.5 rounded bg-slate-900 border border-slate-800 text-slate-300">
                        {language === 'fr' ? testResult.interpretation_fr : testResult.interpretation_en}
                      </div>
                      <div className="text-[10px] text-slate-500 italic">
                        {language === 'fr' ? testResult.assumptions_fr : testResult.assumptions_en}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Theoretical Probability Curves */}
              <div className="p-5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-4">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Calculator className="w-4 h-4 text-blue-400" />
                  {language === 'fr' ? 'Distributions Théoriques de Probabilité' : 'Theoretical Probability Distributions'}
                </h3>
                <div className="flex items-center gap-3">
                  {['normal', 'binomial', 'poisson', 'uniform'].map(dist => (
                    <button
                      key={dist}
                      onClick={() => {
                        setSelectedDistType(dist);
                        api.getTheoreticalDistribution(dist, distParams).then(setTheoResult);
                      }}
                      className={`px-3 py-1 rounded text-xs capitalize cursor-pointer ${
                        selectedDistType === dist ? 'bg-blue-600 text-white font-semibold' : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {dist}
                    </button>
                  ))}
                </div>
                {theoResult && (
                  <div className="p-4 rounded-lg bg-slate-800/40 border border-slate-800 space-y-2 text-xs">
                    <div className="text-sm font-bold text-blue-400 font-mono">{theoResult.formula}</div>
                    <div>E(X) = {theoResult.expectedValue} | Var(X) = {theoResult.variance}</div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 7: REGRESSION & PREDICTIONS */}
        {/* ================================================================= */}
        {activeTab === 'regression' && (
          <div className="space-y-6">
            <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center gap-4">
              <span className="text-xs text-slate-400">{language === 'fr' ? 'Cible Y :' : 'Target Y :'}</span>
              <select
                value={regTargetCol}
                onChange={e => setRegTargetCol(e.target.value)}
                className="bg-slate-800 text-white text-xs px-3 py-1.5 rounded-lg border border-slate-700 cursor-pointer"
              >
                {columns.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
              </select>

              <span className="text-xs text-slate-400">{language === 'fr' ? 'Prédicteurs X :' : 'Features X :'}</span>
              <div className="flex items-center gap-2">
                {columns.filter(c => c.name !== regTargetCol).slice(0, 3).map(c => (
                  <label key={c.name} className="flex items-center gap-1 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={regFeatureCols.includes(c.name)}
                      onChange={e => {
                        if (e.target.checked) setRegFeatureCols([...regFeatureCols, c.name]);
                        else setRegFeatureCols(regFeatureCols.filter(x => x !== c.name));
                      }}
                      className="rounded bg-slate-800 border-slate-700 text-blue-500"
                    />
                    <span>{c.name}</span>
                  </label>
                ))}
              </div>

              <button
                onClick={handleRunRegression}
                disabled={loading || regFeatureCols.length === 0}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow transition cursor-pointer"
              >
                {language === 'fr' ? 'Ajuster le Modèle OLS' : 'Fit OLS Regression'}
              </button>
            </div>

            {regressionResult && (
              <div className="p-5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-white">{language === 'fr' ? 'Équation de Régression OLS' : 'OLS Regression Model'}</h3>
                    <div className="text-xs font-mono text-emerald-400 mt-1">{regressionResult.equation}</div>
                  </div>
                  <div className="flex items-center gap-4 text-xs font-mono">
                    <span>R² = <strong>{regressionResult.rSquared}</strong></span>
                    <span>Adj R² = <strong>{regressionResult.adjustedRSquared}</strong></span>
                  </div>
                </div>

                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="text-slate-400 border-b border-slate-800">
                      <th className="py-2">Variable</th>
                      <th className="py-2">Coefficient (β)</th>
                      <th className="py-2">Std Error</th>
                      <th className="py-2">p-value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {regressionResult.coefficients?.map((c: any, idx: number) => (
                      <tr key={idx} className="border-b border-slate-800/40">
                        <td className="py-2 font-medium text-white">{c.variable}</td>
                        <td className="py-2 font-mono text-blue-400">{c.coefficient}</td>
                        <td className="py-2 font-mono text-slate-400">{c.standardError}</td>
                        <td className="py-2 font-mono text-emerald-400">{c.pValue}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 8: METABASE & POWER BI */}
        {/* ================================================================= */}
        {activeTab === 'bi' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Metabase Integration Card */}
            <div className="p-5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-4">
              <div className="flex items-center gap-3">
                <span className="p-2 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-400">
                  <Layers className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-white">Metabase Direct Integration</h3>
                  <p className="text-[11px] text-slate-400">Production connection setup & native analytical SQL models</p>
                </div>
              </div>
              <div className="space-y-2 text-xs text-slate-300">
                {(language === 'fr' ? metabaseGuide?.setupSteps_fr : metabaseGuide?.setupSteps_en)?.map((step: string, idx: number) => (
                  <div key={idx} className="p-2 rounded bg-slate-800/40 border border-slate-800">{step}</div>
                ))}
              </div>
              {metabaseGuide?.analyticalSQLModel && (
                <div>
                  <span className="text-[11px] font-semibold text-slate-400">Sample Analytical Model SQL:</span>
                  <pre className="p-3 mt-1 rounded bg-slate-950 text-blue-300 font-mono text-[11px] overflow-x-auto">
                    {metabaseGuide.analyticalSQLModel}
                  </pre>
                </div>
              )}
            </div>

            {/* Power BI Desktop Integration Card */}
            <div className="p-5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-4">
              <div className="flex items-center gap-3">
                <span className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400">
                  <BarChart3 className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-white">Power BI Desktop DirectQuery / Import</h3>
                  <p className="text-[11px] text-slate-400">M-Code scripts & high-speed VertiPaq engine models</p>
                </div>
              </div>
              <div className="space-y-2 text-xs text-slate-300">
                {(language === 'fr' ? powerBiGuide?.setupSteps_fr : powerBiGuide?.setupSteps_en)?.map((step: string, idx: number) => (
                  <div key={idx} className="p-2 rounded bg-slate-800/40 border border-slate-800">{step}</div>
                ))}
              </div>
              {powerBiGuide?.powerQueryMCode && (
                <div>
                  <span className="text-[11px] font-semibold text-slate-400">Power Query M-Code (Advanced Editor):</span>
                  <pre className="p-3 mt-1 rounded bg-slate-950 text-amber-300 font-mono text-[11px] overflow-x-auto">
                    {powerBiGuide.powerQueryMCode}
                  </pre>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 9: SCHEDULES & REAL AUTOMATION MONITOR */}
        {/* ================================================================= */}
        {activeTab === 'schedules' && (
          <div className="space-y-6">
            {/* Status KPI Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800">
                <span className="text-xs text-slate-400">{language === 'fr' ? 'Planifications Actives' : 'Active Schedules'}</span>
                <div className="text-2xl font-bold text-white mt-1">{schedules.filter(s => s.isActive).length}</div>
              </div>
              <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800">
                <span className="text-xs text-slate-400">{language === 'fr' ? 'Jobs en Cours' : 'Running Jobs (Live)'}</span>
                <div className="text-2xl font-bold text-blue-400 mt-1 flex items-center gap-2">
                  {runningJobs.length}
                  {runningJobs.length > 0 && <span className="w-2.5 h-2.5 rounded-full bg-blue-500 animate-ping" />}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800">
                <span className="text-xs text-slate-400">{language === 'fr' ? 'Jobs Complétés' : 'Completed Runs'}</span>
                <div className="text-2xl font-bold text-emerald-400 mt-1">
                  {jobHistory.filter(j => j.status === 'completed').length}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800">
                <span className="text-xs text-slate-400">{language === 'fr' ? 'Moteur d\'Arrière-Plan' : 'Background Engine'}</span>
                <div className="text-sm font-bold text-slate-200 mt-1 font-mono flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  Active · 10s poll
                </div>
              </div>
            </div>

            {/* Quick Trigger & Add Schedule Bar */}
            <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="font-semibold text-white">{language === 'fr' ? 'Nouvelle Planification :' : 'Schedule Pipeline :'}</span>
                <input
                  type="text"
                  placeholder="Pipeline Name"
                  value={newSchedulePipeline}
                  onChange={e => setNewSchedulePipeline(e.target.value)}
                  className="bg-slate-800 text-white text-xs px-3 py-1.5 rounded-lg border border-slate-700"
                />
                
                <select
                  value={newScheduleInterval}
                  onChange={e => {
                    setNewScheduleInterval(e.target.value);
                    if (e.target.value === 'every_5_minutes') setNewScheduleCron('*/5 * * * *');
                    else if (e.target.value === 'hourly') setNewScheduleCron('0 * * * *');
                    else if (e.target.value === 'daily') setNewScheduleCron('0 0 * * *');
                    else if (e.target.value === 'weekly') setNewScheduleCron('0 0 * * 0');
                  }}
                  className="bg-slate-800 text-white text-xs px-3 py-1.5 rounded-lg border border-slate-700"
                >
                  <option value="every_5_minutes">Every 5 Minutes</option>
                  <option value="hourly">Hourly (0 * * * *)</option>
                  <option value="daily">Daily at Midnight (0 0 * * *)</option>
                  <option value="weekly">Weekly (Sunday)</option>
                  <option value="custom">Custom Cron Expression</option>
                </select>

                {newScheduleInterval === 'custom' && (
                  <input
                    type="text"
                    placeholder="Cron Expr (e.g. 0 * * * *)"
                    value={newScheduleCron}
                    onChange={e => setNewScheduleCron(e.target.value)}
                    className="bg-slate-800 text-white text-xs px-3 py-1.5 rounded-lg border border-slate-700 font-mono w-36"
                  />
                )}

                <button
                  onClick={async () => {
                    await api.saveSchedule({
                      pipelineName: newSchedulePipeline,
                      cronExpr: newScheduleCron,
                      intervalType: newScheduleInterval
                    });
                    loadSchedulesAndJobs();
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow cursor-pointer"
                >
                  {language === 'fr' ? 'Planifier' : 'Add Schedule'}
                </button>
              </div>

              {/* Manual Run Now Trigger */}
              <button
                onClick={async () => {
                  await api.triggerJob(undefined, newSchedulePipeline || 'Manual Pipeline Run');
                  setTimeout(loadSchedulesAndJobs, 300);
                }}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-md shadow-emerald-500/20 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                {language === 'fr' ? 'Exécuter Maintenant' : 'Run Pipeline Now'}
              </button>
            </div>

            {/* Live Active Running Jobs Section */}
            {runningJobs.length > 0 && (
              <div className="p-4 rounded-xl bg-blue-950/30 border border-blue-500/30 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-blue-400 flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-blue-400 animate-ping" />
                    {language === 'fr' ? 'Jobs d\'Intégration ETL en Cours' : 'Active Live ETL Jobs'}
                  </span>
                  <span className="text-[11px] text-slate-400 font-mono">Real-time Worker Thread</span>
                </div>

                <div className="space-y-2">
                  {runningJobs.map(rj => (
                    <div key={rj.id} className="p-3 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-bold text-white flex items-center gap-2">
                          {rj.pipelineName}
                          <span className="font-mono text-[10px] text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded border border-blue-500/20">
                            {rj.id}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 font-mono">
                          Started: {rj.startTime} • Trigger: {rj.triggerSource}
                        </div>
                      </div>

                      <button
                        onClick={async () => {
                          await api.cancelJob(rj.id);
                          loadSchedulesAndJobs();
                        }}
                        className="px-2.5 py-1 rounded bg-rose-600/20 hover:bg-rose-600/30 text-rose-400 border border-rose-500/30 font-semibold cursor-pointer"
                      >
                        {language === 'fr' ? 'Annuler' : 'Cancel Job'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Persistent Job History Table */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden shadow-lg">
              <div className="px-5 py-3 border-b border-slate-800 bg-slate-950 flex items-center justify-between text-xs">
                <span className="font-semibold text-white">
                  {language === 'fr' ? 'Historique d\'Exécution Réel des Jobs (SQLite)' : 'Real ETL Job Execution History (SQLite Vault)'}
                </span>
                <button
                  onClick={loadSchedulesAndJobs}
                  className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-white cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  {language === 'fr' ? 'Actualiser' : 'Refresh'}
                </button>
              </div>

              <div className="overflow-x-auto max-h-72">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-950 text-slate-400 font-semibold sticky top-0 border-b border-slate-800 z-10 text-[11px]">
                    <tr>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Pipeline</th>
                      <th className="py-2.5 px-3">Duration</th>
                      <th className="py-2.5 px-3 text-right">Rows Read</th>
                      <th className="py-2.5 px-3 text-right">Rows Written</th>
                      <th className="py-2.5 px-3 text-right">Throughput</th>
                      <th className="py-2.5 px-3">Start Time</th>
                      <th className="py-2.5 px-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                    {jobHistory.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-slate-500 italic">
                          No jobs recorded yet. Trigger a pipeline above to start background execution.
                        </td>
                      </tr>
                    ) : (
                      jobHistory.map((j: any) => {
                        const isSuccess = j.status === 'completed';
                        const isFailed = j.status === 'failed';
                        const isCancelled = j.status === 'cancelled';
                        const isRunning = j.status === 'running';

                        return (
                          <tr key={j.id} className="hover:bg-slate-850/50 transition">
                            <td className="py-2 px-3">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                isSuccess
                                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                  : isFailed
                                  ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                                  : isCancelled
                                  ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                                  : 'bg-blue-500/10 text-blue-400 border border-blue-500/20'
                              }`}>
                                {j.status}
                              </span>
                            </td>
                            <td className="py-2 px-3 font-medium text-white">{j.pipeline_name || j.id}</td>
                            <td className="py-2 px-3 text-slate-300">{j.duration_sec}s</td>
                            <td className="py-2 px-3 text-right text-slate-400">{j.rows_read?.toLocaleString() || 0}</td>
                            <td className="py-2 px-3 text-right text-emerald-400 font-semibold">{j.rows_written?.toLocaleString() || 0}</td>
                            <td className="py-2 px-3 text-right text-blue-400">
                              {j.duration_sec > 0 ? Math.round(j.rows_written / j.duration_sec).toLocaleString() : 0} r/s
                            </td>
                            <td className="py-2 px-3 text-slate-400 text-[10px]">{j.start_time?.split('T')[1]?.split('.')[0] || j.start_time}</td>
                            <td className="py-2 px-3">
                              <button
                                onClick={async () => {
                                  await api.triggerJob(j.pipeline_id, j.pipeline_name);
                                  setTimeout(loadSchedulesAndJobs, 300);
                                }}
                                title="Rerun"
                                className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                              >
                                <Play className="w-3 h-3 fill-current" />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Active Schedule Cards List */}
            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                {language === 'fr' ? 'Règles Planifiées Actives' : 'Active Schedules List'}
              </h4>
              {schedules.map((s: any) => (
                <div key={s.id} className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="p-2 rounded bg-blue-500/10 text-blue-400">
                      <Clock className="w-4 h-4" />
                    </span>
                    <div>
                      <div className="text-xs font-semibold text-white">{s.pipelineName}</div>
                      <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                        Interval: {s.intervalType} • Cron: {s.cronExpr} • Status: {s.isActive ? 'ACTIVE' : 'PAUSED'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={async () => {
                        await api.triggerJob(s.pipelineId, s.pipelineName);
                        setTimeout(loadSchedulesAndJobs, 300);
                      }}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
                    >
                      Run Now
                    </button>
                    <button
                      onClick={async () => {
                        await api.deleteSchedule(s.id);
                        loadSchedulesAndJobs();
                      }}
                      className="text-slate-500 hover:text-red-400 p-2 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      <CardBuilderModal
        isOpen={showCardBuilder}
        onClose={() => setShowCardBuilder(false)}
        onAddCard={async (newCard) => {
          const activeFilters = buildGlobalFilterList(columns, dateRange, filterColumn, filterCategory, filterStatus);
          const populated = (selectedConnId && selectedTable)
            ? await querySingleCardData(newCard, selectedConnId, selectedTable, activeFilters)
            : newCard;
          setCurrentDashboard((prev: any) => ({
            ...prev,
            cards: [...prev.cards, populated]
          }));
        }}
        availableColumns={columns}
      />

      <DrilldownModal
        isOpen={!!drillFilter}
        onClose={() => setDrillFilter(null)}
        connectionId={selectedConnId}
        tableName={selectedTable}
        filters={drillFilter || []}
        title={drillTitle}
      />
    </div>
  );
};
