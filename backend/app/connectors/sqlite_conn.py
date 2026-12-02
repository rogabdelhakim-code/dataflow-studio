import sqlite3
import os
import time
from contextlib import contextmanager
from typing import List, Dict, Any, Optional, Iterator
import pandas as pd
from backend.app.connectors.base import BaseConnector
from backend.app.connectors.diagnostics import generate_troubleshooting_tips
from backend.app.models.connection import ConnectionConfig, DiagnosticCheck, DiagnosticResult
from backend.app.models.schema import (
    SchemaTree, TableMetadata, ColumnMetadata, ForeignKeyMetadata,
    IndexMetadata, TableDataPage, TableProfile, ColumnProfile
)

class SQLiteConnector(BaseConnector):
    def _get_path(self) -> str:
        if self.config.file_path:
            return os.path.abspath(self.config.file_path)
        if self.config.database:
            return os.path.abspath(self.config.database)
        raise ValueError("SQLite connection requires 'file_path' or 'database' specifying the .db file path.")

    def _get_connection(self) -> sqlite3.Connection:
        path = self._get_path()
        conn = sqlite3.connect(path, timeout=30.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA busy_timeout = 30000;")
        return conn

    @contextmanager
    def _open_conn(self) -> Iterator[sqlite3.Connection]:
        conn = self._get_connection()
        try:
            with conn:
                yield conn
        finally:
            conn.close()

    def test_connection(self) -> DiagnosticResult:
        checks: List[DiagnosticCheck] = []
        path = ""
        try:
            path = self._get_path()
            # 1. Path check
            t0 = time.time()
            if os.path.exists(path):
                latency = (time.time() - t0) * 1000
                checks.append(DiagnosticCheck(
                    name="File Existence & Permissions",
                    status="ok",
                    latency_ms=round(latency, 2),
                    message=f"SQLite file exists ({round(os.path.getsize(path)/1024, 1)} KB)",
                    details=f"Path: {path}"
                ))
            else:
                checks.append(DiagnosticCheck(
                    name="File Existence",
                    status="failed",
                    message=f"File not found: {path}",
                    details="The specified SQLite database file does not exist on disk."
                ))
                return DiagnosticResult(
                    success=False,
                    connection_id=self.config.id,
                    connection_name=self.config.name,
                    connector_type="sqlite",
                    checks=checks,
                    troubleshooting_tips=[f"Check if the path '{path}' exists and is accessible."]
                )

            # 2. Database Handshake & Query Test
            t0 = time.time()
            with self._open_conn() as conn:
                cursor = conn.cursor()
                cursor.execute("SELECT sqlite_version()")
                version = cursor.fetchone()[0]
                latency = (time.time() - t0) * 1000
                checks.append(DiagnosticCheck(
                    name="SQLite Engine Handshake",
                    status="ok",
                    latency_ms=round(latency, 2),
                    message=f"SQLite database is valid (Engine v{version})",
                    details=f"Handshake time: {round(latency, 2)}ms"
                ))

            # 3. Read check
            t0 = time.time()
            with self._open_conn() as conn:
                cursor = conn.cursor()
                cursor.execute("SELECT count(*) FROM sqlite_master WHERE type IN ('table', 'view')")
                count = cursor.fetchone()[0]
                latency = (time.time() - t0) * 1000
                checks.append(DiagnosticCheck(
                    name="Schema Readability",
                    status="ok",
                    latency_ms=round(latency, 2),
                    message=f"Successfully read master catalog ({count} tables/views found)",
                    details=f"Catalog read time: {round(latency, 2)}ms"
                ))

            return DiagnosticResult(
                success=True,
                connection_id=self.config.id,
                connection_name=self.config.name,
                connector_type="sqlite",
                checks=checks,
                troubleshooting_tips=["SQLite connection is healthy and ready."]
            )
        except Exception as e:
            checks.append(DiagnosticCheck(
                name="SQLite Connection Error",
                status="failed",
                message="Error opening or reading SQLite database.",
                details=str(e)
            ))
            return DiagnosticResult(
                success=False,
                connection_id=self.config.id,
                connection_name=self.config.name,
                connector_type="sqlite",
                checks=checks,
                troubleshooting_tips=[f"Verify read/write permissions on '{path}'.", str(e)]
            )

    def inspect_schema(self) -> SchemaTree:
        tables: List[TableMetadata] = []
        with self._open_conn() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT name, type FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY name")
            rows = cursor.fetchall()
            for row in rows:
                t_name = row["name"]
                t_type = row["type"].upper()
                meta = self.get_table_metadata(t_name, schema_name="main")
                meta.table_type = t_type
                tables.append(meta)

        db_name = os.path.basename(self._get_path())
        return SchemaTree(
            connection_id=self.config.id,
            connection_name=self.config.name,
            connector_type="sqlite",
            database_name=db_name,
            schemas={"main": tables}
        )

    def get_tables(self, schema_name: Optional[str] = None) -> List[str]:
        with self._open_conn() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT name FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY name")
            return [r[0] for r in cursor.fetchall()]

    def get_table_metadata(self, table_name: str, schema_name: Optional[str] = None) -> TableMetadata:
        columns: List[ColumnMetadata] = []
        pks: List[str] = []
        fks: List[ForeignKeyMetadata] = []
        indexes: List[IndexMetadata] = []
        row_count = 0

        with self._open_conn() as conn:
            cursor = conn.cursor()
            
            # Row count
            try:
                cursor.execute(f'SELECT COUNT(*) FROM "{table_name}"')
                row_count = cursor.fetchone()[0]
            except Exception:
                row_count = 0

            # Columns
            cursor.execute(f'PRAGMA table_info("{table_name}")')
            for col in cursor.fetchall():
                is_pk = bool(col["pk"])
                if is_pk:
                    pks.append(col["name"])
                columns.append(ColumnMetadata(
                    name=col["name"],
                    data_type=col["type"] or "TEXT",
                    nullable=not bool(col["notnull"]),
                    primary_key=is_pk,
                    default_value=col["dflt_value"]
                ))

            # Foreign Keys
            cursor.execute(f'PRAGMA foreign_key_list("{table_name}")')
            for fk in cursor.fetchall():
                fks.append(ForeignKeyMetadata(
                    constrained_column=fk["from"],
                    referred_table=fk["table"],
                    referred_column=fk["to"],
                    constraint_name=f"fk_{table_name}_{fk['id']}"
                ))

            # Indexes
            cursor.execute(f'PRAGMA index_list("{table_name}")')
            for idx in cursor.fetchall():
                idx_name = idx["name"]
                is_unique = bool(idx["unique"])
                cursor.execute(f'PRAGMA index_info("{idx_name}")')
                idx_cols = [c["name"] for c in cursor.fetchall()]
                indexes.append(IndexMetadata(
                    name=idx_name,
                    columns=idx_cols,
                    unique=is_unique
                ))

        return TableMetadata(
            name=table_name,
            schema_name="main",
            row_count=row_count,
            columns=columns,
            primary_keys=pks,
            foreign_keys=fks,
            indexes=indexes
        )

    def fetch_page(
        self,
        table_name: str,
        page: int = 1,
        page_size: int = 50,
        sort_by: Optional[str] = None,
        sort_desc: bool = False,
        filters: Optional[Dict[str, Any]] = None,
        schema_name: Optional[str] = None
    ) -> TableDataPage:
        offset = (page - 1) * page_size
        where_clauses = []
        params = []
        if filters:
            for col, val in filters.items():
                if val is not None and str(val).strip():
                    where_clauses.append(f'"{col}" LIKE ?')
                    params.append(f"%{val}%")

        where_sql = f" WHERE {' AND '.join(where_clauses)}" if where_clauses else ""
        order_sql = ""
        if sort_by:
            dir_str = "DESC" if sort_desc else "ASC"
            order_sql = f' ORDER BY "{sort_by}" {dir_str}'

        with self._open_conn() as conn:
            cursor = conn.cursor()
            cursor.execute(f'SELECT COUNT(*) FROM "{table_name}"{where_sql}', params)
            total_rows = cursor.fetchone()[0]

            query = f'SELECT * FROM "{table_name}"{where_sql}{order_sql} LIMIT {page_size} OFFSET {offset}'
            cursor.execute(query, params)
            rows = [dict(r) for r in cursor.fetchall()]
            
            # Extract column names and types
            col_names = [d[0] for d in cursor.description] if cursor.description else []
            cursor.execute(f'PRAGMA table_info("{table_name}")')
            col_types = {r["name"]: r["type"] or "TEXT" for r in cursor.fetchall()}

        total_pages = (total_rows + page_size - 1) // page_size if page_size > 0 else 1
        return TableDataPage(
            columns=col_names,
            column_types=col_types,
            rows=rows,
            total_rows=total_rows,
            page=page,
            page_size=page_size,
            total_pages=total_pages
        )

    def profile_table(self, table_name: str, schema_name: Optional[str] = None, max_sample_rows: int = 10000) -> TableProfile:
        with self._open_conn() as conn:
            query = f'SELECT * FROM "{table_name}" LIMIT {max_sample_rows}'
            df = pd.read_sql_query(query, conn)

        total_rows = len(df)
        total_cols = len(df.columns)
        if total_rows == 0:
            return TableProfile(
                table_name=table_name,
                total_rows=0,
                total_columns=total_cols,
                column_profiles=[]
            )

        col_profiles: List[ColumnProfile] = []
        null_counts_total = 0

        for col in df.columns:
            s = df[col]
            null_count = int(s.isna().sum())
            null_counts_total += null_count
            null_pct = round((null_count / total_rows) * 100, 2)
            unique_count = int(s.nunique(dropna=False))
            unique_pct = round((unique_count / total_rows) * 100, 2)

            min_val = None
            max_val = None
            avg_val = None

            # Calculate min/max/avg for clean serializable output
            try:
                valid_s = s.dropna()
                if len(valid_s) > 0:
                    if pd.api.types.is_numeric_dtype(s):
                        min_val = float(valid_s.min())
                        max_val = float(valid_s.max())
                        avg_val = round(float(valid_s.mean()), 2)
                    else:
                        min_val = str(valid_s.min())[:50]
                        max_val = str(valid_s.max())[:50]
            except Exception:
                pass

            sample_vals = [str(v) if pd.notna(v) else None for v in s.dropna().head(5).tolist()]

            col_profiles.append(ColumnProfile(
                column_name=col,
                data_type=str(s.dtype),
                total_count=total_rows,
                null_count=null_count,
                null_percentage=null_pct,
                unique_count=unique_count,
                unique_percentage=unique_pct,
                min_value=min_val,
                max_value=max_val,
                avg_value=avg_val,
                sample_values=sample_vals
            ))

        dup_count = int(df.duplicated().sum())
        dup_pct = round((dup_count / total_rows) * 100, 2)
        
        # Quality score formula: 100 - (null_pct * 0.4 + dup_pct * 0.6)
        avg_null_pct = (null_counts_total / (total_rows * total_cols)) * 100 if total_cols > 0 else 0
        quality_score = max(0.0, round(100.0 - (avg_null_pct * 0.4 + dup_pct * 0.6), 1))

        return TableProfile(
            table_name=table_name,
            total_rows=total_rows,
            total_columns=total_cols,
            column_profiles=col_profiles,
            duplicate_rows_count=dup_count,
            duplicate_percentage=dup_pct,
            quality_score=quality_score
        )

    def execute_query(self, sql: str, limit: int = 1000) -> TableDataPage:
        with self._open_conn() as conn:
            cursor = conn.cursor()
            cursor.execute(sql)
            col_names = [d[0] for d in cursor.description] if cursor.description else []
            rows = [dict(r) for r in cursor.fetchmany(limit)]
            return TableDataPage(
                columns=col_names,
                column_types={c: "ANY" for c in col_names},
                rows=rows,
                total_rows=len(rows),
                page=1,
                page_size=limit,
                total_pages=1
            )

    def read_chunks(
        self,
        table_name: str,
        chunk_size: int = 5000,
        columns: Optional[List[str]] = None,
        where_clause: Optional[str] = None
    ) -> Iterator[pd.DataFrame]:
        cols_sql = ", ".join(f'"{c}"' for c in columns) if columns else "*"
        where_sql = f" WHERE {where_clause}" if where_clause else ""
        query = f'SELECT {cols_sql} FROM "{table_name}"{where_sql}'
        conn = self._get_connection()
        try:
            for chunk in pd.read_sql_query(query, conn, chunksize=chunk_size):
                yield chunk
        finally:
            conn.close()

    def write_chunk(
        self,
        table_name: str,
        df: pd.DataFrame,
        mode: str = "append",
        schema_name: Optional[str] = None
    ) -> int:
        conn = self._get_connection()
        try:
            try:
                conn.execute("PRAGMA journal_mode = WAL;")
            except Exception:
                pass
            with conn:
                if_exists_val = "replace" if mode == "replace" else "append"
                df.to_sql(table_name, conn, if_exists=if_exists_val, index=False)
                return len(df)
        finally:
            conn.close()
