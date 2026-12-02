import time
from typing import List, Dict, Any, Optional, Iterator
import pandas as pd
import pymongo
from backend.app.connectors.base import BaseConnector
from backend.app.connectors.diagnostics import run_network_diagnostics, generate_troubleshooting_tips
from backend.app.models.connection import ConnectionConfig, DiagnosticCheck, DiagnosticResult
from backend.app.models.schema import (
    SchemaTree, TableMetadata, ColumnMetadata, TableDataPage, TableProfile, ColumnProfile
)
from backend.app.security import decrypt_secret

class MongoDBConnector(BaseConnector):
    def _get_client(self) -> pymongo.MongoClient:
        password = decrypt_secret(self.config.password or "")
        host = self.config.host or "localhost"
        port = self.config.port or 27017
        username = self.config.username
        auth_str = ""
        if username and password:
            auth_str = f"{username}:{password}@"
        uri = f"mongodb://{auth_str}{host}:{port}/"
        if self.config.options.get("uri"):
            uri = self.config.options["uri"]
        kwargs: Dict[str, Any] = {"serverSelectionTimeoutMS": 3000}
        if self.config.ssl:
            kwargs["tls"] = True
            if self.config.options.get("tlsAllowInvalidCertificates"):
                kwargs["tlsAllowInvalidCertificates"] = True
        return pymongo.MongoClient(uri, **kwargs)

    def test_connection(self) -> DiagnosticResult:
        host = self.config.host or "localhost"
        port = self.config.port or 27017
        checks = run_network_diagnostics(host, port, timeout_sec=3.0)
        if any(c.status == "failed" for c in checks):
            return DiagnosticResult(
                success=False,
                connection_id=self.config.id,
                connection_name=self.config.name,
                connector_type="mongodb",
                checks=checks,
                troubleshooting_tips=generate_troubleshooting_tips("mongodb", checks, host, port)
            )

        t0 = time.time()
        try:
            client = self._get_client()
            client.admin.command("ping")
            latency = (time.time() - t0) * 1000
            checks.append(DiagnosticCheck(
                name="MongoDB Ping & Authentication",
                status="ok",
                latency_ms=round(latency, 2),
                message="MongoDB cluster responded to ping command.",
                details=f"Roundtrip latency: {round(latency, 2)}ms"
            ))

            db_name = self.config.database or "test"
            db = client[db_name]
            colls = db.list_collection_names()
            checks.append(DiagnosticCheck(
                name="MongoDB Database Catalog",
                status="ok",
                latency_ms=round(latency, 2),
                message=f"Database '{db_name}' verified ({len(colls)} collections found)",
                details=f"Collections: {', '.join(colls[:5])}"
            ))
            client.close()

            return DiagnosticResult(
                success=True,
                connection_id=self.config.id,
                connection_name=self.config.name,
                connector_type="mongodb",
                checks=checks,
                troubleshooting_tips=["MongoDB connection established and ready."]
            )
        except Exception as e:
            latency = (time.time() - t0) * 1000
            err_msg = str(e)
            checks.append(DiagnosticCheck(
                name="MongoDB Handshake Error",
                status="failed",
                latency_ms=round(latency, 2),
                message=f"Failed to connect: {err_msg}",
                details=err_msg
            ))
            return DiagnosticResult(
                success=False,
                connection_id=self.config.id,
                connection_name=self.config.name,
                connector_type="mongodb",
                checks=checks,
                troubleshooting_tips=generate_troubleshooting_tips("mongodb", checks, host, port)
            )

    def inspect_schema(self) -> SchemaTree:
        tables: List[TableMetadata] = []
        client = self._get_client()
        try:
            db_name = self.config.database or "test"
            db = client[db_name]
            for coll_name in db.list_collection_names():
                meta = self.get_table_metadata(coll_name)
                tables.append(meta)
        finally:
            client.close()

        return SchemaTree(
            connection_id=self.config.id,
            connection_name=self.config.name,
            connector_type="mongodb",
            database_name=self.config.database or "test",
            schemas={self.config.database or "default": tables}
        )

    def get_tables(self, schema_name: Optional[str] = None) -> List[str]:
        client = self._get_client()
        try:
            db_name = self.config.database or "test"
            return client[db_name].list_collection_names()
        finally:
            client.close()

    def get_table_metadata(self, table_name: str, schema_name: Optional[str] = None) -> TableMetadata:
        client = self._get_client()
        columns: List[ColumnMetadata] = []
        row_count = 0
        try:
            db = client[self.config.database or "test"]
            coll = db[table_name]
            row_count = coll.estimated_document_count()
            # Sample up to 50 documents to infer schema fields
            fields: Dict[str, str] = {}
            for doc in coll.find().limit(50):
                for k, v in doc.items():
                    if k not in fields:
                        fields[k] = type(v).__name__

            for k, dtype in fields.items():
                columns.append(ColumnMetadata(
                    name=k,
                    data_type=dtype,
                    primary_key=(k == "_id"),
                    nullable=(k != "_id")
                ))
        finally:
            client.close()

        return TableMetadata(
            name=table_name,
            table_type="COLLECTION",
            row_count=row_count,
            columns=columns,
            primary_keys=["_id"]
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
        client = self._get_client()
        try:
            db = client[self.config.database or "test"]
            coll = db[table_name]
            query = {}
            if filters:
                for k, v in filters.items():
                    if v is not None and str(v).strip():
                        query[k] = {"$regex": str(v), "$options": "i"}

            total_rows = coll.count_documents(query)
            cursor = coll.find(query)
            if sort_by:
                cursor = cursor.sort(sort_by, pymongo.DESCENDING if sort_desc else pymongo.ASCENDING)
            skip_count = (page - 1) * page_size
            docs = list(cursor.skip(skip_count).limit(page_size))
            rows = []
            col_set = set()
            for d in docs:
                row = {}
                for k, v in d.items():
                    row[k] = str(v)
                    col_set.add(k)
                rows.append(row)
            col_list = list(col_set)
        finally:
            client.close()

        total_pages = (total_rows + page_size - 1) // page_size if page_size > 0 else 1
        return TableDataPage(
            columns=col_list,
            column_types={c: "STRING" for c in col_list},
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
        for col in df.columns:
            s = df[col]
            null_count = int(s.isna().sum())
            null_pct = round((null_count / total_rows) * 100, 2)
            unique_count = int(s.nunique())
            unique_pct = round((unique_count / total_rows) * 100, 2)
            col_profiles.append(ColumnProfile(
                column_name=col,
                data_type="STRING",
                total_count=total_rows,
                null_count=null_count,
                null_percentage=null_pct,
                unique_count=unique_count,
                unique_percentage=unique_pct,
                sample_values=[str(v) for v in s.dropna().head(5).tolist()]
            ))
        return TableProfile(
            table_name=table_name,
            total_rows=total_rows,
            total_columns=total_cols,
            column_profiles=col_profiles,
            quality_score=95.0
        )

    def execute_query(self, sql: str, limit: int = 1000) -> TableDataPage:
        raise NotImplementedError("Raw SQL is not directly supported on MongoDB. Use Collection queries.")

    def read_chunks(
        self,
        table_name: str,
        chunk_size: int = 5000,
        columns: Optional[List[str]] = None,
        where_clause: Optional[str] = None
    ) -> Iterator[pd.DataFrame]:
        import json
        client = self._get_client()
        try:
            db = client[self.config.database or "test"]
            coll = db[table_name]
            cursor = coll.find()
            batch = []
            for doc in cursor:
                clean_doc = {}
                for k, v in doc.items():
                    if k == "_id":
                        clean_doc["_id"] = str(v)
                    elif isinstance(v, (dict, list)):
                        # Preserve nested objects and arrays as valid JSON strings
                        clean_doc[k] = json.dumps(v, default=str)
                    elif pd.isna(v) or v is None:
                        clean_doc[k] = None
                    else:
                        clean_doc[k] = v
                batch.append(clean_doc)
                if len(batch) >= chunk_size:
                    yield pd.DataFrame(batch)
                    batch = []
            if batch:
                yield pd.DataFrame(batch)
        finally:
            client.close()

    def write_chunk(
        self,
        table_name: str,
        df: pd.DataFrame,
        mode: str = "append",
        schema_name: Optional[str] = None
    ) -> int:
        client = self._get_client()
        try:
            db = client[self.config.database or "test"]
            coll = db[table_name]
            records = df.to_dict(orient="records")
            if records:
                coll.insert_many(records)
            return len(records)
        finally:
            client.close()
