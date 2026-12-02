"""
Database-Aware SQL Pushdown Engine for DataFlow Studio.
Generates dialect-optimized SQL aggregation queries to push group-by,
metrics calculations, and filtering down into PostgreSQL, MySQL, and SQLite.
Prevents loading millions of rows into Python memory or the browser.
"""
from typing import Dict, Any, List, Optional
import time
from backend.app.database.meta_db import get_connection
from backend.app.connectors.registry import get_connector

DIALECT_ESCAPE = {
    "postgresql": ('"', '"'),
    "mysql": ('`', '`'),
    "sqlite": ('"', '"')
}

DIALECT_DATE_TRUNC = {
    "postgresql": {
        "day": "DATE_TRUNC('day', {col})",
        "week": "DATE_TRUNC('week', {col})",
        "month": "DATE_TRUNC('month', {col})",
        "year": "DATE_TRUNC('year', {col})"
    },
    "mysql": {
        "day": "DATE({col})",
        "week": "STR_TO_DATE(CONCAT(YEARWEEK({col}), ' Sunday'), '%%X%%V %%W')",
        "month": "DATE_FORMAT({col}, '%%Y-%%m-01')",
        "year": "DATE_FORMAT({col}, '%%Y-01-01')"
    },
    "sqlite": {
        "day": "strftime('%%Y-%%m-%%d', {col})",
        "week": "strftime('%%Y-%%W', {col})",
        "month": "strftime('%%Y-%%m-01', {col})",
        "year": "strftime('%%Y-01-01', {col})"
    }
}

