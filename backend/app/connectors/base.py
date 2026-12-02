from abc import ABC, abstractmethod
from typing import List, Dict, Any, Optional, Iterator
import pandas as pd
from backend.app.models.connection import ConnectionConfig, DiagnosticResult
from backend.app.models.schema import SchemaTree, TableMetadata, TableDataPage, TableProfile

class BaseConnector(ABC):
    def __init__(self, config: ConnectionConfig):
        self.config = config

    @staticmethod
    def to_native_scalar(value: Any) -> Any:
        """Convert pandas/numpy values into native Python types safe for SQL drivers."""
        if pd.isna(value):
            return None
        if hasattr(value, "to_pydatetime"):
            return value.to_pydatetime()
        if hasattr(value, "item"):
            return value.item()
        return value

    @classmethod
    def row_to_native(cls, values: List[Any]) -> List[Any]:
        return [cls.to_native_scalar(v) for v in values]

    @abstractmethod
    def test_connection(self) -> DiagnosticResult:
        pass

    @abstractmethod
    def inspect_schema(self) -> SchemaTree:
        pass

    @abstractmethod
    def get_tables(self, schema_name: Optional[str] = None) -> List[str]:
        pass

    @abstractmethod
    def get_table_metadata(self, table_name: str, schema_name: Optional[str] = None) -> TableMetadata:
        pass

    @abstractmethod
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
        pass

    @abstractmethod
    def profile_table(self, table_name: str, schema_name: Optional[str] = None, max_sample_rows: int = 10000) -> TableProfile:
        pass

    @abstractmethod
    def execute_query(self, sql: str, limit: int = 1000) -> TableDataPage:
        pass

    @abstractmethod
    def read_chunks(
        self,
        table_name: str,
        chunk_size: int = 5000,
        columns: Optional[List[str]] = None,
        where_clause: Optional[str] = None
    ) -> Iterator[pd.DataFrame]:
        pass

    @abstractmethod
    def write_chunk(
        self,
        table_name: str,
        df: pd.DataFrame,
        mode: str = "append",  # append, replace, fail
        schema_name: Optional[str] = None
    ) -> int:
        pass
