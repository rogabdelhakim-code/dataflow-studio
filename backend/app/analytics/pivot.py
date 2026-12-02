"""
Excel-Style Pivot & Crosstab Engine for DataFlow Studio.
Computes multi-dimensional cross-tabulations with dynamic row/column dimensions,
flexible aggregations (SUM, AVG, COUNT, COUNT_DISTINCT, MIN, MAX, MEDIAN),
row totals, column totals, grand totals, and date grouping.
"""
from typing import Dict, Any, List, Optional
import time
import numpy as np
import pandas as pd


AGGREGATION_MAP = {
    "sum": "sum",
    "avg": "mean",
    "mean": "mean",
    "count": "count",
    "count_distinct": lambda x: x.nunique(),
    "min": "min",
    "max": "max",
    "median": "median"
}


def _apply_date_grain(series: pd.Series, grain: str) -> pd.Series:
    """Extracts date grain (year, quarter, month, day) from a datetime or string series."""
    try:
        dt_series = pd.to_datetime(series, errors='coerce')
        if grain == "year":
            return dt_series.dt.strftime('%Y')
        elif grain == "quarter":
            return dt_series.dt.year.astype(str) + "-Q" + dt_series.dt.quarter.astype(str)
        elif grain == "month":
            return dt_series.dt.strftime('%Y-%m')
        elif grain == "day":
            return dt_series.dt.strftime('%Y-%m-%d')
    except Exception:
        pass
    return series.astype(str)


