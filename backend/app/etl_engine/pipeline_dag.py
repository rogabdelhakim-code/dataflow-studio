from typing import List, Dict, Any, Optional, Set
from collections import defaultdict, deque

class DAGValidationError:
    def __init__(self, node_id: str, level: str, message: str, details: Optional[str] = None):
        self.node_id = node_id
        self.level = level  # "ERROR" or "WARNING"
        self.message = message
        self.details = details

    def to_dict(self):
        return {
            "nodeId": self.node_id,
            "level": self.level,
            "message": self.message,
            "details": self.details
        }

class PipelineDAGValidator:
    @classmethod
    def validate(cls, nodes: List[Dict[str, Any]], edges: List[Dict[str, Any]]) -> Dict[str, Any]:
        errors: List[DAGValidationError] = []
        node_map = {n["id"]: n for n in nodes}
        adj_list: Dict[str, List[str]] = defaultdict(list)
        in_degree: Dict[str, int] = {n["id"]: 0 for n in nodes}

        for e in edges:
            src = e.get("source")
            tgt = e.get("target")
            if src and tgt and src in node_map and tgt in node_map:
                adj_list[src].append(tgt)
                in_degree[tgt] += 1

        # 1. Check for missing Source and Target nodes
        source_nodes = [n for n in nodes if n.get("type") == "source" or n.get("data", {}).get("category") == "source"]
        target_nodes = [n for n in nodes if n.get("type") == "target" or n.get("data", {}).get("category") == "target"]

        if not source_nodes:
            errors.append(DAGValidationError(
                node_id="root",
                level="ERROR",
                message="Pipeline is missing a Source node.",
                details="Add at least one Source node (e.g. SQLite, PostgreSQL, CSV)."
            ))

        if not target_nodes:
            errors.append(DAGValidationError(
                node_id="root",
                level="ERROR",
                message="Pipeline is missing a Target node.",
                details="Add at least one Target node (e.g. PostgreSQL, SQLite, Excel)."
            ))

        # 2. Check for Disconnected Nodes
        connected_nodes: Set[str] = set()
        for e in edges:
            if e.get("source"): connected_nodes.add(e["source"])
            if e.get("target"): connected_nodes.add(e["target"])

        for n in nodes:
            if len(nodes) > 1 and n["id"] not in connected_nodes:
                errors.append(DAGValidationError(
                    node_id=n["id"],
                    level="WARNING",
                    message=f"Node '{n.get('data', {}).get('label', n['id'])}' is disconnected from the data flow.",
                    details="Connect this node or remove it from the canvas."
                ))

        # 3. Detect Cycles (Circular Dependencies) using Kahn's Algorithm
        queue = deque([n_id for n_id, deg in in_degree.items() if deg == 0])
        visited_count = 0
        sorted_order: List[str] = []

        while queue:
            curr = queue.popleft()
            visited_count += 1
            sorted_order.append(curr)
            for neighbor in adj_list[curr]:
                in_degree[neighbor] -= 1
                if in_degree[neighbor] == 0:
                    queue.append(neighbor)

        if visited_count < len(nodes):
            errors.append(DAGValidationError(
                node_id="root",
                level="ERROR",
                message="Circular dependency detected in pipeline graph.",
                details="ETL pipelines must form a Directed Acyclic Graph (DAG) without loops."
            ))

        # 4. Check Node Configurations & Wiring Completeness
        incoming_count: Dict[str, int] = defaultdict(int)
        for e in edges:
            src, tgt = e.get("source"), e.get("target")
            if src in node_map and tgt in node_map:
                incoming_count[tgt] += 1

        for n in nodes:
            data = n.get("data", {})
            cat = data.get("category", n.get("type", ""))
            n_in = incoming_count[n["id"]]
            
            if cat == "source":
                if not data.get("connectionId") or not data.get("table"):
                    errors.append(DAGValidationError(
                        node_id=n["id"],
                        level="ERROR",
                        message=f"Source node '{data.get('label')}' is missing Connection or Table selection."
                    ))

            elif cat == "target":
                if not data.get("connectionId") or not data.get("table"):
                    errors.append(DAGValidationError(
                        node_id=n["id"],
                        level="ERROR",
                        message=f"Target node '{data.get('label')}' is missing Connection or Target Table name."
                    ))
                elif len(nodes) > 1 and n_in == 0:
                    errors.append(DAGValidationError(
                        node_id=n["id"],
                        level="WARNING",
                        message=f"Target node '{data.get('label')}' has no incoming wire and will be skipped."
                    ))

            elif cat == "transform":
                t_type = str(data.get("transformType") or "").lower()
                if not t_type:
                    errors.append(DAGValidationError(
                        node_id=n["id"],
                        level="WARNING",
                        message=f"Transform node '{data.get('label')}' has no operation configured."
                    ))
                elif t_type in ("join", "union", "lookup") and n_in < 2:
                    errors.append(DAGValidationError(
                        node_id=n["id"],
                        level="WARNING",
                        message=f"{t_type.capitalize()} node '{data.get('label')}' needs 2 incoming wires (top = Left input, bottom = Right input)."
                    ))

        is_valid = not any(e.level == "ERROR" for e in errors)

        return {
            "isValid": is_valid,
            "errors": [e.to_dict() for e in errors],
            "executionOrder": sorted_order if is_valid else [],
            "totalNodes": len(nodes),
            "totalEdges": len(edges)
        }
