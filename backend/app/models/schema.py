from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field

class ColumnMetadata(BaseModel):
    name: str
    data_type: str
    nullable: bool = True
    primary_key: bool = False
    default_value: Optional[str] = None
    character_maximum_length: Optional[int] = None
    numeric_precision: Optional[int] = None
    numeric_scale: Optional[int] = None
    comment: Optional[str] = None

class ForeignKeyMetadata(BaseModel):
    constrained_column: str
    referred_table: str
    referred_column: str
    constraint_name: Optional[str] = None

class IndexMetadata(BaseModel):
    name: str
    columns: List[str]
    unique: bool = False

class TableMetadata(BaseModel):
    name: str
    schema_name: Optional[str] = None
    table_type: str = "TABLE"  # TABLE, VIEW
    row_count: Optional[int] = None
    columns: List[ColumnMetadata] = Field(default_factory=list)
    primary_keys: List[str] = Field(default_factory=list)
    foreign_keys: List[ForeignKeyMetadata] = Field(default_factory=list)
    indexes: List[IndexMetadata] = Field(default_factory=list)
    comment: Optional[str] = None

class SchemaTree(BaseModel):
    connection_id: str
    connection_name: str
    connector_type: str
    database_name: str
    schemas: Dict[str, List[TableMetadata]]  # schema_name -> [tables]

class ColumnProfile(BaseModel):
    column_name: str
    data_type: str
    total_count: int
    null_count: int
    null_percentage: float
    unique_count: int
    unique_percentage: float
    min_value: Optional[Any] = None
    max_value: Optional[Any] = None
    avg_value: Optional[float] = None
    sample_values: List[Any] = Field(default_factory=list)

class TableProfile(BaseModel):
    table_name: str
    total_rows: int
    total_columns: int
    column_profiles: List[ColumnProfile]
    duplicate_rows_count: int = 0
    duplicate_percentage: float = 0.0
    quality_score: float = 100.0

class TableDataPage(BaseModel):
    columns: List[str]
    column_types: Dict[str, str]
    rows: List[Dict[str, Any]]
    total_rows: int
    page: int
    page_size: int
    total_pages: int
