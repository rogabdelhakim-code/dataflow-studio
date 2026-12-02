import time
from typing import List, Dict, Any, Optional, Iterator
import pandas as pd
import pymysql
import pymysql.cursors
from backend.app.connectors.base import BaseConnector
from backend.app.connectors.diagnostics import run_network_diagnostics, generate_troubleshooting_tips
from backend.app.models.connection import ConnectionConfig, DiagnosticCheck, DiagnosticResult
from backend.app.models.schema import (
    SchemaTree, TableMetadata, ColumnMetadata, ForeignKeyMetadata,
    IndexMetadata, TableDataPage, TableProfile, ColumnProfile
)
from backend.app.security import decrypt_secret

class MySQLConnector(BaseConnector):
    def _get_connection(self) -> pymysql.connections.Connection:
        password = decrypt_secret(self.config.password or "")
        return pymysql.connect(
            host=self.config.host or "localhost",
            port=self.config.port or 3306,
            user=self.config.username or "root",
            password=password,
            database=self.config.database,
            connect_timeout=10,
            cursorclass=pymysql.cursors.DictCursor,
            ssl={"ssl": {}} if self.config.ssl else None
        )

    def test_connection(self) -> DiagnosticResult:
        host = self.config.host or "localhost"
        port = self.config.port or 3306
        checks = run_network_diagnostics(host, port, timeout_sec=3.0)
        if any(c.status == "failed" for c in checks):
            return DiagnosticResult(
                success=False,
                connection_id=self.config.id,
                connection_name=self.config.name,
                connector_type="mysql",
                checks=checks,
                troubleshooting_tips=generate_troubleshooting_tips("mysql", checks, host, port)
            )

        t0 = time.time()
        try:
            conn = self._get_connection()
            latency = (time.time() - t0) * 1000
            checks.append(DiagnosticCheck(
                name="MySQL Authentication & Handshake",
                status="ok",
                latency_ms=round(latency, 2),
                message=f"Connected successfully as user '{self.config.username or 'root'}'",
                details=f"Handshake time: {round(latency, 2)}ms"
            ))

            t0 = time.time()
            with conn.cursor() as cursor:
                cursor.execute("SELECT VERSION()")
                version = cursor.fetchone()["VERSION()"]
                latency = (time.time() - t0) * 1000
                checks.append(DiagnosticCheck(
                    name="MySQL Catalog & Server Info",
                    status="ok",
                    latency_ms=round(latency, 2),
                    message=f"Database '{self.config.database}' verified (Server v{version})",
                    details=f"Query time: {round(latency, 2)}ms"
                ))
            conn.close()

            return DiagnosticResult(
                success=True,
                connection_id=self.config.id,
                connection_name=self.config.name,
                connector_type="mysql",
                checks=checks,
                troubleshooting_tips=["MySQL connection established and ready."]
            )
        except Exception as e:
            latency = (time.time() - t0) * 1000
            err_msg = str(e)
            checks.append(DiagnosticCheck(
                name="MySQL Authentication",
                status="failed",
                latency_ms=round(latency, 2),
                message=f"Connection failed: {err_msg}",
                details=err_msg
            ))
            return DiagnosticResult(
                success=False,
                connection_id=self.config.id,
                connection_name=self.config.name,
                connector_type="mysql",
                checks=checks,
                troubleshooting_tips=generate_troubleshooting_tips("mysql", checks, host, port)
            )

    def inspect_schema(self) -> SchemaTree:
        """
        Single-connection bulk schema discovery for fast inspection over both
        local and remote MySQL / MariaDB servers.
        """
        tables: List[TableMetadata] = []
        table_lookup: Dict[str, TableMetadata] = {}
        db_name = self.config.database
        conn = self._get_connection()
        try:
            with conn.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT TABLE_NAME, TABLE_TYPE, COALESCE(TABLE_ROWS, 0) AS est_rows
                    FROM information_schema.TABLES
                    WHERE TABLE_SCHEMA = %s
                    ORDER BY TABLE_NAME
                    """,
                    (db_name,)
                )
                for row in cursor.fetchall():
                    t_name = row["TABLE_NAME"]
                    meta = TableMetadata(
                        name=t_name,
                        schema_name=db_name or "default",
                        table_type=row["TABLE_TYPE"],
                        row_count=int(row["est_rows"] or 0),
                        columns=[],
                        primary_keys=[],
                        foreign_keys=[],
                        indexes=[]
                    )
                    tables.append(meta)
                    table_lookup[t_name] = meta

                if table_lookup:
                    cursor.execute(
                        """
                        SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE, IS_NULLABLE,
                               COLUMN_DEFAULT, COLUMN_KEY, CHARACTER_MAXIMUM_LENGTH
                        FROM information_schema.COLUMNS
                        WHERE TABLE_SCHEMA = %s
                        ORDER BY TABLE_NAME, ORDINAL_POSITION
                        """,
                        (db_name,)
                    )
                    for c in cursor.fetchall():
                        meta = table_lookup.get(c["TABLE_NAME"])
                        if meta is not None:
                            is_pk = (c["COLUMN_KEY"] == "PRI")
                            if is_pk:
                                meta.primary_keys.append(c["COLUMN_NAME"])
                            meta.columns.append(ColumnMetadata(
                                name=c["COLUMN_NAME"],
                                data_type=c["DATA_TYPE"],
                                nullable=(c["IS_NULLABLE"] == "YES"),
                                default_value=str(c["COLUMN_DEFAULT"]) if c["COLUMN_DEFAULT"] is not None else None,
                                primary_key=is_pk,
                                character_maximum_length=c["CHARACTER_MAXIMUM_LENGTH"]
                            ))

                    cursor.execute(
                        """
                        SELECT TABLE_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME,
                               REFERENCED_COLUMN_NAME, CONSTRAINT_NAME
                        FROM information_schema.KEY_COLUMN_USAGE
                        WHERE TABLE_SCHEMA = %s AND REFERENCED_TABLE_NAME IS NOT NULL
                        """,
                        (db_name,)
                    )
                    for f in cursor.fetchall():
                        meta = table_lookup.get(f["TABLE_NAME"])
                        if meta is not None:
                            meta.foreign_keys.append(ForeignKeyMetadata(
                                constrained_column=f["COLUMN_NAME"],
                                referred_table=f["REFERENCED_TABLE_NAME"],
                                referred_column=f["REFERENCED_COLUMN_NAME"],
                                constraint_name=f["CONSTRAINT_NAME"]
                            ))
        finally:
            conn.close()

        return SchemaTree(
            connection_id=self.config.id,
            connection_name=self.config.name,
            connector_type="mysql",
            database_name=db_name or "mysql",
            schemas={db_name or "default": tables}
        )

    def get_tables(self, schema_name: Optional[str] = None) -> List[str]:
        conn = self._get_connection()
        try:
            with conn.cursor() as cursor:
                cursor.execute("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = %s ORDER BY TABLE_NAME", (self.config.database,))
                return [r["TABLE_NAME"] for r in cursor.fetchall()]
        finally:
            conn.close()

    def get_table_metadata(self, table_name: str, schema_name: Optional[str] = None) -> TableMetadata:
        columns: List[ColumnMetadata] = []
        pks: List[str] = []
        fks: List[ForeignKeyMetadata] = []
        indexes: List[IndexMetadata] = []
        row_count = 0

        conn = self._get_connection()
        try:
            with conn.cursor() as cursor:
                # Row count
                try:
                    cursor.execute(f"SELECT COUNT(*) as cnt FROM `{table_name}`")
                    row_count = cursor.fetchone()["cnt"]
                except Exception:
                    row_count = 0

                # Columns
                col_sql = """
                    SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE, COLUMN_DEFAULT, COLUMN_KEY, CHARACTER_MAXIMUM_LENGTH
                    FROM information_schema.COLUMNS
                    WHERE TABLE_SCHEMA = %s AND TABLE_NAME = %s
                    ORDER BY ORDINAL_POSITION
                """
                cursor.execute(col_sql, (self.config.database, table_name))
                for c in cursor.fetchall():
                    is_pk = (c["COLUMN_KEY"] == "PRI")
                    if is_pk:
                        pks.append(c["COLUMN_NAME"])
                    columns.append(ColumnMetadata(
                        name=c["COLUMN_NAME"],
                        data_type=c["DATA_TYPE"],
                        nullable=(c["IS_NULLABLE"] == "YES"),
                        primary_key=is_pk,
                        default_value=str(c["COLUMN_DEFAULT"]) if c["COLUMN_DEFAULT"] is not None else None,
                        character_maximum_length=c["CHARACTER_MAXIMUM_LENGTH"]
                    ))

                # Foreign keys
                fk_sql = """
                    SELECT COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME, CONSTRAINT_NAME
                    FROM information_schema.KEY_COLUMN_USAGE
                    WHERE TABLE_SCHEMA = %s AND TABLE_NAME = %s AND REFERENCED_TABLE_NAME IS NOT NULL
                """
                cursor.execute(fk_sql, (self.config.database, table_name))
                for fk in cursor.fetchall():
                    fks.append(ForeignKeyMetadata(
                        constrained_column=fk["COLUMN_NAME"],
                        referred_table=fk["REFERENCED_TABLE_NAME"],
                        referred_column=fk["REFERENCED_COLUMN_NAME"],
                        constraint_name=fk["CONSTRAINT_NAME"]
                    ))
        finally:
            conn.close()

        return TableMetadata(
            name=table_name,
            schema_name=self.config.database,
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
                    where_clauses.append(f"`{col}` LIKE %s")
                    params.append(f"%{val}%")

        where_sql = f" WHERE {' AND '.join(where_clauses)}" if where_clauses else ""
        order_sql = ""
        if sort_by:
            dir_str = "DESC" if sort_desc else "ASC"
            order_sql = f" ORDER BY `{sort_by}` {dir_str}"

        conn = self._get_connection()
        try:
            with conn.cursor() as cursor:
                cursor.execute(f"SELECT COUNT(*) as cnt FROM `{table_name}`{where_sql}", params)
                total_rows = cursor.fetchone()["cnt"]

                q = f"SELECT * FROM `{table_name}`{where_sql}{order_sql} LIMIT %s OFFSET %s"
                cursor.execute(q, params + [page_size, offset])
                rows = cursor.fetchall()
                col_names = [d[0] for d in cursor.description] if cursor.description else []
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

    def profile_table(self, table_name: str, schema_name: Optional[str] = None, max_sample_rows: int = 10000) -> TableProfile:
        page = self.fetch_page(table_name, page=1, page_size=max_sample_rows)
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
            with conn.cursor() as cursor:
                cursor.execute(sql)
                if not cursor.description:
                    conn.commit()
                    return TableDataPage(
                        columns=["status", "rows_affected"],
                        column_types={"status": "TEXT", "rows_affected": "INTEGER"},
                        rows=[{"status": "Statement executed successfully", "rows_affected": max(0, cursor.rowcount)}],
                        total_rows=1,
                        page=1,
                        page_size=limit,
                        total_pages=1
                    )
                rows = cursor.fetchmany(limit)
                col_names = [d[0] for d in cursor.description]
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
        cols_sql = ", ".join(f"`{c}`" for c in columns) if columns else "*"
        where_sql = f" WHERE {where_clause}" if where_clause else ""
        query = f"SELECT {cols_sql} FROM `{table_name}`{where_sql}"
        conn = self._get_connection()
        try:
            offset = 0
            with conn.cursor() as cursor:
                while True:
                    cursor.execute(f"{query} LIMIT {chunk_size} OFFSET {offset}")
                    rows = cursor.fetchall()
                    if not rows:
                        break
                    df = pd.DataFrame(rows)
                    yield df
                    offset += chunk_size
                    if len(rows) < chunk_size:
                        break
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
            with conn.cursor() as cursor:
                # 1. Check if table exists; in replace mode drop and recreate so schema changes apply cleanly
                cursor.execute(
                    "SELECT 1 FROM information_schema.tables WHERE table_schema = %s AND table_name = %s",
                    (self.config.database, table_name)
                )
                exists = bool(cursor.fetchone())
                if exists and mode == "replace":
                    cursor.execute(f"DROP TABLE IF EXISTS `{table_name}`")
                    exists = False

                if not exists and len(df.columns) > 0:
                    col_defs = []
                    for col in df.columns:
                        dtype = df[col].dtype
                        if pd.api.types.is_integer_dtype(dtype):
                            my_type = "BIGINT"
                        elif pd.api.types.is_float_dtype(dtype):
                            my_type = "DOUBLE"
                        elif pd.api.types.is_datetime64_any_dtype(dtype):
                            my_type = "DATETIME"
                        elif pd.api.types.is_bool_dtype(dtype):
                            my_type = "TINYINT(1)"
                        else:
                            my_type = "TEXT"
                        col_defs.append(f"`{col}` {my_type}")
                    create_sql = f"CREATE TABLE `{table_name}` ({', '.join(col_defs)})"
                    cursor.execute(create_sql)

                if len(df) == 0:
                    conn.commit()
                    return 0

                # 2. Batch insert records with native Python scalar conversion
                cols = list(df.columns)
                col_sql = ", ".join(f"`{c}`" for c in cols)
                placeholders = ", ".join(["%s"] * len(cols))
                insert_sql = f"INSERT INTO `{table_name}` ({col_sql}) VALUES ({placeholders})"
                batch = []
                for _, row in df.iterrows():
                    batch.append(self.row_to_native(row.tolist()))
                    if len(batch) >= 500:
                        cursor.executemany(insert_sql, batch)
                        batch.clear()
                if batch:
                    cursor.executemany(insert_sql, batch)
            conn.commit()
            return len(df)
        finally:
            conn.close()
