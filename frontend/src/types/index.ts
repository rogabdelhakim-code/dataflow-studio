export interface Connection {
  id: string;
  name: string;
  environment: 'LOCAL' | 'DEVELOPMENT' | 'TEST' | 'PRODUCTION' | 'CUSTOM';
  connector_type: string;
  host?: string;
  port?: number;
  database?: string;
  username?: string;
  password?: string;
  password_masked?: string;
  ssl?: boolean;
  file_path?: string;
  options?: Record<string, any>;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface DiagnosticCheck {
  name: string;
  status: 'ok' | 'failed' | 'warning' | 'skipped';
  latency_ms?: number;
  message: string;
  details?: string;
}

export interface DiagnosticResult {
  success: boolean;
  connection_id?: string;
  connection_name: string;
  connector_type: string;
  checks: DiagnosticCheck[];
  troubleshooting_tips: string[];
  timestamp: string;
}

export interface ColumnMetadata {
  name: string;
  data_type: string;
  nullable: boolean;
  primary_key: boolean;
  default_value?: string;
  character_maximum_length?: number;
  numeric_precision?: number;
  numeric_scale?: number;
  comment?: string;
}

export interface ForeignKeyMetadata {
  constrained_column: string;
  referred_table: string;
  referred_column: string;
  constraint_name?: string;
}

export interface TableMetadata {
  name: string;
  schema_name?: string;
  table_type: string;
  row_count?: number;
  columns: ColumnMetadata[];
  primary_keys: string[];
  foreign_keys: ForeignKeyMetadata[];
  comment?: string;
}

export interface SchemaTree {
  connection_id: string;
  connection_name: string;
  connector_type: string;
  database_name: string;
  schemas: Record<string, TableMetadata[]>;
}

export interface ColumnProfile {
  column_name: string;
  data_type: string;
  total_count: number;
  null_count: number;
  null_percentage: number;
  unique_count: number;
  unique_percentage: number;
  min_value?: any;
  max_value?: any;
  avg_value?: number;
  sample_values: any[];
}

export interface TableProfile {
  table_name: string;
  total_rows: number;
  total_columns: number;
  column_profiles: ColumnProfile[];
  duplicate_rows_count: number;
  duplicate_percentage: number;
  quality_score: number;
}

export interface TableDataPage {
  columns: string[];
  column_types: Record<string, string>;
  rows: Record<string, any>[];
  total_rows: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface AIStatus {
  isConfigured: boolean;
  maskedKey?: string;
  selectedModel: string;
  provider: string;
  baseUrl: string;
}

export interface AIModel {
  id: string;
  name: string;
  category: 'Fast' | 'Balanced' | 'Best Quality' | 'Cheap';
  contextLength?: number;
}
