import time
import uuid
import os
import threading
from datetime import datetime
from typing import Dict, Any, List, Optional, Set, Tuple
import pandas as pd
from backend.app.database.meta_db import get_connection, save_job_execution
from backend.app.connectors.registry import get_connector
from backend.app.etl_engine.transforms import TransformationRegistry, TransformResult
from backend.app.etl_engine.pipeline_dag import PipelineDAGValidator


_LOCK_GUARD = threading.Lock()
_RESOURCE_LOCKS: Dict[str, threading.Lock] = {}


def _get_target_lock(conn_cfg: Any, target_table: str) -> threading.Lock:
    """Serialize concurrent writes to the same SQLite file or (connection, table)."""
    c_type = (conn_cfg.connector_type or "").lower()
    if c_type == "sqlite":
        raw_path = conn_cfg.file_path or conn_cfg.database or conn_cfg.id
        key = f"sqlite:{os.path.abspath(raw_path)}"
    else:
        key = f"{conn_cfg.id}:{target_table}"
    with _LOCK_GUARD:
        if key not in _RESOURCE_LOCKS:
            _RESOURCE_LOCKS[key] = threading.Lock()
        return _RESOURCE_LOCKS[key]


class ETLExecutor:
    @staticmethod
    def apply_transformations(df: pd.DataFrame, transform_config: Dict[str, Any], lookup_df: Optional[pd.DataFrame] = None) -> pd.DataFrame:
        result = TransformationRegistry.execute(df, transform_config, lookup_df=lookup_df)
        return result.df

    @staticmethod
    def _node_category(node: Dict[str, Any]) -> str:
        return str(node.get("data", {}).get("category") or node.get("type") or "").lower()

    @staticmethod
    def _transform_spec(node_data: Dict[str, Any]) -> Dict[str, Any]:
        return {
            "type": node_data.get("transformType") or node_data.get("type") or "",
            "params": node_data.get("params") or {},
        }

    @staticmethod
    def _sorted_in_edges(node_id: str, edges: List[Dict[str, Any]], node_map: Dict[str, Dict[str, Any]]) -> List[Dict[str, Any]]:
        in_edges = [e for e in edges if e.get("target") == node_id and e.get("source") in node_map]
        def _sort_key(edge: Dict[str, Any]) -> Tuple[str, float, float, str]:
            src_node = node_map.get(edge.get("source", ""), {})
            pos = src_node.get("position") or {}
            return (
                str(edge.get("targetHandle") or ""),
                float(pos.get("y", 0.0)),
                float(pos.get("x", 0.0)),
                str(edge.get("source", "")),
            )
        return sorted(in_edges, key=_sort_key)

    @staticmethod
    def _collect_ancestors(seed_ids: List[str], edges: List[Dict[str, Any]]) -> Set[str]:
        ancestors: Set[str] = set()
        stack = list(seed_ids)
        while stack:
            curr = stack.pop()
            if curr in ancestors:
                continue
            ancestors.add(curr)
            for e in edges:
                if e.get("target") == curr and e.get("source"):
                    stack.append(e["source"])
        return ancestors

    @staticmethod
    def _read_source_dataframe(conn_id: str, table: str, max_rows: Optional[int] = None) -> pd.DataFrame:
        cfg = get_connection(conn_id)
        if not cfg:
            raise ValueError(f"Source connection '{conn_id}' not found.")
        connector = get_connector(cfg)
        chunks: List[pd.DataFrame] = []
        total = 0
        chunk_sz = min(5000, max_rows) if max_rows else 5000
        for chunk in connector.read_chunks(table, chunk_size=max(1, chunk_sz)):
            chunks.append(chunk)
            total += len(chunk)
            if max_rows and total >= max_rows:
                break
        if not chunks:
            return pd.DataFrame()
        df = pd.concat(chunks, ignore_index=True)
        if max_rows and len(df) > max_rows:
            return df.head(max_rows)
        return df

    @classmethod
    def _evaluate_dag_to_frames(
        cls,
        nodes: List[Dict[str, Any]],
        edges: List[Dict[str, Any]],
        active_ids: Set[str],
        execution_order: List[str],
        max_rows_per_source: Optional[int] = None,
    ) -> Tuple[Dict[str, pd.DataFrame], Dict[str, TransformResult], List[Dict[str, Any]], Dict[str, str]]:
        node_map = {n["id"]: n for n in nodes}
        node_frames: Dict[str, pd.DataFrame] = {}
        transform_results: Dict[str, TransformResult] = {}
        source_details: List[Dict[str, Any]] = []
        node_statuses: Dict[str, str] = {}

        for nid in execution_order:
            if nid not in active_ids:
                continue
            node = node_map.get(nid)
            if not node:
                continue
            cat = cls._node_category(node)
            data = node.get("data", {})

            if cat == "source":
                conn_id = data.get("connectionId")
                table = data.get("table")
                if not conn_id or not table:
                    raise ValueError(f"Source node '{data.get('label', nid)}' is missing Connection or Table.")
                df = cls._read_source_dataframe(conn_id, table, max_rows=max_rows_per_source)
                node_frames[nid] = df
                node_statuses[nid] = "completed"
                source_details.append({
                    "nodeId": nid,
                    "label": data.get("label", nid),
                    "connectionId": conn_id,
                    "table": table,
                    "rowsRead": len(df),
                })

            elif cat == "transform":
                in_edges = [
                    e for e in cls._sorted_in_edges(nid, edges, node_map)
                    if e["source"] in node_frames
                ]
                if not in_edges:
                    node_statuses[nid] = "skipped"
                    continue

                spec = cls._transform_spec(data)
                t_type = str(spec.get("type") or "").lower()
                curr_df = node_frames[in_edges[0]["source"]]

                if t_type == "union" and len(in_edges) >= 2:
                    total_in = len(curr_df)
                    last_res = None
                    for extra_edge in in_edges[1:]:
                        right_df = node_frames[extra_edge["source"]]
                        total_in += len(right_df)
                        last_res = TransformationRegistry.execute(curr_df, spec, lookup_df=right_df)
                        curr_df = last_res.df
                    res = TransformResult(
                        df=curr_df,
                        rows_in=total_in,
                        rows_out=len(curr_df),
                        reason=f"Union combined {len(in_edges)} branches into {len(curr_df)} rows",
                    )
                elif t_type in ("join", "lookup") and len(in_edges) >= 2:
                    lookup_df = node_frames[in_edges[1]["source"]]
                    res = TransformationRegistry.execute(curr_df, spec, lookup_df=lookup_df)
                else:
                    if len(in_edges) > 1:
                        curr_df = pd.concat([node_frames[e["source"]] for e in in_edges], ignore_index=True)
                    res = TransformationRegistry.execute(curr_df, spec)

                node_frames[nid] = res.df
                transform_results[nid] = res
                node_statuses[nid] = "completed"

        return node_frames, transform_results, source_details, node_statuses

    @classmethod
    def _write_dataframe_in_chunks(
        cls,
        tgt_cfg: Any,
        target_table: str,
        df: pd.DataFrame,
        mode: str = "append",
        chunk_size: int = 2000,
    ) -> int:
        tgt_conn = get_connector(tgt_cfg)
        lock = _get_target_lock(tgt_cfg, target_table)
        total_written = 0
        with lock:
            if len(df) == 0:
                if mode == "replace":
                    tgt_conn.write_chunk(target_table, df, mode="replace")
                return 0
            for idx, start in enumerate(range(0, len(df), chunk_size)):
                chunk = df.iloc[start : start + chunk_size]
                chunk_mode = mode if idx == 0 else "append"
                total_written += tgt_conn.write_chunk(target_table, chunk, mode=chunk_mode)
        return total_written

    @classmethod
    def preview_pipeline(cls, source_conn_id: str, source_table: str, transforms: List[Dict[str, Any]], sample_size: int = 25) -> Dict[str, Any]:
        source_df = cls._read_source_dataframe(source_conn_id, source_table, max_rows=sample_size)

        step_previews = []
        current_df = source_df.copy()

        step_previews.append({
            "step": "Source Data",
            "type": "source",
            "rowCount": len(current_df),
            "columns": list(current_df.columns),
            "sampleRows": current_df.head(10).to_dict(orient="records")
        })

        for idx, t in enumerate(transforms):
            t_name = t.get("name", f"Step {idx+1}")
            res = TransformationRegistry.execute(current_df, t)
            current_df = res.df
            step_previews.append({
                "step": t_name,
                "type": t.get("type"),
                "rowCount": len(current_df),
                "rowsIn": res.rows_in,
                "rowsOut": res.rows_out,
                "rowsRejected": res.rows_rejected,
                "reason": res.reason,
                "columns": list(current_df.columns),
                "sampleRows": current_df.head(10).to_dict(orient="records")
            })

        return {
            "sourceRowCount": len(source_df),
            "finalRowCount": len(current_df),
            "finalColumns": list(current_df.columns),
            "stepPreviews": step_previews
        }

    @classmethod
    def preview_single_node(cls, node_id: str, nodes: List[Dict[str, Any]], edges: List[Dict[str, Any]], sample_size: int = 20) -> Dict[str, Any]:
        validation = PipelineDAGValidator.validate(nodes, edges)
        order = validation.get("executionOrder") or [n["id"] for n in nodes]
        node_map = {n["id"]: n for n in nodes}
        target_node = node_map.get(node_id)
        if not target_node:
            raise ValueError(f"Node {node_id} not found.")

        # Evaluate all upstream ancestors of node_id (excluding node_id itself)
        in_edges = cls._sorted_in_edges(node_id, edges, node_map)
        if in_edges:
            upstream_seeds = [e["source"] for e in in_edges]
            ancestors = cls._collect_ancestors(upstream_seeds, edges)
            node_frames, _, _, _ = cls._evaluate_dag_to_frames(
                nodes, edges, ancestors, order, max_rows_per_source=sample_size
            )
            ready_edges = [e for e in in_edges if e["source"] in node_frames]
            if not ready_edges:
                raise ValueError("Upstream source/transform nodes produced no data for preview.")
            before_df = node_frames[ready_edges[0]["source"]].copy()
            lookup_df = node_frames[ready_edges[1]["source"]].copy() if len(ready_edges) >= 2 else None
        else:
            # Fallback if previewing an unwired node using first source
            source_nodes = [n for n in nodes if cls._node_category(n) == "source"]
            if not source_nodes:
                raise ValueError("No source node found to feed preview.")
            src_data = source_nodes[0].get("data", {})
            before_df = cls._read_source_dataframe(
                src_data.get("connectionId"), src_data.get("table"), max_rows=sample_size
            )
            lookup_df = None

        spec = cls._transform_spec(target_node.get("data", {}))
        res = TransformationRegistry.execute(before_df, spec, lookup_df=lookup_df)
        after_df = res.df

        return {
            "nodeId": node_id,
            "nodeLabel": target_node.get("data", {}).get("label", node_id),
            "rowsIn": res.rows_in,
            "rowsOut": res.rows_out,
            "rowsRejected": res.rows_rejected,
            "reason": res.reason,
            "beforeColumns": list(before_df.columns),
            "afterColumns": list(after_df.columns),
            "beforeSample": before_df.head(10).to_dict(orient="records"),
            "afterSample": after_df.head(10).to_dict(orient="records")
        }

    @classmethod
    def dry_run_pipeline(cls, source_conn_id: str, source_table: str, transforms: List[Dict[str, Any]]) -> Dict[str, Any]:
        cfg = get_connection(source_conn_id)
        if not cfg:
            raise ValueError("Source connection not found.")
        connector = get_connector(cfg)

        total_detected = 0
        expected_output = 0
        total_duplicates = 0
        null_counts = 0

        for chunk in connector.read_chunks(source_table, chunk_size=5000):
            total_detected += len(chunk)
            processed_chunk = chunk
            for t in transforms:
                processed_chunk = cls.apply_transformations(processed_chunk, t)
            expected_output += len(processed_chunk)
            total_duplicates += int(processed_chunk.duplicated().sum())
            null_counts += int(processed_chunk.isna().sum().sum())
            if total_detected >= 50000:
                break

        return {
            "mode": "DRY_RUN",
            "sourceRowsDetected": total_detected,
            "expectedOutputRows": expected_output,
            "potentialDuplicates": total_duplicates,
            "totalNullValues": null_counts,
            "safetyMessage": "DRY RUN completed successfully. Zero target database changes have been committed."
        }

    @classmethod
    def dry_run_graph(cls, nodes: List[Dict[str, Any]], edges: List[Dict[str, Any]]) -> Dict[str, Any]:
        validation = PipelineDAGValidator.validate(nodes, edges)
        if not validation["isValid"]:
            err_msgs = [e["message"] for e in validation["errors"] if e["level"] == "ERROR"]
            raise ValueError(" | ".join(err_msgs) or "Invalid pipeline DAG.")

        order = validation["executionOrder"]
        node_map = {n["id"]: n for n in nodes}
        target_nodes = [n for n in nodes if cls._node_category(n) == "target"]
        wired_targets = [n for n in target_nodes if cls._sorted_in_edges(n["id"], edges, node_map)]

        seed_ids = [n["id"] for n in wired_targets] if wired_targets else [n["id"] for n in nodes]
        active_ids = cls._collect_ancestors(seed_ids, edges)

        node_frames, _, source_details, _ = cls._evaluate_dag_to_frames(
            nodes, edges, active_ids, order, max_rows_per_source=50000
        )

        total_detected = sum(s["rowsRead"] for s in source_details)
        expected_output = 0
        total_duplicates = 0
        null_counts = 0
        target_previews: List[Dict[str, Any]] = []

        if wired_targets:
            for tgt in wired_targets:
                in_edges = [e for e in cls._sorted_in_edges(tgt["id"], edges, node_map) if e["source"] in node_frames]
                if not in_edges:
                    continue
                out_df = (
                    node_frames[in_edges[0]["source"]]
                    if len(in_edges) == 1
                    else pd.concat([node_frames[e["source"]] for e in in_edges], ignore_index=True)
                )
                expected_output += len(out_df)
                total_duplicates += int(out_df.duplicated().sum()) if len(out_df) else 0
                null_counts += int(out_df.isna().sum().sum()) if len(out_df) else 0
                tgt_data = tgt.get("data", {})
                target_previews.append({
                    "nodeId": tgt["id"],
                    "label": tgt_data.get("label", tgt["id"]),
                    "connectionId": tgt_data.get("connectionId"),
                    "table": tgt_data.get("table"),
                    "expectedRows": len(out_df),
                    "columns": list(out_df.columns),
                })
        else:
            # No wired targets yet — inspect leaf frames
            leaf_ids = [nid for nid in node_frames if not any(e.get("source") == nid for e in edges)]
            for lid in leaf_ids:
                df = node_frames[lid]
                expected_output += len(df)
                total_duplicates += int(df.duplicated().sum()) if len(df) else 0
                null_counts += int(df.isna().sum().sum()) if len(df) else 0

        return {
            "mode": "DRY_RUN",
            "sourceRowsDetected": total_detected,
            "expectedOutputRows": expected_output,
            "potentialDuplicates": total_duplicates,
            "totalNullValues": null_counts,
            "sourcesAnalyzed": source_details,
            "targetPreviews": target_previews,
            "safetyMessage": "DRY RUN completed successfully. Zero target database changes have been committed."
        }

    @classmethod
    def execute_graph(
        cls,
        nodes: List[Dict[str, Any]],
        edges: List[Dict[str, Any]],
        pipeline_name: str = "Visual ETL Pipeline"
    ) -> Dict[str, Any]:
        validation = PipelineDAGValidator.validate(nodes, edges)
        if not validation["isValid"]:
            err_msgs = [e["message"] for e in validation["errors"] if e["level"] == "ERROR"]
            raise ValueError(" | ".join(err_msgs) or "Invalid pipeline DAG.")

        order = validation["executionOrder"]
        node_map = {n["id"]: n for n in nodes}
        target_nodes = [n for n in nodes if cls._node_category(n) == "target"]
        wired_targets = [n for n in target_nodes if cls._sorted_in_edges(n["id"], edges, node_map)]
        if not wired_targets:
            raise ValueError("No wired Target node found. Connect a Source or Transform wire into at least one Target node.")

        t0 = time.time()
        start_time_iso = datetime.now().isoformat()
        job_id = f"job-{uuid.uuid4().hex[:8]}"

        active_ids = cls._collect_ancestors([n["id"] for n in wired_targets], edges)

        total_read = 0
        total_written = 0
        targets_executed: List[Dict[str, Any]] = []
        node_statuses: Dict[str, str] = {n["id"]: "skipped" for n in nodes}

        try:
            node_frames, _, source_details, eval_statuses = cls._evaluate_dag_to_frames(
                nodes, edges, active_ids, order, max_rows_per_source=None
            )
            node_statuses.update(eval_statuses)
            total_read = sum(s["rowsRead"] for s in source_details)

            for nid in order:
                if nid not in active_ids:
                    continue
                node = node_map.get(nid)
                if not node or cls._node_category(node) != "target":
                    continue
                tgt_data = node.get("data", {})
                tgt_conn_id = tgt_data.get("connectionId")
                tgt_table = tgt_data.get("table")
                mode = str(tgt_data.get("mode") or "replace").lower()
                if not tgt_conn_id or not tgt_table:
                    raise ValueError(f"Target node '{tgt_data.get('label', nid)}' is missing Connection or Table.")

                tgt_cfg = get_connection(tgt_conn_id)
                if not tgt_cfg:
                    raise ValueError(f"Target connection '{tgt_conn_id}' not found.")

                in_edges = [e for e in cls._sorted_in_edges(nid, edges, node_map) if e["source"] in node_frames]
                if not in_edges:
                    node_statuses[nid] = "skipped"
                    continue

                out_df = (
                    node_frames[in_edges[0]["source"]]
                    if len(in_edges) == 1
                    else pd.concat([node_frames[e["source"]] for e in in_edges], ignore_index=True)
                )
                written = cls._write_dataframe_in_chunks(tgt_cfg, tgt_table, out_df, mode=mode, chunk_size=2000)
                total_written += written
                node_statuses[nid] = "completed"
                targets_executed.append({
                    "nodeId": nid,
                    "label": tgt_data.get("label", nid),
                    "connectionId": tgt_conn_id,
                    "connectionName": tgt_cfg.name,
                    "connectorType": tgt_cfg.connector_type,
                    "table": tgt_table,
                    "mode": mode,
                    "rowsWritten": written,
                })

            duration = round(time.time() - t0, 2)
            rows_rejected = max(0, total_read - total_written)
            res = {
                "jobId": job_id,
                "status": "COMPLETED",
                "durationSec": duration,
                "rowsRead": total_read,
                "rowsWritten": total_written,
                "rowsRejected": rows_rejected,
                "speedRowsPerSec": round(total_read / (duration + 0.001), 1),
                "sourcesRead": source_details,
                "targetsExecuted": targets_executed,
                "nodeStatuses": node_statuses,
            }
            save_job_execution(
                job_id=job_id,
                pipeline_id=None,
                pipeline_name=pipeline_name,
                status="COMPLETED",
                start_time=start_time_iso,
                end_time=datetime.now().isoformat(),
                duration_sec=duration,
                rows_read=total_read,
                rows_written=total_written,
                rows_rejected=rows_rejected,
                metrics=res,
            )
            return res
        except Exception as e:
            duration = round(time.time() - t0, 2)
            save_job_execution(
                job_id=job_id,
                pipeline_id=None,
                pipeline_name=pipeline_name,
                status="FAILED",
                start_time=start_time_iso,
                end_time=datetime.now().isoformat(),
                duration_sec=duration,
                rows_read=total_read,
                rows_written=total_written,
                rows_rejected=total_read,
                error_message=str(e),
            )
            raise RuntimeError(f"DAG Execution Failed: {str(e)}") from e

    @classmethod
    def execute_pipeline(
        cls,
        source_conn_id: str,
        source_table: str,
        target_conn_id: str,
        target_table: str,
        transforms: List[Dict[str, Any]],
        mode: str = "append",
        staging: bool = False,
        progress_callback = None
    ) -> Dict[str, Any]:
        t0 = time.time()
        start_time_iso = datetime.now().isoformat()
        job_id = f"job-{uuid.uuid4().hex[:8]}"

        src_cfg = get_connection(source_conn_id)
        tgt_cfg = get_connection(target_conn_id)
        if not src_cfg or not tgt_cfg:
            raise ValueError("Source or target connection not found.")

        src_conn = get_connector(src_cfg)
        tgt_conn = get_connector(tgt_cfg)

        # Determine effective target table (direct vs isolated staging)
        effective_target = target_table
        stg_table = None
        if staging and tgt_cfg.connector_type.lower() in ("postgresql", "mysql", "sqlite"):
            stg_table = f"_stg_{target_table}_{uuid.uuid4().hex[:6]}"
            effective_target = stg_table

        total_read = 0
        total_written = 0
        lock = _get_target_lock(tgt_cfg, target_table)

        try:
            # If reading from and writing to the exact same SQLite file, finish reading before acquiring write lock
            same_sqlite = (
                src_cfg.connector_type.lower() == "sqlite"
                and tgt_cfg.connector_type.lower() == "sqlite"
                and src_conn._get_path() == tgt_conn._get_path()
            )
            chunk_iter = (
                list(src_conn.read_chunks(source_table, chunk_size=2000))
                if same_sqlite
                else src_conn.read_chunks(source_table, chunk_size=2000)
            )

            with lock:
                for chunk_idx, chunk in enumerate(chunk_iter):
                    total_read += len(chunk)
                    transformed = chunk
                    for t in transforms:
                        transformed = cls.apply_transformations(transformed, t)

                    # Only chunk 0 performs replace; subsequent chunks always append
                    chunk_mode = mode if (chunk_idx == 0 and not stg_table) else "append"
                    written = tgt_conn.write_chunk(effective_target, transformed, mode=chunk_mode)
                    total_written += written

                    if progress_callback:
                        progress_callback({
                            "jobId": job_id,
                            "rowsRead": total_read,
                            "rowsWritten": total_written,
                            "speedRowsPerSec": round(total_read / (time.time() - t0 + 0.001), 1)
                        })

                # If staging was enabled, promote staging table to target
                if stg_table:
                    tgt_type = tgt_cfg.connector_type.lower()
                    if tgt_type == "postgresql":
                        conn = tgt_conn._get_connection()
                        try:
                            if mode == "replace":
                                conn.run(f'DROP TABLE IF EXISTS "public"."{target_table}"')
                                conn.run(f'ALTER TABLE "public"."{stg_table}" RENAME TO "{target_table}"')
                            else:
                                conn.run(f'INSERT INTO "public"."{target_table}" SELECT * FROM "public"."{stg_table}"')
                                conn.run(f'DROP TABLE IF EXISTS "public"."{stg_table}"')
                        finally:
                            conn.close()
                    elif tgt_type == "mysql":
                        conn = tgt_conn._get_connection()
                        try:
                            with conn.cursor() as cur:
                                if mode == "replace":
                                    cur.execute(f"DROP TABLE IF EXISTS `{target_table}`")
                                    cur.execute(f"RENAME TABLE `{stg_table}` TO `{target_table}`")
                                else:
                                    cur.execute(f"INSERT INTO `{target_table}` SELECT * FROM `{stg_table}`")
                                    cur.execute(f"DROP TABLE IF EXISTS `{stg_table}`")
                            conn.commit()
                        finally:
                            conn.close()
                    elif tgt_type == "sqlite":
                        conn = tgt_conn._get_connection()
                        try:
                            with conn:
                                cur = conn.cursor()
                                if mode == "replace":
                                    cur.execute(f"DROP TABLE IF EXISTS {target_table}")
                                    cur.execute(f"ALTER TABLE {stg_table} RENAME TO {target_table}")
                                else:
                                    cur.execute(f"INSERT INTO {target_table} SELECT * FROM {stg_table}")
                                    cur.execute(f"DROP TABLE IF EXISTS {stg_table}")
                        finally:
                            conn.close()

            duration = round(time.time() - t0, 2)
            res = {
                "jobId": job_id,
                "status": "COMPLETED",
                "durationSec": duration,
                "rowsRead": total_read,
                "rowsWritten": total_written,
                "rowsRejected": max(0, total_read - total_written),
                "speedRowsPerSec": round(total_read / (duration + 0.001), 1),
                "stagingUsed": bool(stg_table)
            }
            save_job_execution(
                job_id=job_id,
                pipeline_id=None,
                pipeline_name=f"{source_table} -> {target_table}",
                status="COMPLETED",
                start_time=start_time_iso,
                end_time=datetime.now().isoformat(),
                duration_sec=duration,
                rows_read=total_read,
                rows_written=total_written,
                rows_rejected=max(0, total_read - total_written),
                metrics=res
            )
            return res

        except Exception as e:
            duration = round(time.time() - t0, 2)
            rollback_msg = "No staging used."
            if stg_table:
                rollback_msg = f"Staging table '{stg_table}' cleaned up. Target table '{target_table}' was not modified."
                try:
                    tgt_type = tgt_cfg.connector_type.lower()
                    if tgt_type == "postgresql":
                        conn = tgt_conn._get_connection()
                        try:
                            conn.run(f'DROP TABLE IF EXISTS "public"."{stg_table}"')
                        finally:
                            conn.close()
                    elif tgt_type == "mysql":
                        conn = tgt_conn._get_connection()
                        try:
                            with conn.cursor() as cur:
                                cur.execute(f"DROP TABLE IF EXISTS `{stg_table}`")
                            conn.commit()
                        finally:
                            conn.close()
                    elif tgt_type == "sqlite":
                        conn = tgt_conn._get_connection()
                        try:
                            with conn:
                                conn.execute(f"DROP TABLE IF EXISTS {stg_table}")
                        finally:
                            conn.close()
                except Exception:
                    pass

            save_job_execution(
                job_id=job_id,
                pipeline_id=None,
                pipeline_name=f"{source_table} -> {target_table}",
                status="FAILED",
                start_time=start_time_iso,
                end_time=datetime.now().isoformat(),
                duration_sec=duration,
                rows_read=total_read,
                rows_written=total_written,
                rows_rejected=total_read,
                error_message=f"{str(e)} | Rollback: {rollback_msg}"
            )
            raise RuntimeError(f"ETL Execution Failed: {str(e)} ({rollback_msg})") from e
