import time
from typing import List, Dict, Any, Optional, Iterator
import pandas as pd
import pg8000.native
from backend.app.connectors.base import BaseConnector
from backend.app.connectors.diagnostics import run_network_diagnostics, generate_troubleshooting_tips
from backend.app.models.connection import ConnectionConfig, DiagnosticCheck, DiagnosticResult
from backend.app.models.schema import (
    SchemaTree, TableMetadata, ColumnMetadata, ForeignKeyMetadata,
    IndexMetadata, TableDataPage, TableProfile, ColumnProfile
)
from backend.app.security import decrypt_secret

class PostgreSQLConnector(BaseConnector):
    def _get_connection(self) -> pg8000.native.Connection:
        password = decrypt_secret(self.config.password or "")
        return pg8000.native.Connection(
            user=self.config.username or "postgres",
            host=self.config.host or "localhost",
            port=self.config.port or 5432,
            database=self.config.database or "postgres",
            password=password,
            timeout=10,
            ssl_context=True if self.config.ssl else None
        )

    def test_connection(self) -> DiagnosticResult:
        host = self.config.host or "localhost"
        port = self.config.port or 5432
        
        # 1. Run socket and port checks
        checks = run_network_diagnostics(host, port, timeout_sec=3.0)
        if any(c.status == "failed" for c in checks):
            return DiagnosticResult(
                success=False,
                connection_id=self.config.id,
                connection_name=self.config.name,
                connector_type="postgresql",
                checks=checks,
                troubleshooting_tips=generate_troubleshooting_tips("postgresql", checks, host, port)
            )

        # 2. Authentication & Handshake check
        t0 = time.time()
        try:
            conn = self._get_connection()
            latency = (time.time() - t0) * 1000
            checks.append(DiagnosticCheck(
                name="PostgreSQL Authentication & Handshake",
                status="ok",
                latency_ms=round(latency, 2),
                message=f"Authenticated successfully as user '{self.config.username or 'postgres'}'",
                details=f"Handshake time: {round(latency, 2)}ms"
            ))

            # 3. Database & Version check
            t0 = time.time()
            res = conn.run("SELECT version()")
            version_str = res[0][0] if res else "Unknown"
            latency = (time.time() - t0) * 1000
            checks.append(DiagnosticCheck(
                name="PostgreSQL Catalog & Server Info",
                status="ok",
                latency_ms=round(latency, 2),
                message=f"Connected to database '{self.config.database or 'postgres'}'",
                details=version_str[:80]
            ))
            conn.close()

            return DiagnosticResult(
                success=True,
                connection_id=self.config.id,
                connection_name=self.config.name,
                connector_type="postgresql",
                checks=checks,
                troubleshooting_tips=["PostgreSQL connection established and ready."]
            )
        except Exception as e:
            latency = (time.time() - t0) * 1000
            err_msg = str(e)
            checks.append(DiagnosticCheck(
                name="PostgreSQL Authentication",
                status="failed",
                latency_ms=round(latency, 2),
                message=f"Connection failed: {err_msg}",
                details=err_msg
            ))
            tips = generate_troubleshooting_tips("postgresql", checks, host, port)
            return DiagnosticResult(
                success=False,
                connection_id=self.config.id,
                connection_name=self.config.name,
                connector_type="postgresql",
                checks=checks,
                troubleshooting_tips=tips
            )

    def inspect_schema(self) -> SchemaTree:
        """
        Single-connection bulk schema discovery for fast inspection over both
        local and high-latency remote PostgreSQL servers.
        """
        schemas: Dict[str, List[TableMetadata]] = {}
        table_lookup: Dict[tuple, TableMetadata] = {}
        conn = self._get_connection()
        try:
            # 1. All user tables/views + fast live tuple estimate in 1 query
            tbl_sql = """
                SELECT t.table_schema, t.table_name, t.table_type,
                       GREATEST(COALESCE(s.n_live_tup, c.reltuples::bigint, 0), 0) AS est_rows
                FROM information_schema.tables t
                LEFT JOIN pg_namespace n ON n.nspname = t.table_schema
                LEFT JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = t.table_name
                LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
                WHERE t.table_schema NOT IN ('information_schema', 'pg_catalog', 'pg_toast')
                ORDER BY t.table_schema, t.table_name
            """
            tbl_rows = conn.run(tbl_sql)
            for schema_name, table_name, t_type, est_rows in tbl_rows:
                meta = TableMetadata(
                    name=table_name,
                    schema_name=schema_name,
                    table_type=t_type,
                    row_count=int(est_rows or 0),
                    columns=[],
                    primary_keys=[],
                    foreign_keys=[],
                    indexes=[]
                )
                schemas.setdefault(schema_name, []).append(meta)
                table_lookup[(schema_name, table_name)] = meta

            if table_lookup:
                # 2. All columns in 1 query
                col_sql = """
                    SELECT table_schema, table_name, column_name, data_type, is_nullable,
                           column_default, character_maximum_length, numeric_precision, numeric_scale
                    FROM information_schema.columns
                    WHERE table_schema NOT IN ('information_schema', 'pg_catalog', 'pg_toast')
                    ORDER BY table_schema, table_name, ordinal_position
                """
                for c in conn.run(col_sql):
                    meta = table_lookup.get((c[0], c[1]))
                    if meta is not None:
                        meta.columns.append(ColumnMetadata(
                            name=c[2],
                            data_type=c[3],
                            nullable=(c[4] == "YES"),
                            default_value=str(c[5]) if c[5] is not None else None,
                            character_maximum_length=c[6],
                            numeric_precision=c[7],
                            numeric_scale=c[8]
                        ))

                # 3. All Primary Keys in 1 query
                pk_sql = """
                    SELECT tc.table_schema, tc.table_name, kcu.column_name
                    FROM information_schema.table_constraints tc
                    JOIN information_schema.key_column_usage kcu
                        ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
                    WHERE tc.constraint_type = 'PRIMARY KEY'
                      AND tc.table_schema NOT IN ('information_schema', 'pg_catalog', 'pg_toast')
                """
                for s_name, t_name, col_name in conn.run(pk_sql):
                    meta = table_lookup.get((s_name, t_name))
                    if meta is not None:
                        meta.primary_keys.append(col_name)
                        for col in meta.columns:
                            if col.name == col_name:
                                col.primary_key = True

                # 4. All Foreign Keys in 1 query
                fk_sql = """
                    SELECT tc.table_schema, tc.table_name, kcu.column_name,
                           ccu.table_name AS foreign_table_name,
                           ccu.column_name AS foreign_column_name,
                           tc.constraint_name
                    FROM information_schema.table_constraints tc
                    JOIN information_schema.key_column_usage kcu
                        ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
                    JOIN information_schema.constraint_column_usage ccu
                        ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
                    WHERE tc.constraint_type = 'FOREIGN KEY'
                      AND tc.table_schema NOT IN ('information_schema', 'pg_catalog', 'pg_toast')
                """
                for s_name, t_name, col_name, ref_tbl, ref_col, cname in conn.run(fk_sql):
                    meta = table_lookup.get((s_name, t_name))
                    if meta is not None:
                        meta.foreign_keys.append(ForeignKeyMetadata(
                            constrained_column=col_name,
                            referred_table=ref_tbl,
                            referred_column=ref_col,
                            constraint_name=cname
                        ))
        finally:
            conn.close()

        return SchemaTree(
            connection_id=self.config.id,
            connection_name=self.config.name,
            connector_type="postgresql",
            database_name=self.config.database or "postgres",
            schemas=schemas
        )

    def get_tables(self, schema_name: Optional[str] = "public") -> List[str]:
        target_schema = schema_name or "public"
        conn = self._get_connection()
        try:
            sql = f"SELECT table_name FROM information_schema.tables WHERE table_schema = '{target_schema}' ORDER BY table_name"
            rows = conn.run(sql)
            return [r[0] for r in rows]
        finally:
            conn.close()

    def get_table_metadata(self, table_name: str, schema_name: Optional[str] = "public") -> TableMetadata:
        target_schema = schema_name or "public"
        conn = self._get_connection()
        columns: List[ColumnMetadata] = []
        pks: List[str] = []
        fks: List[ForeignKeyMetadata] = []
        indexes: List[IndexMetadata] = []
        row_count = 0

        try:
            # Row count
            try:
                cnt_res = conn.run(f'SELECT COUNT(*) FROM "{target_schema}"."{table_name}"')
                row_count = cnt_res[0][0] if cnt_res else 0
            except Exception:
                row_count = 0

            # Columns
            col_sql = f"""
                SELECT column_name, data_type, is_nullable, column_default, character_maximum_length, numeric_precision, numeric_scale
                FROM information_schema.columns
                WHERE table_schema = '{target_schema}' AND table_name = '{table_name}'
                ORDER BY ordinal_position
            """
            col_rows = conn.run(col_sql)
            for c in col_rows:
                columns.append(ColumnMetadata(
                    name=c[0],
                    data_type=c[1],
                    nullable=(c[2] == "YES"),
                    default_value=str(c[3]) if c[3] is not None else None,
                    character_maximum_length=c[4],
                    numeric_precision=c[5],
                    numeric_scale=c[6]
                ))

            # Primary Keys
            pk_sql = f"""
                SELECT kcu.column_name
                FROM information_schema.table_constraints tc
                JOIN information_schema.key_column_usage kcu
                    ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
                WHERE tc.constraint_type = 'PRIMARY KEY'
                  AND tc.table_schema = '{target_schema}' AND tc.table_name = '{table_name}'
            """
            pk_rows = conn.run(pk_sql)
            pks = [r[0] for r in pk_rows]
            for col in columns:
                if col.name in pks:
                    col.primary_key = True

            # Foreign keys
            fk_sql = f"""
                SELECT
                    kcu.column_name,
                    ccu.table_name AS foreign_table_name,
                    ccu.column_name AS foreign_column_name,
                    tc.constraint_name
                FROM information_schema.table_constraints tc
                JOIN information_schema.key_column_usage kcu
                    ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
                JOIN information_schema.constraint_column_usage ccu
                    ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
                WHERE tc.constraint_type = 'FOREIGN KEY'
                  AND tc.table_schema = '{target_schema}' AND tc.table_name = '{table_name}'
            """
            fk_rows = conn.run(fk_sql)
            for f in fk_rows:
                fks.append(ForeignKeyMetadata(
                    constrained_column=f[0],
                    referred_table=f[1],
                    referred_column=f[2],
                    constraint_name=f[3]
                ))

        finally:
            conn.close()

        return TableMetadata(
            name=table_name,
            schema_name=target_schema,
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
        schema_name: Optional[str] = "public"
    ) -> TableDataPage:
        target_schema = schema_name or "public"
        offset = (page - 1) * page_size
        where_clauses = []
        if filters:
            for col, val in filters.items():
                if val is not None and str(val).strip():
                    clean_val = str(val).replace("'", "''")
                    where_clauses.append(f'CAST("{col}" AS TEXT) ILIKE \'%{clean_val}%\'')

        where_sql = f" WHERE {' AND '.join(where_clauses)}" if where_clauses else ""
        order_sql = ""
        if sort_by:
            dir_str = "DESC" if sort_desc else "ASC"
            order_sql = f' ORDER BY "{sort_by}" {dir_str}'

        conn = self._get_connection()
        try:
            cnt_res = conn.run(f'SELECT COUNT(*) FROM "{target_schema}"."{table_name}"{where_sql}')
            total_rows = cnt_res[0][0] if cnt_res else 0

            q = f'SELECT * FROM "{target_schema}"."{table_name}"{where_sql}{order_sql} LIMIT {page_size} OFFSET {offset}'
            raw_res = conn.run(q)
            col_names = [col["name"] for col in conn.columns] if hasattr(conn, "columns") else []
            rows = [dict(zip(col_names, r)) for r in raw_res]
        finally:
            conn.close()

        total_pages = (total_rows + page_size - 1) // page_size if page_size > 0 else 1
        return TableDataPage(
            columns=col_names,
            column_types={c: "ANY" for c in col_names},
            rows=rows,
            total_rows=total_rows,
            page=page,
            page_size=page_size,
            total_pages=total_pages
        )

    def profile_table(self, table_name: str, schema_name: Optional[str] = "public", max_sample_rows: int = 10000) -> TableProfile:
        page = self.fetch_page(table_name, page=1, page_size=max_sample_rows, schema_name=schema_name)
        df = pd.DataFrame(page.rows)
        total_rows = len(df)
        total_cols = len(df.columns)
        if total_rows == 0:
            return TableProfile(table_name=table_name, total_rows=0, total_columns=total_cols, column_profiles=[])

        col_profiles: List[ColumnProfile] = []
        null_counts_total = 0
        for col in df.columns:
            s = df[col]
            null_count = int(s.isna().sum())
            null_counts_total += null_count
            null_pct = round((null_count / total_rows) * 100, 2)
            unique_count = int(s.nunique(dropna=False))
            unique_pct = round((unique_count / total_rows) * 100, 2)
            min_val, max_val, avg_val = None, None, None
            try:
                valid_s = s.dropna()
                if len(valid_s) > 0 and pd.api.types.is_numeric_dtype(s):
                    min_val = float(valid_s.min())
                    max_val = float(valid_s.max())
                    avg_val = round(float(valid_s.mean()), 2)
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
        conn = self._get_connection()
        try:
            raw_res = conn.run(sql)
            col_names = [col["name"] for col in (getattr(conn, "columns", None) or [])]
            if not col_names:
                affected = getattr(conn, "row_count", 0)
                affected = affected if isinstance(affected, int) and affected >= 0 else 0
                return TableDataPage(
                    columns=["status", "rows_affected"],
                    column_types={"status": "TEXT", "rows_affected": "INTEGER"},
                    rows=[{"status": "Statement executed successfully", "rows_affected": affected}],
                    total_rows=1,
                    page=1,
                    page_size=limit,
                    total_pages=1
                )
            rows = [dict(zip(col_names, r)) for r in (raw_res or [])[:limit]]
            return TableDataPage(
                columns=col_names,
                column_types={c: "ANY" for c in col_names},
                rows=rows,
                total_rows=len(rows),
                page=1,
                page_size=limit,
                total_pages=1
            )
        finally:
            conn.close()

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
            offset = 0
            while True:
                q = f"{query} LIMIT {chunk_size} OFFSET {offset}"
                res = conn.run(q)
                if not res:
                    break
                col_names = [c["name"] for c in conn.columns]
                df = pd.DataFrame(res, columns=col_names)
                yield df
                offset += chunk_size
                if len(res) < chunk_size:
                    break
        finally:
            conn.close()

    def write_chunk(
        self,
        table_name: str,
        df: pd.DataFrame,
        mode: str = "append",
        schema_name: Optional[str] = "public"
    ) -> int:
        target_schema = schema_name or "public"
        conn = self._get_connection()
        try:
            # 1. Check if table exists; in replace mode drop and recreate so schema changes apply cleanly
            chk_sql = f"""
                SELECT 1 FROM information_schema.tables 
                WHERE table_schema = '{target_schema}' AND table_name = '{table_name}'
            """
            exists = bool(conn.run(chk_sql))
            if exists and mode == "replace":
                conn.run(f'DROP TABLE IF EXISTS "{target_schema}"."{table_name}"')
                exists = False

            if not exists and len(df.columns) > 0:
                col_defs = []
                for col in df.columns:
                    dtype = df[col].dtype
                    if pd.api.types.is_integer_dtype(dtype):
                        pg_type = "BIGINT"
                    elif pd.api.types.is_float_dtype(dtype):
                        pg_type = "DOUBLE PRECISION"
                    elif pd.api.types.is_datetime64_any_dtype(dtype):
                        pg_type = "TIMESTAMP"
                    elif pd.api.types.is_bool_dtype(dtype):
                        pg_type = "BOOLEAN"
                    else:
                        pg_type = "TEXT"
                    col_defs.append(f'"{col}" {pg_type}')
                create_sql = f'CREATE TABLE "{target_schema}"."{table_name}" ({", ".join(col_defs)})'
                conn.run(create_sql)

            if len(df) == 0:
                return 0

            # 2. Insert records using parameterized queries with native Python scalar conversion
            cols = list(df.columns)
            col_sql = ", ".join(f'"{c}"' for c in cols)
            placeholders = ", ".join(f":p{i}" for i in range(len(cols)))
            insert_sql = f'INSERT INTO "{target_schema}"."{table_name}" ({col_sql}) VALUES ({placeholders})'
            for _, row in df.iterrows():
                vals = self.row_to_native(row.tolist())
                params = {f"p{i}": v for i, v in enumerate(vals)}
                conn.run(insert_sql, **params)
            return len(df)
        finally:
            conn.close()
