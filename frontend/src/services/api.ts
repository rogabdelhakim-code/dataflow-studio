import {
  Connection, DiagnosticResult, SchemaTree, TableMetadata,
  TableProfile, TableDataPage, AIStatus, AIModel
} from '../types';

const BASE_URL = '/api/v1';

/**
 * Picks the safest working default connection for initial page loads.
 * Prefers demo-sqlite-store, then local SQLite/file connectors, before remote DBs.
 */
export function pickDefaultConnectionId(connections: Connection[], excludeId?: string): string {
  const candidates = excludeId ? connections.filter(c => c.id !== excludeId) : connections;
  if (candidates.length === 0) return connections[0]?.id || '';
  const demoSqlite = candidates.find(c => c.id === 'demo-sqlite-store');
  if (demoSqlite) return demoSqlite.id;
  const localSqlite = candidates.find(c => c.connector_type === 'sqlite');
  if (localSqlite) return localSqlite.id;
  const localFile = candidates.find(c => ['csv', 'xlsx', 'json', 'txt'].includes(c.connector_type));
  if (localFile) return localFile.id;
  return candidates[0].id;
}

export const api = {
  // Connections
  async getConnections(): Promise<Connection[]> {
    const res = await fetch(`${BASE_URL}/connections`);
    if (!res.ok) throw new Error('Failed to fetch connections');
    return res.json();
  },

  async saveConnection(conn: Partial<Connection>): Promise<Connection> {
    const res = await fetch(`${BASE_URL}/connections`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(conn)
    });
    if (!res.ok) throw new Error('Failed to save connection');
    return res.json();
  },

  async deleteConnection(id: string): Promise<boolean> {
    const res = await fetch(`${BASE_URL}/connections/${id}`, { method: 'DELETE' });
    return res.ok;
  },

  async testConnection(conn: Partial<Connection>): Promise<DiagnosticResult> {
    const res = await fetch(`${BASE_URL}/connections/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(conn)
    });
    return res.json();
  },

  async testConnectionById(id: string): Promise<DiagnosticResult> {
    const res = await fetch(`${BASE_URL}/connections/${id}/test`, { method: 'POST' });
    return res.json();
  },

  // Schema Explorer
  async getSchema(connId: string): Promise<SchemaTree> {
    const res = await fetch(`${BASE_URL}/schema/${connId}`);
    if (!res.ok) throw new Error('Failed to inspect schema');
    return res.json();
  },

  async getTableMetadata(connId: string, table: string, schema?: string): Promise<TableMetadata> {
    const url = schema
      ? `${BASE_URL}/schema/${connId}/tables/${table}?schema_name=${encodeURIComponent(schema)}`
      : `${BASE_URL}/schema/${connId}/tables/${table}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Failed to fetch table metadata');
    return res.json();
  },

  async getTableProfile(connId: string, table: string, schema?: string): Promise<TableProfile> {
    const url = schema
      ? `${BASE_URL}/schema/${connId}/tables/${table}/profile?schema_name=${encodeURIComponent(schema)}`
      : `${BASE_URL}/schema/${connId}/tables/${table}/profile`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Failed to profile table');
    return res.json();
  },

  async getErDiagram(connId: string): Promise<any> {
    const res = await fetch(`${BASE_URL}/schema/${connId}/er-diagram`);
    if (!res.ok) throw new Error('Failed to fetch ER diagram');
    return res.json();
  },

  // Data Explorer & SQL
  async browseTableData(
    connId: string,
    table: string,
    page: number = 1,
    pageSize: number = 50,
    sortBy?: string,
    sortDesc: boolean = false,
    schema?: string,
    filters?: Record<string, any>
  ): Promise<TableDataPage> {
    let url = `${BASE_URL}/data/${connId}/tables/${table}/browse?page=${page}&page_size=${pageSize}&sort_desc=${sortDesc}`;
    if (sortBy) url += `&sort_by=${encodeURIComponent(sortBy)}`;
    if (schema) url += `&schema_name=${encodeURIComponent(schema)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(filters || {})
    });
    if (!res.ok) throw new Error('Failed to browse table data');
    return res.json();
  },

  async analyzeSql(sql: string): Promise<any> {
    const res = await fetch(`${BASE_URL}/data/sql/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sql })
    });
    return res.json();
  },

  async executeSql(connId: string, sql: string, confirmedDestructive: boolean = false): Promise<TableDataPage> {
    const res = await fetch(`${BASE_URL}/data/${connId}/sql/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sql, confirmedDestructive })
    });
    if (!res.ok) {
      const err = await res.json();
      throw err.detail || new Error('SQL execution error');
    }
    return res.json();
  },

  // ETL Pipelines
  async previewPipeline(payload: any): Promise<any> {
    const res = await fetch(`${BASE_URL}/pipelines/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('Pipeline preview failed');
    return res.json();
  },

  async dryRunPipeline(payload: any): Promise<any> {
    const res = await fetch(`${BASE_URL}/pipelines/dry-run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Dry run failed');
    }
    return res.json();
  },

  async dryRunGraph(nodes: any[], edges: any[]): Promise<any> {
    const res = await fetch(`${BASE_URL}/pipelines/dry-run-graph`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nodes, edges })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'DAG dry run failed');
    }
    return res.json();
  },

  async executePipeline(payload: any): Promise<any> {
    const res = await fetch(`${BASE_URL}/pipelines/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Pipeline execution failed');
    }
    return res.json();
  },

  async executeGraph(nodes: any[], edges: any[], pipelineName: string = 'Visual ETL Pipeline'): Promise<any> {
    const res = await fetch(`${BASE_URL}/pipelines/execute-graph`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nodes, edges, pipelineName })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Pipeline execution failed');
    }
    return res.json();
  },

  async validatePipeline(nodes: any[], edges: any[]): Promise<any> {
    const res = await fetch(`${BASE_URL}/pipelines/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nodes, edges })
    });
    return res.json();
  },

  async previewNode(nodeId: string, nodes: any[], edges: any[]): Promise<any> {
    const res = await fetch(`${BASE_URL}/pipelines/preview-node`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nodeId, nodes, edges })
    });
    if (!res.ok) throw new Error('Node preview failed');
    return res.json();
  },

  async saveVisualPipeline(pipeline: any): Promise<any> {
    const res = await fetch(`${BASE_URL}/pipelines/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pipeline)
    });
    return res.json();
  },

  async listSavedPipelines(): Promise<any[]> {
    const res = await fetch(`${BASE_URL}/pipelines/list`);
    return res.json();
  },

  async getSavedPipeline(id: string): Promise<any> {
    const res = await fetch(`${BASE_URL}/pipelines/${id}`);
    return res.json();
  },

  // Database Migration & Column Mapping
  async getMigrationPlan(sourceConnectionId: string, targetConnectionId: string): Promise<any> {
    const res = await fetch(`${BASE_URL}/migration/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceConnectionId, targetConnectionId })
    });
    if (!res.ok) throw new Error('Migration plan generation failed');
    return res.json();
  },

  async executeMigration(sourceConnectionId: string, targetConnectionId: string, selectedTables?: string[]): Promise<any> {
    const res = await fetch(`${BASE_URL}/migration/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceConnectionId, targetConnectionId, selectedTables })
    });
    if (!res.ok) throw new Error('Migration execution failed');
    return res.json();
  },

  async autoMapColumns(sourceColumns: any[], targetColumns: any[]): Promise<any> {
    const res = await fetch(`${BASE_URL}/migration/auto-map`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceColumns, targetColumns })
    });
    return res.json();
  },

  async aiMapColumns(sourceTableMeta: any, targetTableMeta: any): Promise<any> {
    const res = await fetch(`${BASE_URL}/migration/ai-map`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceTableMeta, targetTableMeta })
    });
    return res.json();
  },

  // AI & OpenRouter
  async getAiStatus(): Promise<AIStatus> {
    const res = await fetch(`${BASE_URL}/ai/status`);
    return res.json();
  },

  async getAiModels(): Promise<AIModel[]> {
    const res = await fetch(`${BASE_URL}/ai/models`);
    return res.json();
  },

  async saveAiConfig(apiKey: string, selectedModel: string): Promise<any> {
    const res = await fetch(`${BASE_URL}/ai/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey, selectedModel })
    });
    return res.json();
  },

  async askAi(prompt: string, context?: any): Promise<any> {
    const res = await fetch(`${BASE_URL}/ai/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, context })
    });
    return res.json();
  },

  // System Health
  async getSystemHealth(): Promise<any> {
    const res = await fetch(`${BASE_URL}/system/health`);
    return res.json();
  },

  // Analytics & Statistics Engine
  async executeAnalyticsQuery(params: any): Promise<any> {
    const res = await fetch(`/api/analytics/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params)
    });
    if (!res.ok) throw new Error((await res.json()).detail || 'Query failed');
    return res.json();
  },

  async getNumericStats(connectionId: string, tableName: string, column: string): Promise<any> {
    const res = await fetch(`/api/analytics/stats/numeric`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ connectionId, tableName, column })
    });
    if (!res.ok) throw new Error((await res.json()).detail || 'Numeric stats failed');
    return res.json();
  },

  async getCategoricalStats(connectionId: string, tableName: string, column: string): Promise<any> {
    const res = await fetch(`/api/analytics/stats/categorical`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ connectionId, tableName, column })
    });
    if (!res.ok) throw new Error((await res.json()).detail || 'Categorical stats failed');
    return res.json();
  },

  async getDatetimeStats(connectionId: string, tableName: string, column: string): Promise<any> {
    const res = await fetch(`/api/analytics/stats/datetime`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ connectionId, tableName, column })
    });
    if (!res.ok) throw new Error((await res.json()).detail || 'Datetime stats failed');
    return res.json();
  },

  async getDistribution(connectionId: string, tableName: string, column: string, bins = 20): Promise<any> {
    const res = await fetch(`/api/analytics/distribution`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ connectionId, tableName, column, bins })
    });
    if (!res.ok) throw new Error((await res.json()).detail || 'Distribution calculation failed');
    return res.json();
  },

  async getBivariate(connectionId: string, tableName: string, columnX: string, columnY: string): Promise<any> {
    const res = await fetch(`/api/analytics/bivariate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ connectionId, tableName, columnX, columnY })
    });
    if (!res.ok) throw new Error((await res.json()).detail || 'Bivariate analysis failed');
    return res.json();
  },

  async getCorrelationMatrix(connectionId: string, tableName: string, method = 'pearson'): Promise<any> {
    const res = await fetch(`/api/analytics/correlation-matrix`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ connectionId, tableName, method })
    });
    if (!res.ok) throw new Error((await res.json()).detail || 'Correlation matrix failed');
    return res.json();
  },

  async getProbability(params: any): Promise<any> {
    const res = await fetch(`/api/analytics/probability`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params)
    });
    if (!res.ok) throw new Error((await res.json()).detail || 'Probability analysis failed');
    return res.json();
  },

  async getTheoreticalDistribution(distributionType: string, parameters: any): Promise<any> {
    const res = await fetch(`/api/analytics/theoretical-distribution`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ distributionType, parameters })
    });
    if (!res.ok) throw new Error((await res.json()).detail || 'Theoretical distribution failed');
    return res.json();
  },

  async executeStatisticalTest(params: any): Promise<any> {
    const res = await fetch(`/api/analytics/statistical-test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params)
    });
    if (!res.ok) throw new Error((await res.json()).detail || 'Statistical test failed');
    return res.json();
  },

  async executeRegression(params: any): Promise<any> {
    const res = await fetch(`/api/analytics/regression`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params)
    });
    if (!res.ok) throw new Error((await res.json()).detail || 'Regression failed');
    return res.json();
  },

  async autoProfile(connectionId: string, tableName: string): Promise<any> {
    const res = await fetch(`/api/analytics/auto-profile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ connectionId, tableName })
    });
    if (!res.ok) throw new Error((await res.json()).detail || 'Auto-profile failed');
    return res.json();
  },

  // Dashboards CRUD
  async getDashboards(): Promise<any[]> {
    const res = await fetch(`/api/analytics/dashboards`);
    return res.json();
  },

  async saveDashboard(data: any): Promise<any> {
    const res = await fetch(`/api/analytics/dashboards`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return res.json();
  },

  async getDashboard(id: string): Promise<any> {
    const res = await fetch(`/api/analytics/dashboards/${id}`);
    if (!res.ok) throw new Error('Dashboard not found');
    return res.json();
  },

  async deleteDashboard(id: string): Promise<boolean> {
    const res = await fetch(`/api/analytics/dashboards/${id}`, { method: 'DELETE' });
    return res.ok;
  },

  // Schedules CRUD
  async getSchedules(): Promise<any[]> {
    const res = await fetch(`/api/analytics/schedules`);
    return res.json();
  },

  async saveSchedule(data: any): Promise<any> {
    const res = await fetch(`/api/analytics/schedules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return res.json();
  },

  async deleteSchedule(id: string): Promise<boolean> {
    const res = await fetch(`/api/analytics/schedules/${id}`, { method: 'DELETE' });
    return res.ok;
  },

  // BI Integrations
  async getMetabaseGuide(connectionId: string, tableName?: string): Promise<any> {
    const url = tableName 
      ? `/api/analytics/bi/metabase?connectionId=${connectionId}&tableName=${encodeURIComponent(tableName)}`
      : `/api/analytics/bi/metabase?connectionId=${connectionId}`;
    const res = await fetch(url);
    return res.json();
  },

  async getPowerBiGuide(connectionId: string, tableName?: string): Promise<any> {
    const url = tableName 
      ? `/api/analytics/bi/powerbi?connectionId=${connectionId}&tableName=${encodeURIComponent(tableName)}`
      : `/api/analytics/bi/powerbi?connectionId=${connectionId}`;
    const res = await fetch(url);
    return res.json();
  },

  // --- Phase 4: Pivot, Drill-down, Scheduler & Exports ---
  async executePivot(params: {
    connectionId: string;
    tableName: string;
    rows?: Array<{ column: string; timeGrain?: string }>;
    columns?: Array<{ column: string; timeGrain?: string }>;
    values?: Array<{ column: string; aggregation: string }>;
    filters?: any[];
    rowTotals?: boolean;
    colTotals?: boolean;
    grandTotal?: boolean;
    sortBy?: string;
    sortDesc?: boolean;
    maxRows?: number;
  }): Promise<any> {
    const res = await fetch(`/api/analytics/pivot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params)
    });
    if (!res.ok) throw new Error((await res.json()).detail || 'Pivot computation failed');
    return res.json();
  },

  async executeDrilldown(params: {
    connectionId: string;
    tableName: string;
    filters?: any[];
    limit?: number;
    offset?: number;
  }): Promise<any> {
    const res = await fetch(`/api/analytics/drilldown`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params)
    });
    if (!res.ok) throw new Error((await res.json()).detail || 'Drill-down failed');
    return res.json();
  },

  async getJobHistory(limit = 50): Promise<any[]> {
    const res = await fetch(`/api/jobs/history?limit=${limit}`);
    return res.json();
  },

  async getRunningJobs(): Promise<any[]> {
    const res = await fetch(`/api/jobs/running`);
    return res.json();
  },

  async triggerJob(pipelineId?: string, pipelineName?: string): Promise<any> {
    const res = await fetch(`/api/jobs/trigger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pipelineId, pipelineName })
    });
    return res.json();
  },

  async cancelJob(jobId: string): Promise<any> {
    const res = await fetch(`/api/jobs/${jobId}/cancel`, { method: 'POST' });
    return res.json();
  },

  async exportCSV(payload: { rows: any[]; columns?: string[] }): Promise<Blob> {
    const res = await fetch(`/api/export/csv`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return res.blob();
  },

  async exportExcel(payload: { rows: any[]; columns?: string[]; title?: string }): Promise<Blob> {
    const res = await fetch(`/api/export/excel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return res.blob();
  },

  async exportPDF(payload: {
    title?: string;
    metadata?: Record<string, any>;
    kpis?: any[];
    rows?: any[];
    columns?: string[];
  }): Promise<Blob> {
    const res = await fetch(`/api/export/pdf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return res.blob();
  }

};
