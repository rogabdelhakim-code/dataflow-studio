import os
import json
import time
from typing import List, Dict, Any, Optional, Iterator
import pandas as pd
from backend.app.connectors.base import BaseConnector
from backend.app.models.connection import ConnectionConfig, DiagnosticCheck, DiagnosticResult
from backend.app.models.schema import (
    SchemaTree, TableMetadata, ColumnMetadata, TableDataPage, TableProfile, ColumnProfile
)

class FileConnector(BaseConnector):
    def _get_path(self) -> str:
        path = self.config.file_path or self.config.database
        if not path:
            raise ValueError("File connector requires 'file_path' or 'database' specifying the file path.")
        return os.path.abspath(path)

    def _get_ext(self) -> str:
        return os.path.splitext(self._get_path())[1].lower()

    def test_connection(self) -> DiagnosticResult:
        checks: List[DiagnosticCheck] = []
        path = ""
        try:
            path = self._get_path()
            t0 = time.time()
            if not os.path.exists(path):
                checks.append(DiagnosticCheck(
                    name="File Existence",
                    status="failed",
                    message=f"File not found: {path}",
                    details="Verify that the file path is correct and accessible."
                ))
                return DiagnosticResult(
                    success=False,
                    connection_id=self.config.id,
                    connection_name=self.config.name,
                    connector_type=self.config.connector_type,
                    checks=checks,
                    troubleshooting_tips=[f"File '{path}' does not exist on disk."]
                )

            size_bytes = os.path.getsize(path)
            latency = (time.time() - t0) * 1000
            checks.append(DiagnosticCheck(
                name="File Access & Size",
                status="ok",
                latency_ms=round(latency, 2),
                message=f"File accessible ({round(size_bytes / 1024, 1)} KB)",
                details=f"Path: {path}"
            ))

            # Format parse test
            t0 = time.time()
            ext = self._get_ext()
            sheets_or_format = ext
            if ext in [".xlsx", ".xls"]:
                xl = pd.ExcelFile(path)
                sheets_or_format = f"Excel Workbook ({len(xl.sheet_names)} sheets: {', '.join(xl.sheet_names)})"
            elif ext in [".csv", ".txt", ".tsv"]:
                df_test = self._read_dataframe(max_rows=5)
                sheets_or_format = f"Delimited text ({len(df_test.columns)} columns detected)"
            elif ext == ".json":
                df_test = self._read_dataframe(max_rows=5)
                sheets_or_format = f"JSON dataset ({len(df_test.columns)} fields detected)"

            latency = (time.time() - t0) * 1000
            checks.append(DiagnosticCheck(
                name="Format Validation & Parsing",
                status="ok",
                latency_ms=round(latency, 2),
                message=f"Format verified: {sheets_or_format}",
                details=f"Parsed in {round(latency, 2)}ms"
            ))

            return DiagnosticResult(
                success=True,
                connection_id=self.config.id,
                connection_name=self.config.name,
                connector_type=self.config.connector_type,
                checks=checks,
                troubleshooting_tips=["File is valid and ready for exploration."]
            )
        except Exception as e:
            checks.append(DiagnosticCheck(
                name="Parsing Error",
                status="failed",
                message=f"Failed to parse file: {str(e)}",
                details=str(e)
            ))
            return DiagnosticResult(
                success=False,
                connection_id=self.config.id,
                connection_name=self.config.name,
                connector_type=self.config.connector_type,
                checks=checks,
                troubleshooting_tips=[f"Check file encoding (prefer UTF-8) or workbook corruption.", str(e)]
            )

    def _read_dataframe(self, sheet_name: Optional[str] = None, max_rows: Optional[int] = None) -> pd.DataFrame:
        path = self._get_path()
        ext = self._get_ext()

        if ext in [".xlsx", ".xls"]:
            if sheet_name:
                return pd.read_excel(path, sheet_name=sheet_name, nrows=max_rows)
            return pd.read_excel(path, nrows=max_rows)

        if ext in [".csv", ".tsv", ".txt"]:
            delimiter = self.config.options.get("delimiter")
            if not delimiter:
                if ext == ".tsv":
                    delimiter = "\t"
                else:
                    # Sniff delimiter from first line
                    try:
                        with open(path, "r", encoding="utf-8", errors="ignore") as f:
                            sample = f.readline()
                            if ";" in sample and sample.count(";") > sample.count(","):
                                delimiter = ";"
                            elif "\t" in sample:
                                delimiter = "\t"
                            elif "|" in sample:
                                delimiter = "|"
                            else:
                                delimiter = ","
                    except Exception:
                        delimiter = ","

            encoding = self.config.options.get("encoding", "utf-8")
            try:
                return pd.read_csv(path, sep=delimiter, nrows=max_rows, encoding=encoding)
            except UnicodeDecodeError:
                return pd.read_csv(path, sep=delimiter, nrows=max_rows, encoding="latin1")

        if ext == ".json":
            try:
                with open(path, "r", encoding="utf-8") as f:
                    data = json.load(f)
                if isinstance(data, list):
                    df = pd.json_normalize(data)
                elif isinstance(data, dict):
                    df = pd.json_normalize([data])
                else:
                    df = pd.read_json(path)
                if max_rows and len(df) > max_rows:
                    return df.head(max_rows)
                return df
            except Exception:
                try:
                    return pd.read_json(path, lines=True, nrows=max_rows)
                except Exception:
                    df = pd.read_json(path)
                    if max_rows and len(df) > max_rows:
                        return df.head(max_rows)
                    return df

        raise ValueError(f"Unsupported file format: {ext}")

    def inspect_schema(self) -> SchemaTree:
        path = self._get_path()
        ext = self._get_ext()
        tables: List[TableMetadata] = []

        if ext in [".xlsx", ".xls"]:
            xl = pd.ExcelFile(path)
            for sheet in xl.sheet_names:
                df_sample = self._read_dataframe(sheet_name=sheet, max_rows=100)
                cols = [
                    ColumnMetadata(name=str(col), data_type=str(df_sample[col].dtype), nullable=True)
                    for col in df_sample.columns
                ]
                tables.append(TableMetadata(
                    name=sheet,
                    table_type="EXCEL_SHEET",
                    row_count=len(df_sample),
                    columns=cols
                ))
        else:
            table_name = os.path.splitext(os.path.basename(path))[0]
            df_sample = self._read_dataframe(max_rows=100)
            cols = [
                ColumnMetadata(name=str(col), data_type=str(df_sample[col].dtype), nullable=True)
                for col in df_sample.columns
            ]
            tables.append(TableMetadata(
                name=table_name,
                table_type="FILE",
                row_count=len(df_sample),
                columns=cols
            ))

        return SchemaTree(
            connection_id=self.config.id,
            connection_name=self.config.name,
            connector_type=self.config.connector_type,
            database_name=os.path.basename(path),
            schemas={"default": tables}
        )

    def get_tables(self, schema_name: Optional[str] = None) -> List[str]:
        path = self._get_path()
        ext = self._get_ext()
        if ext in [".xlsx", ".xls"]:
            xl = pd.ExcelFile(path)
            return xl.sheet_names
        return [os.path.splitext(os.path.basename(path))[0]]

    def get_table_metadata(self, table_name: str, schema_name: Optional[str] = None) -> TableMetadata:
        ext = self._get_ext()
        sheet = table_name if ext in [".xlsx", ".xls"] else None
        df = self._read_dataframe(sheet_name=sheet, max_rows=500)
        cols = [
            ColumnMetadata(name=str(c), data_type=str(df[c].dtype), nullable=bool(df[c].isna().any()))
            for c in df.columns
        ]
        return TableMetadata(
            name=table_name,
            table_type="EXCEL_SHEET" if ext in [".xlsx", ".xls"] else "FILE",
            row_count=len(df),
            columns=cols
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
        ext = self._get_ext()
        sheet = table_name if ext in [".xlsx", ".xls"] else None
        df = self._read_dataframe(sheet_name=sheet)

        if filters:
            for col, val in filters.items():
                if col in df.columns and val is not None and str(val).strip():
                    df = df[df[col].astype(str).str.contains(str(val), case=False, na=False)]

        if sort_by and sort_by in df.columns:
            df = df.sort_values(by=sort_by, ascending=not sort_desc)

        total_rows = len(df)
        start_idx = (page - 1) * page_size
        end_idx = start_idx + page_size
        paged_df = df.iloc[start_idx:end_idx].fillna("")

        rows = paged_df.to_dict(orient="records")
        col_types = {str(c): str(df[c].dtype) for c in df.columns}
        total_pages = (total_rows + page_size - 1) // page_size if page_size > 0 else 1

        return TableDataPage(
            columns=[str(c) for c in df.columns],
            column_types=col_types,
            rows=rows,
            total_rows=total_rows,
            page=page,
            page_size=page_size,
            total_pages=total_pages
        )

    def profile_table(self, table_name: str, schema_name: Optional[str] = None, max_sample_rows: int = 10000) -> TableProfile:
        ext = self._get_ext()
        sheet = table_name if ext in [".xlsx", ".xls"] else None
        df = self._read_dataframe(sheet_name=sheet, max_rows=max_sample_rows)
        total_rows = len(df)
        total_cols = len(df.columns)

        col_profiles: List[ColumnProfile] = []
        null_counts_total = 0

        for col in df.columns:
            s = df[col]
            null_count = int(s.isna().sum())
            null_counts_total += null_count
            null_pct = round((null_count / total_rows) * 100, 2) if total_rows > 0 else 0
            unique_count = int(s.nunique(dropna=False))
            unique_pct = round((unique_count / total_rows) * 100, 2) if total_rows > 0 else 0

            min_val, max_val, avg_val = None, None, None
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
                column_name=str(col),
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

        dup_count = int(df.duplicated().sum()) if total_rows > 0 else 0
        dup_pct = round((dup_count / total_rows) * 100, 2) if total_rows > 0 else 0
        avg_null_pct = (null_counts_total / (total_rows * total_cols)) * 100 if (total_rows * total_cols) > 0 else 0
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
        # For files, load into temporary in-memory sqlite to query with SQL!
        import sqlite3
        df = self._read_dataframe()
        conn = sqlite3.connect(":memory:")
        table_name = os.path.splitext(os.path.basename(self._get_path()))[0]
        df.to_sql(table_name, conn, index=False)
        cursor = conn.cursor()
        cursor.execute(sql)
        cols = [d[0] for d in cursor.description] if cursor.description else []
        rows = [dict(zip(cols, r)) for r in cursor.fetchmany(limit)]
        conn.close()
        return TableDataPage(
            columns=cols,
            column_types={c: "ANY" for c in cols},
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
        df = self._read_dataframe()
        if columns:
            df = df[[c for c in columns if c in df.columns]]
        for i in range(0, len(df), chunk_size):
            yield df.iloc[i:i + chunk_size]

    def write_chunk(
        self,
        table_name: str,
        df: pd.DataFrame,
        mode: str = "append",
        schema_name: Optional[str] = None
    ) -> int:
        path = self._get_path()
        ext = self._get_ext()
        if ext == ".csv":
            header = not os.path.exists(path) or mode == "replace"
            write_mode = "w" if mode == "replace" else "a"
            df.to_csv(path, mode=write_mode, header=header, index=False)
            return len(df)
        elif ext in [".xlsx", ".xls"]:
            df.to_excel(path, index=False)
            return len(df)
        elif ext == ".json":
            df.to_json(path, orient="records", indent=2)
            return len(df)
        raise ValueError(f"Unsupported write format: {ext}")
