import re
import sqlite3
from typing import Dict, Any, List, Optional, Tuple
import pandas as pd
import numpy as np

class TransformResult:
    def __init__(self, df: pd.DataFrame, rows_in: int, rows_out: int, reason: str = ""):
        self.df = df
        self.rows_in = rows_in
        self.rows_out = rows_out
        self.rows_rejected = max(0, rows_in - rows_out)
        self.reason = reason

class TransformationRegistry:
    @staticmethod
    def execute(df: pd.DataFrame, transform_spec: Dict[str, Any], lookup_df: Optional[pd.DataFrame] = None) -> TransformResult:
        t_type = transform_spec.get("type", "").lower()
        params = transform_spec.get("params", {})
        rows_in = len(df)
        res_df = df.copy()
        reason = ""

        # --- 1. BASIC TRANSFORMS ---
        if t_type == "select_columns":
            cols = params.get("columns", [])
            valid_cols = [c for c in cols if c in res_df.columns]
            if valid_cols:
                res_df = res_df[valid_cols]
                reason = f"Selected {len(valid_cols)} columns ({', '.join(valid_cols[:3])}...)"
            else:
                reason = "No matching columns found; retained existing columns."

        elif t_type == "rename_columns":
            mapping = params.get("mapping", {})
            res_df = res_df.rename(columns=mapping)
            reason = f"Renamed {len(mapping)} columns"

        elif t_type == "filter_rows":
            col = params.get("column")
            operator = str(params.get("operator", "==")).lower()
            val = params.get("value")
            if col in res_df.columns:
                if operator in ("==", "equals", "="):
                    res_df = res_df[res_df[col].astype(str) == str(val)]
                elif operator in ("!=", "not_equals", "<>"):
                    res_df = res_df[res_df[col].astype(str) != str(val)]
                elif operator in (">", "greater_than"):
                    res_df = res_df[pd.to_numeric(res_df[col], errors="coerce") > float(val)]
                elif operator in ("<", "less_than"):
                    res_df = res_df[pd.to_numeric(res_df[col], errors="coerce") < float(val)]
                elif operator in (">=", "greater_than_or_equal"):
                    res_df = res_df[pd.to_numeric(res_df[col], errors="coerce") >= float(val)]
                elif operator in ("<=", "less_than_or_equal"):
                    res_df = res_df[pd.to_numeric(res_df[col], errors="coerce") <= float(val)]
                elif operator == "contains":
                    res_df = res_df[res_df[col].astype(str).str.contains(str(val), case=False, na=False)]
                elif operator == "not_contains":
                    res_df = res_df[~res_df[col].astype(str).str.contains(str(val), case=False, na=False)]
                elif operator == "is_null":
                    res_df = res_df[res_df[col].isna()]
                elif operator == "is_not_null":
                    res_df = res_df[res_df[col].notna()]
                elif operator == "in":
                    val_list = [v.strip() for v in str(val).split(",")]
                    res_df = res_df[res_df[col].astype(str).isin(val_list)]
                reason = f"Filtered on {col} {operator} {val}"

        elif t_type == "sort":
            cols = params.get("columns") or [params.get("column")]
            valid_cols = [c for c in cols if c and c in res_df.columns]
            asc = params.get("ascending", True)
            if valid_cols:
                res_df = res_df.sort_values(by=valid_cols, ascending=asc)
                reason = f"Sorted by {', '.join(valid_cols)} ({'ASC' if asc else 'DESC'})"

        elif t_type == "deduplicate":
            subset = params.get("columns") or None
            keep = params.get("keep", "first")
            res_df = res_df.drop_duplicates(subset=subset, keep=keep)
            reason = f"Removed duplicate rows (subset: {subset or 'all columns'})"

        elif t_type == "calculate_column":
            target_col = params.get("target_column")
            formula = params.get("formula") or params.get("expression")
            source_cols = params.get("source_columns", [])
            expr_type = params.get("expression_type", "concat")
            sep = params.get("separator", " ")
            if target_col:
                if formula:
                    clean_formula = re.sub(r"col\(['\"](\w+)['\"]\)", r"pd.to_numeric(res_df['\1'], errors='coerce')", formula)
                    clean_formula = re.sub(r"col\((\w+)\)", r"pd.to_numeric(res_df['\1'], errors='coerce')", clean_formula)
                    try:
                        res_df[target_col] = eval(clean_formula, {"res_df": res_df, "pd": pd, "np": np})
                        reason = f"Calculated column '{target_col}' using formula '{formula}'"
                    except Exception as e:
                        # Fallback with raw series
                        fallback_formula = re.sub(r"col\(['\"](\w+)['\"]\)", r"res_df['\1']", formula)
                        res_df[target_col] = eval(fallback_formula, {"res_df": res_df, "pd": pd, "np": np})
                        reason = f"Calculated column '{target_col}' using raw formula '{formula}'"
                elif source_cols:
                    if expr_type == "concat":
                        res_df[target_col] = res_df[source_cols].astype(str).agg(sep.join, axis=1)
                    elif expr_type == "sum":
                        numeric_df = res_df[source_cols].apply(pd.to_numeric, errors="coerce").fillna(0)
                        res_df[target_col] = numeric_df.sum(axis=1)
                    elif expr_type == "multiply":
                        numeric_df = res_df[source_cols].apply(pd.to_numeric, errors="coerce").fillna(1)
                        res_df[target_col] = numeric_df.prod(axis=1)
                    reason = f"Calculated new column '{target_col}' ({expr_type})"

        elif t_type == "replace_values":
            col = params.get("column")
            old_val = params.get("old_value")
            new_val = params.get("new_value")
            if col in res_df.columns:
                res_df[col] = res_df[col].replace(old_val, new_val)
                reason = f"Replaced '{old_val}' with '{new_val}' in {col}"

        elif t_type == "type_conversion":
            col = params.get("column")
            target_type = params.get("target_type", "string").lower()
            if col in res_df.columns:
                if target_type in ["int", "integer"]:
                    res_df[col] = pd.to_numeric(res_df[col], errors="coerce").fillna(0).astype(int)
                elif target_type in ["float", "decimal", "numeric"]:
                    res_df[col] = pd.to_numeric(res_df[col], errors="coerce").astype(float)
                elif target_type in ["str", "string", "text"]:
                    res_df[col] = res_df[col].astype(str)
                elif target_type in ["date", "datetime", "timestamp"]:
                    res_df[col] = pd.to_datetime(res_df[col], errors="coerce")
                elif target_type in ["bool", "boolean"]:
                    res_df[col] = res_df[col].astype(bool)
                reason = f"Converted {col} to {target_type}"

        # --- 2. DATA PROCESSING ---
        elif t_type == "join":
            left_on = params.get("left_on")
            right_on = params.get("right_on", left_on)
            how = params.get("how", "inner")
            if lookup_df is not None and left_on in res_df.columns and right_on in lookup_df.columns:
                res_df = pd.merge(res_df, lookup_df, left_on=left_on, right_on=right_on, how=how, suffixes=("", "_joined"))
                reason = f"{how.upper()} join with secondary dataset on {left_on} = {right_on}"
            else:
                reason = "Join skipped: secondary dataset or join key missing."

        elif t_type == "union":
            if lookup_df is not None:
                res_df = pd.concat([res_df, lookup_df], ignore_index=True)
                reason = f"Union concatenated {len(lookup_df)} rows"

        elif t_type == "aggregate":
            group_cols = params.get("group_by", [])
            agg_col = params.get("aggregate_column")
            agg_func = params.get("function", "count").lower() # count, sum, mean, min, max
            if group_cols and agg_col and agg_col in res_df.columns:
                agg_dict = {agg_col: agg_func}
                res_df = res_df.groupby(group_cols).agg(agg_dict).reset_index()
                res_df = res_df.rename(columns={agg_col: f"{agg_col}_{agg_func}"})
                reason = f"Aggregated by {', '.join(group_cols)} using {agg_func}({agg_col})"

        elif t_type == "lookup":
            key_col = params.get("key_column")
            lookup_key = params.get("lookup_key", key_col)
            value_cols = params.get("value_columns", [])
            if lookup_df is not None and key_col in res_df.columns and lookup_key in lookup_df.columns:
                keep_cols = [lookup_key] + [c for c in value_cols if c in lookup_df.columns and c != lookup_key]
                sub_lookup = lookup_df[keep_cols].drop_duplicates(subset=[lookup_key])
                res_df = pd.merge(res_df, sub_lookup, left_on=key_col, right_on=lookup_key, how="left", suffixes=("", "_lookup"))
                reason = f"Lookup enriched from secondary table on {key_col}"

        # --- 3. DATA CLEANING ---
        elif t_type == "trim":
            col = params.get("column")
            if col in res_df.columns:
                res_df[col] = res_df[col].astype(str).str.strip()
                reason = f"Trimmed whitespace in {col}"

        elif t_type == "uppercase":
            col = params.get("column")
            if col in res_df.columns:
                res_df[col] = res_df[col].astype(str).str.upper()
                reason = f"Converted {col} to UPPERCASE"

        elif t_type == "lowercase":
            col = params.get("column")
            if col in res_df.columns:
                res_df[col] = res_df[col].astype(str).str.lower()
                reason = f"Converted {col} to lowercase"

        elif t_type == "null_handling":
            col = params.get("column")
            strategy = params.get("strategy", "drop")  # drop, fill_constant, fill_mean, fill_median
            fill_val = params.get("fill_value", "")
            if col in res_df.columns:
                if strategy == "drop":
                    res_df = res_df[res_df[col].notna()]
                    reason = f"Dropped rows with NULL in {col}"
                elif strategy == "fill_constant":
                    res_df[col] = res_df[col].fillna(fill_val)
                    reason = f"Filled NULLs in {col} with '{fill_val}'"
                elif strategy == "fill_mean":
                    numeric_col = pd.to_numeric(res_df[col], errors="coerce")
                    mean_val = numeric_col.mean()
                    res_df[col] = res_df[col].fillna(mean_val)
                    reason = f"Filled NULLs in {col} with column mean ({mean_val:.2f})"

        elif t_type == "regex":
            col = params.get("column")
            pattern = params.get("pattern", "")
            replacement = params.get("replacement", "")
            if col in res_df.columns and pattern:
                res_df[col] = res_df[col].astype(str).str.replace(pattern, replacement, regex=True)
                reason = f"Applied regex '{pattern}' on {col}"

        # --- 4. ADVANCED TRANSFORMS ---
        elif t_type == "sql_transform":
            sql_query = params.get("query", "")
            if sql_query:
                # Load current DataFrame into an in-memory SQLite table named 'input_table'
                temp_conn = sqlite3.connect(":memory:")
                res_df.to_sql("input_table", temp_conn, index=False)
                res_df = pd.read_sql_query(sql_query, temp_conn)
                temp_conn.close()
                reason = f"Executed custom in-memory SQL transform"

        elif t_type == "python_transform":
            code = params.get("code") or params.get("script") or ""
            if code:
                # Execute user python snippet in restricted scope: receives 'df' and returns 'df'
                local_scope = {"df": res_df, "pd": pd, "np": np}
                exec(code, {"pd": pd, "np": np}, local_scope)
                res_df = local_scope.get("df", res_df)
                reason = f"Executed custom Python transform"

        rows_out = len(res_df)
        return TransformResult(df=res_df, rows_in=rows_in, rows_out=rows_out, reason=reason)