class SQLPushdownEngine:
    @classmethod
    def generate_analytical_sql(
        cls,
        connector_type: str,
        table_name: str,
        dimensions: List[Dict[str, Any]],
        measures: List[Dict[str, Any]],
        filters: Optional[List[Dict[str, Any]]] = None,
        sort_by: Optional[str] = None,
        sort_desc: bool = True,
        limit: int = 500
    ) -> str:
        q_l, q_r = DIALECT_ESCAPE.get(connector_type.lower(), ('"', '"'))
        table_escaped = f"{q_l}{table_name}{q_r}"

        # 1. SELECT items
        select_items = []
        group_by_items = []

        # Dimensions (can include date truncation or raw columns)
        for dim in dimensions:
            col = dim.get("column")
            alias = dim.get("alias") or col
            time_grain = dim.get("timeGrain")  # day, week, month, year

            if time_grain and connector_type.lower() in DIALECT_DATE_TRUNC:
                pattern = DIALECT_DATE_TRUNC[connector_type.lower()].get(time_grain, "{col}")
                expr = pattern.format(col=f"{q_l}{col}{q_r}")
                select_items.append(f"{expr} AS {q_l}{alias}{q_r}")
                group_by_items.append(expr)
            else:
                select_items.append(f"{q_l}{col}{q_r} AS {q_l}{alias}{q_r}")
                group_by_items.append(f"{q_l}{col}{q_r}")

        # Measures (aggregations: sum, avg, count, min, max)
        for m in measures:
            col = m.get("column", "*")
            agg = m.get("aggregation", "COUNT").upper()
            alias = m.get("alias") or f"{agg.lower()}_{col}"
            
            if agg == "COUNT_DISTINCT":
                expr = f"COUNT(DISTINCT {q_l}{col}{q_r})"
            elif col == "*" or (agg == "COUNT" and col in ("", "*", None)):
                expr = "COUNT(*)"
            elif agg == "COUNT":
                expr = f"COUNT({q_l}{col}{q_r})"
            else:
                expr = f"{agg}({q_l}{col}{q_r})"

            select_items.append(f"{expr} AS {q_l}{alias}{q_r}")

        # 2. WHERE clauses
        where_clauses = []
        if filters:
            for f in filters:
                col = f.get("column")
                op = f.get("operator", "=")
                val = f.get("value")
                if col and val is not None and str(val).strip():
                    raw_val = str(val).strip()
                    clean_val = raw_val.replace("'", "''")
                    if op == "=":
                        where_clauses.append(f"{q_l}{col}{q_r} = '{clean_val}'")
                    elif op == "!=":
                        where_clauses.append(f"{q_l}{col}{q_r} != '{clean_val}'")
                    elif op in (">", ">=", "<", "<="):
                        try:
                            float(raw_val)
                            where_clauses.append(f"{q_l}{col}{q_r} {op} {raw_val}")
                        except ValueError:
                            where_clauses.append(f"{q_l}{col}{q_r} {op} '{clean_val}'")
                    elif op == "contains":
                        if connector_type.lower() == "postgresql":
                            where_clauses.append(f"CAST({q_l}{col}{q_r} AS TEXT) ILIKE '%{clean_val}%'")
                        else:
                            where_clauses.append(f"LOWER({q_l}{col}{q_r}) LIKE LOWER('%{clean_val}%')")

        where_sql = f" WHERE {' AND '.join(where_clauses)}" if where_clauses else ""
        group_sql = f" GROUP BY {', '.join(group_by_items)}" if group_by_items else ""

        order_sql = ""
        if sort_by and (group_by_items or not measures):
            dir_str = "DESC" if sort_desc else "ASC"
            order_sql = f" ORDER BY {q_l}{sort_by}{q_r} {dir_str}"
        elif measures and group_by_items:
            first_m_alias = measures[0].get("alias") or f"{measures[0].get('aggregation', 'count').lower()}_{measures[0].get('column', '*')}"
            order_sql = f" ORDER BY {q_l}{first_m_alias}{q_r} DESC"

        limit_sql = f" LIMIT {limit}" if (limit and group_by_items) or (limit and not measures) else ""

        return f"SELECT {', '.join(select_items)} FROM {table_escaped}{where_sql}{group_sql}{order_sql}{limit_sql}"

    @classmethod
    def execute_analytics_query(
        cls,
        connection_id: str,
        table_name: str,
        dimensions: List[Dict[str, Any]],
        measures: List[Dict[str, Any]],
        filters: Optional[List[Dict[str, Any]]] = None,
        sort_by: Optional[str] = None,
        sort_desc: bool = True,
        limit: int = 500
    ) -> Dict[str, Any]:
        """
        Executes an analytical query with automatic database SQL pushdown.
        """
        cfg = get_connection(connection_id)
        if not cfg:
            raise ValueError(f"Connection '{connection_id}' not found.")

        connector = get_connector(cfg)
        conn_type = cfg.connector_type.lower()
        t0 = time.time()

        if conn_type in ("postgresql", "mysql", "sqlite"):
            # 1. SQL Pushdown Path
            sql = cls.generate_analytical_sql(
                connector_type=conn_type,
                table_name=table_name,
                dimensions=dimensions,
                measures=measures,
                filters=filters,
                sort_by=sort_by,
                sort_desc=sort_desc,
                limit=limit
            )

            # Get row count from catalog
            total_avail = 0
            try:
                meta = connector.get_table_metadata(table_name)
                total_avail = meta.row_count or 0
            except Exception:
                pass

            res_page = connector.execute_query(sql, limit=limit)
            duration = round(time.time() - t0, 3)

            return {
                "executionModel": "SQL_PUSHDOWN",
                "sql": sql,
                "rowsAvailable": total_avail,
                "rowsAnalyzed": total_avail,
                "rowsTransferred": len(res_page.rows),
                "durationSec": duration,
                "columns": res_page.columns,
                "rows": res_page.rows,
                "note": f"Database pushed down aggregation. Computed across {total_avail:,} source rows; transferred only {len(res_page.rows)} records to client."
            }

        else:
            # 2. File / NoSQL Local In-Memory Fallback
            # Read first chunk / stream and aggregate in Pandas
            df_sample = None
            total_read = 0
            for chunk in connector.read_chunks(table_name, chunk_size=5000):
                total_read += len(chunk)
                if df_sample is None:
                    df_sample = chunk
                else:
                    df_sample = pd.concat([df_sample, chunk], ignore_index=True)
                if total_read >= 50000:
                    break

            if df_sample is None:
                df_sample = pd.DataFrame()

            # Apply filters in Pandas fallback
            if filters and not df_sample.empty:
                for f in filters:
                    col = f.get("column")
                    op = f.get("operator", "=")
                    val = f.get("value")
                    if col in df_sample.columns and val is not None and str(val).strip():
                        s_val = str(val).strip()
                        if op == "=":
                            df_sample = df_sample[df_sample[col].astype(str).str.lower() == s_val.lower()]
                        elif op == "!=":
                            df_sample = df_sample[df_sample[col].astype(str).str.lower() != s_val.lower()]
                        elif op == "contains":
                            df_sample = df_sample[df_sample[col].astype(str).str.contains(s_val, case=False, na=False)]
                        elif op in (">", ">=", "<", "<="):
                            s_col = df_sample[col].astype(str)
                            if op == ">": df_sample = df_sample[s_col > s_val]
                            elif op == ">=": df_sample = df_sample[s_col >= s_val]
                            elif op == "<": df_sample = df_sample[s_col < s_val]
                            elif op == "<=": df_sample = df_sample[s_col <= s_val]

            # Local Pandas aggregation
            dim_cols = [d["column"] for d in dimensions if d.get("column") in df_sample.columns]

            def _compute_series_agg(series: pd.Series, agg_name: str) -> Any:
                a = agg_name.lower()
                if a == "count":
                    return int(series.count())
                if a == "count_distinct":
                    return int(series.nunique(dropna=True))
                num = pd.to_numeric(series, errors="coerce").dropna()
                if num.empty:
                    return 0
                if a == "sum": return round(float(num.sum()), 4)
                if a in ("avg", "mean"): return round(float(num.mean()), 4)
                if a == "min": return round(float(num.min()), 4)
                if a == "max": return round(float(num.max()), 4)
                return int(series.count())

            if not dim_cols and measures:
                row_obj: Dict[str, Any] = {}
                for m in measures:
                    col = m.get("column", "*")
                    agg = m.get("aggregation", "count").lower()
                    alias = m.get("alias") or f"{agg}_{col}"
                    if col == "*" or (agg == "count" and col not in df_sample.columns):
                        row_obj[alias] = int(len(df_sample))
                    elif col in df_sample.columns:
                        row_obj[alias] = _compute_series_agg(df_sample[col], agg)
                    else:
                        row_obj[alias] = 0
                grouped = pd.DataFrame([row_obj])
            elif dim_cols and measures and not df_sample.empty:
                m0 = measures[0]
                m_col = m0.get("column", "*")
                m_agg = m0.get("aggregation", "count").lower()
                m_alias = m0.get("alias") or f"{m_agg}_{m_col}"
                if m_col == "*" or m_col not in df_sample.columns:
                    grouped = df_sample.groupby(dim_cols, dropna=False).size().reset_index(name=m_alias)
                else:
                    pd_agg = "mean" if m_agg == "avg" else ("nunique" if m_agg == "count_distinct" else m_agg)
                    work_df = df_sample.copy()
                    if pd_agg in ("sum", "mean", "min", "max"):
                        work_df[m_col] = pd.to_numeric(work_df[m_col], errors="coerce")
                    grouped = work_df.groupby(dim_cols, dropna=False)[m_col].agg(pd_agg).reset_index(name=m_alias)
                if sort_by and sort_by in grouped.columns:
                    grouped = grouped.sort_values(by=sort_by, ascending=not sort_desc)
                elif m_alias in grouped.columns:
                    grouped = grouped.sort_values(by=m_alias, ascending=False)
            else:
                grouped = df_sample.head(limit)

            rows = grouped.head(limit).to_dict(orient="records")
            duration = round(time.time() - t0, 3)

            return {
                "executionModel": "LOCAL_PANDAS_ENGINE",
                "sql": None,
                "rowsAvailable": total_read,
                "rowsAnalyzed": total_read,
                "rowsTransferred": len(rows),
                "durationSec": duration,
                "columns": list(grouped.columns),
                "rows": rows,
                "note": "Processed in local analytical engine (File/NoSQL connector)."
            }

    @classmethod
    def execute_drilldown_query(
        cls,
        connection_id: str,
        table_name: str,
        filters: Optional[List[Dict[str, Any]]] = None,
        limit: int = 100,
        offset: int = 0
    ) -> Dict[str, Any]:
        """
        Executes a drill-down query returning underlying records matching filter conditions.
        """
        cfg = get_connection(connection_id)
        if not cfg:
            raise ValueError(f"Connection '{connection_id}' not found.")

        connector = get_connector(cfg)
        conn_type = cfg.connector_type.lower()
        t0 = time.time()

        if conn_type in ("postgresql", "mysql", "sqlite"):
            q_l, q_r = DIALECT_ESCAPE.get(conn_type, ('"', '"'))
            table_escaped = f"{q_l}{table_name}{q_r}"

            where_clauses = []
            if filters:
                for f in filters:
                    col = f.get("column")
                    op = f.get("operator", "=")
                    val = f.get("value")
                    if col and val is not None and str(val).strip():
                        raw_val = str(val).strip()
                        clean_val = raw_val.replace("'", "''")
                        if op == "=":
                            where_clauses.append(f"{q_l}{col}{q_r} = '{clean_val}'")
                        elif op == "!=":
                            where_clauses.append(f"{q_l}{col}{q_r} != '{clean_val}'")
                        elif op in (">", ">=", "<", "<="):
                            try:
                                float(raw_val)
                                where_clauses.append(f"{q_l}{col}{q_r} {op} {raw_val}")
                            except ValueError:
                                where_clauses.append(f"{q_l}{col}{q_r} {op} '{clean_val}'")
                        elif op == "contains":
                            if conn_type == "postgresql":
                                where_clauses.append(f"CAST({q_l}{col}{q_r} AS TEXT) ILIKE '%{clean_val}%'")
                            else:
                                where_clauses.append(f"LOWER({q_l}{col}{q_r}) LIKE LOWER('%{clean_val}%')")

            where_sql = f" WHERE {' AND '.join(where_clauses)}" if where_clauses else ""
            count_sql = f"SELECT COUNT(*) AS total FROM {table_escaped}{where_sql}"
            data_sql = f"SELECT * FROM {table_escaped}{where_sql} LIMIT {limit} OFFSET {offset}"

            count_res = connector.execute_query(count_sql)
            total_matches = count_res.rows[0]["total"] if count_res.rows else 0

            data_res = connector.execute_query(data_sql)
            duration = round(time.time() - t0, 3)

            return {
                "columns": data_res.columns,
                "rows": data_res.rows,
                "totalCount": total_matches,
                "limit": limit,
                "offset": offset,
                "durationSec": duration,
                "sql": data_sql,
                "filtersApplied": filters or []
            }
        else:
            # File / MongoDB fallback
            df_list = []
            for chunk in connector.read_chunks(table_name, chunk_size=5000):
                df_list.append(chunk)
                if sum(len(c) for c in df_list) >= 50000:
                    break
            df = pd.concat(df_list, ignore_index=True) if df_list else pd.DataFrame()

            if filters and not df.empty:
                for f in filters:
                    col = f.get("column")
                    op = f.get("operator", "=")
                    val = f.get("value")
                    if col in df.columns and val is not None:
                        if op == "=":
                            df = df[df[col].astype(str) == str(val)]
                        elif op == "!=":
                            df = df[df[col].astype(str) != str(val)]
                        elif op == "contains":
                            df = df[df[col].astype(str).str.contains(str(val), case=False, na=False)]

            total_matches = len(df)
            paged_df = df.iloc[offset:offset + limit]
            rows = paged_df.to_dict(orient="records")
            duration = round(time.time() - t0, 3)

            return {
                "columns": list(df.columns),
                "rows": rows,
                "totalCount": total_matches,
                "limit": limit,
                "offset": offset,
                "durationSec": duration,
                "sql": None,
                "filtersApplied": filters or []
            }

