import difflib
from typing import List, Dict, Any, Optional
from backend.app.models.schema import ColumnMetadata
from backend.app.services.schema_svc import get_table_details
from backend.app.services.ai_svc import ask_openrouter

SYNONYM_PAIRS = [
    ("id", "code"), ("id", "key"), ("id", "num"), ("id", "identifier"),
    ("customer", "client"), ("customer_id", "client_id"),
    ("first_name", "prenom"), ("last_name", "nom"), ("name", "full_name"),
    ("email", "courriel"), ("email", "mail"), ("phone", "telephone"), ("phone", "tel"),
    ("address", "adresse"), ("city", "ville"), ("country", "pays"),
    ("created_at", "date_creation"), ("created_at", "creation_date"),
    ("updated_at", "date_modification"), ("price", "unit_price"), ("price", "prix"),
    ("amount", "montant"), ("total", "total_amount"), ("quantity", "qty"), ("quantity", "quantite"),
    ("stock", "available_units"), ("status", "statut"), ("desc", "description")
]

def calculate_name_similarity(source_name: str, target_name: str) -> float:
    s = source_name.lower().replace("_", "").replace("-", "")
    t = target_name.lower().replace("_", "").replace("-", "")
    if s == t:
        return 1.0

    # Synonym lookup
    for syn1, syn2 in SYNONYM_PAIRS:
        if (source_name.lower() == syn1 and target_name.lower() == syn2) or \
           (source_name.lower() == syn2 and target_name.lower() == syn1):
            return 0.95

    return difflib.SequenceMatcher(None, s, t).ratio()

def evaluate_type_compatibility(src_type: str, tgt_type: str) -> Tuple_Result:
    s_t = src_type.lower()
    t_t = tgt_type.lower()

    # Exact type match
    if s_t == t_t:
        return ("GREEN", "Compatible data types", 1.0)

    # Integer synonyms (int, integer, bigint, smallint)
    if ("int" in s_t or "integer" in s_t) and ("int" in t_t or "integer" in t_t):
        return ("GREEN", "Compatible integer types", 1.0)

    # Decimal & Numeric exact synonyms
    if ("decimal" in s_t or "numeric" in s_t) and ("decimal" in t_t or "numeric" in t_t):
        return ("GREEN", "Compatible exact numeric decimal types", 1.0)

    # Int to Float / Numeric
    if ("int" in s_t and ("float" in t_t or "double" in t_t or "decimal" in t_t or "numeric" in t_t)):
        return ("GREEN", "Safe implicit numeric widening", 0.95)

    # Float to Int (Risk of truncation)
    if (("float" in s_t or "double" in s_t) and "int" in t_t):
        return ("YELLOW", "Precision loss risk: float to integer rounding", 0.70)

    # To String/Text (Always safe)
    if "text" in t_t or "varchar" in t_t or "string" in t_t or "char" in t_t:
        return ("GREEN", "Safe string cast", 0.90)

    # Date / Timestamp conversion
    if ("date" in s_t or "time" in s_t) and ("date" in t_t or "time" in t_t):
        return ("YELLOW", "Date / timestamp conversion required", 0.85)

    # Incompatible
    return ("RED", f"Potentially incompatible types: {src_type} → {tgt_type}", 0.40)

Tuple_Result = Any

class ColumnMappingProposal:
    def __init__(
        self,
        source_column: str,
        target_column: str,
        source_type: str,
        target_type: str,
        status: str,  # GREEN, YELLOW, RED
        confidence: float,
        reason: str,
        suggested_transformation: Optional[str] = None
    ):
        self.source_column = source_column
        self.target_column = target_column
        self.source_type = source_type
        self.target_type = target_type
        self.status = status
        self.confidence = confidence
        self.reason = reason
        self.suggested_transformation = suggested_transformation

    def to_dict(self):
        return {
            "sourceColumn": self.source_column,
            "targetColumn": self.target_column,
            "sourceType": self.source_type,
            "targetType": self.target_type,
            "status": self.status,
            "confidence": round(self.confidence * 100, 1),
            "reason": self.reason,
            "suggestedTransformation": self.suggested_transformation
        }

def generate_automatic_mapping(
    source_columns: List[Any],
    target_columns: List[Any]
) -> List[Dict[str, Any]]:
    proposals = []
    used_targets = set()

    def get_col_name(c):
        return c.name if hasattr(c, "name") else c.get("name", "")

    def get_col_type(c):
        return c.data_type if hasattr(c, "data_type") else c.get("data_type", "STRING")

    for src_col in source_columns:
        s_name = get_col_name(src_col)
        s_type = get_col_type(src_col)
        best_match = None
        best_score = -1.0
        best_reason = ""
        best_status = "RED"
        suggested_transform = None

        for tgt_col in target_columns:
            t_name = get_col_name(tgt_col)
            t_type = get_col_type(tgt_col)
            if t_name in used_targets:
                continue

            name_sim = calculate_name_similarity(s_name, t_name)
            type_status, type_reason, type_score = evaluate_type_compatibility(s_type, t_type)

            combined_score = (name_sim * 0.7) + (type_score * 0.3)
            if combined_score > best_score:
                best_score = combined_score
                best_match = tgt_col
                best_status = type_status
                if type_status == "YELLOW":
                    suggested_transform = type_reason
                best_reason = f"Name match: {int(name_sim*100)}%. {type_reason}."

        if best_match and best_score >= 0.55:
            t_name = get_col_name(best_match)
            t_type = get_col_type(best_match)
            used_targets.add(t_name)
            proposals.append(ColumnMappingProposal(
                source_column=s_name,
                target_column=t_name,
                source_type=s_type,
                target_type=t_type,
                status=best_status,
                confidence=best_score,
                reason=best_reason,
                suggested_transformation=suggested_transform
            ).to_dict())

    return proposals

async def generate_ai_mapping_proposal(
    source_table_meta: Dict[str, Any],
    target_table_meta: Dict[str, Any]
) -> Dict[str, Any]:
    prompt = (
        "Compare the source and target table schemas below and propose optimal column mappings. "
        "Return a JSON array of mappings with: sourceColumn, targetColumn, confidence (0.0 to 1.0), "
        "status ('GREEN', 'YELLOW', 'RED'), reason, and suggestedTransformation (if any).\n"
        f"SOURCE TABLE:\n{source_table_meta}\n\nTARGET TABLE:\n{target_table_meta}\n"
    )
    res = await ask_openrouter(prompt)
    return res