def compute_pivot_crosstab(
    df: pd.DataFrame,
    rows: List[Dict[str, Any]],
    columns: List[Dict[str, Any]],
    values: List[Dict[str, Any]],
    filters: Optional[List[Dict[str, Any]]] = None,
    row_totals: bool = True,
    col_totals: bool = True,
    grand_total: bool = True,
    sort_by: Optional[str] = None,
    sort_desc: bool = False
) -> Dict[str, Any]:
    """
    Computes a full pivot table and formats it for clean frontend grid rendering.
    
    rows: e.g. [{"column": "category"}, {"column": "region"}]
    columns: e.g. [{"column": "order_date", "timeGrain": "year"}]
    values: e.g. [{"column": "amount", "aggregation": "sum"}]
    """
    t0 = time.time()
    if df.empty:
        return {
            "columns": [],
            "data": [],
            "rowTotals": [],
            "columnTotals": {},
            "grandTotal": 0,
            "rowCount": 0,
            "durationMs": 0
        }

    working_df = df.copy()

    # 1. Apply Filters
    if filters:
        for f in filters:
            col = f.get("column")
            op = f.get("operator", "=")
            val = f.get("value")
            if col in working_df.columns and val is not None and str(val).strip():
                if op == "=":
                    working_df = working_df[working_df[col].astype(str) == str(val)]
                elif op == "!=":
                    working_df = working_df[working_df[col].astype(str) != str(val)]
                elif op == ">":
                    working_df = working_df[pd.to_numeric(working_df[col], errors='coerce') > float(val)]
                elif op == ">=":
                    working_df = working_df[pd.to_numeric(working_df[col], errors='coerce') >= float(val)]
                elif op == "<":
                    working_df = working_df[pd.to_numeric(working_df[col], errors='coerce') < float(val)]
                elif op == "<=":
                    working_df = working_df[pd.to_numeric(working_df[col], errors='coerce') <= float(val)]
                elif op == "contains":
                    working_df = working_df[working_df[col].astype(str).str.contains(str(val), case=False, na=False)]

    if working_df.empty:
        return {
            "columns": [],
            "data": [],
            "rowTotals": [],
            "columnTotals": {},
            "grandTotal": 0,
            "rowCount": 0,
            "durationMs": int((time.time() - t0) * 1000)
        }

    # 2. Prepare Dimensions & Grains
    row_cols = []
    for r in rows:
        col_name = r.get("column")
        grain = r.get("timeGrain")
        if col_name in working_df.columns:
            if grain:
                new_col = f"{col_name}__{grain}"
                working_df[new_col] = _apply_date_grain(working_df[col_name], grain)
                row_cols.append(new_col)
            else:
                row_cols.append(col_name)

    col_cols = []
    for c in columns:
        col_name = c.get("column")
        grain = c.get("timeGrain")
        if col_name in working_df.columns:
            if grain:
                new_col = f"{col_name}__{grain}"
                working_df[new_col] = _apply_date_grain(working_df[col_name], grain)
                col_cols.append(new_col)
            else:
                col_cols.append(col_name)

    # 3. Default fallback if neither rows nor columns given
    if not row_cols and not col_cols:
        if len(working_df.columns) > 0:
            row_cols = [working_df.columns[0]]

    # 4. Values & Aggregations
    if not values:
        # Default to count
        val_col = working_df.columns[0]
        agg_name = "count"
        values_spec = [{"column": val_col, "aggregation": agg_name}]
    else:
        values_spec = values

    primary_val = values_spec[0].get("column")
    primary_agg = values_spec[0].get("aggregation", "sum").lower()
    agg_func = AGGREGATION_MAP.get(primary_agg, "sum")

    # Cast numeric values for numeric aggregations
    if primary_agg in ("sum", "avg", "mean", "min", "max", "median") and primary_val in working_df.columns:
        working_df[primary_val] = pd.to_numeric(working_df[primary_val], errors='coerce').fillna(0)

    # 5. Pivot Computation
    try:
        if row_cols and col_cols:
            pt = pd.pivot_table(
                working_df,
                index=row_cols,
                columns=col_cols,
                values=primary_val,
                aggfunc=agg_func,
                fill_value=0
            )
        elif row_cols and not col_cols:
            pt = working_df.groupby(row_cols)[primary_val].agg(agg_func).to_frame()
        elif not row_cols and col_cols:
            pt = working_df.groupby(col_cols)[primary_val].agg(agg_func).to_frame().T
        else:
            pt = pd.DataFrame()
    except Exception as e:
        return {
            "error": str(e),
            "columns": [],
            "data": [],
            "rowCount": 0,
            "durationMs": int((time.time() - t0) * 1000)
        }

    # 6. Format Result Structure
    # Extract column names
    formatted_data = []
    display_columns = []

    # Row dimension keys
    for r in row_cols:
        display_columns.append({"key": r, "label": r.replace("__", " (").capitalize() + (")" if "__" in r else ""), "isDimension": True})

    # Pivot metric columns
    metric_col_keys = []
    if isinstance(pt.columns, pd.MultiIndex):
        for col_tuple in pt.columns:
            col_key = " :: ".join(str(c) for c in col_tuple)
            metric_col_keys.append(col_key)
            display_columns.append({"key": col_key, "label": col_key, "isDimension": False})
    else:
        for c in pt.columns:
            col_key = str(c)
            metric_col_keys.append(col_key)
            display_columns.append({"key": col_key, "label": col_key, "isDimension": False})

    # Calculate row-level data
    column_totals = {k: 0.0 for k in metric_col_keys}
    grand_total_val = 0.0

    # Reset index to iterate rows
    pt_reset = pt.reset_index()

    for idx, row in pt_reset.iterrows():
        row_dict = {}
        # Fill row dimensions
        for r in row_cols:
            row_dict[r] = row[r] if r in row else ""

        # Fill values
        row_sum = 0.0
        val_count = 0
        for i, k in enumerate(metric_col_keys):
            # Map index
            val = row.iloc[len(row_cols) + i] if len(row_cols) + i < len(row) else 0
            try:
                num_val = float(val) if not pd.isna(val) else 0.0
            except (ValueError, TypeError):
                num_val = 0.0

            row_dict[k] = round(num_val, 2)
            row_sum += num_val
            val_count += 1
            column_totals[k] = column_totals.get(k, 0.0) + num_val

        # Row Total
        if primary_agg in ("avg", "mean") and val_count > 0:
            row_dict["_row_total"] = round(row_sum / val_count, 2)
        else:
            row_dict["_row_total"] = round(row_sum, 2)

        formatted_data.append(row_dict)

    if row_totals and metric_col_keys:
        display_columns.append({"key": "_row_total", "label": "Row Total", "isDimension": False, "isTotal": True})

    # Grand total & Column totals
    for k in column_totals:
        column_totals[k] = round(column_totals[k], 2)
        grand_total_val += column_totals[k]

    if primary_agg in ("avg", "mean") and len(formatted_data) > 0:
        for k in column_totals:
            column_totals[k] = round(column_totals[k] / len(formatted_data), 2)
        grand_total_val = round(grand_total_val / (len(formatted_data) * max(1, len(metric_col_keys))), 2)
    else:
        grand_total_val = round(grand_total_val, 2)

    column_totals["_row_total"] = grand_total_val

    # Sorting
    if sort_by and sort_by in display_columns:
        formatted_data.sort(key=lambda x: x.get(sort_by, 0), reverse=sort_desc)

    return {
        "columns": display_columns,
        "data": formatted_data,
        "columnTotals": column_totals if col_totals else {},
        "grandTotal": grand_total_val if grand_total else None,
        "rowCount": len(formatted_data),
        "sourceRowCount": len(working_df),
        "durationMs": int((time.time() - t0) * 1000),
        "aggregation": primary_agg.upper(),
        "measureColumn": primary_val
    }
