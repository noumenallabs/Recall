"""Registry and scope checks for private MedMCQA processing, not rights verification."""
import csv
import hashlib
import json
from pathlib import Path

SOURCE_IDS = {"S065", "S066", "S067", "S222"}


def nonblank(value):
    return isinstance(value, str) and bool(value.strip())


def load_object(path):
    value = json.loads(path.read_bytes())
    if not isinstance(value, dict):
        raise ValueError("Expected a JSON object")
    return value


def approval_record(manifest, manifest_hash, permission, role):
    return {
        "schema": "recall-source-approval/1",
        "use": "private_processing",
        "sourceId": manifest.get("sourceId"),
        "revision": manifest.get("revision"),
        "manifestSha256": manifest_hash,
        "approvedByRole": role,
        "permissionRef": permission,
    }


def check_medmcqa_policy(root: Path, manifest: dict, manifest_hash: str, approval_path: Path):
    """Call before opening split files; an evidence reference is an operator attestation."""
    source_id, revision = manifest.get("sourceId"), manifest.get("revision")
    if not isinstance(source_id, str) or source_id not in SOURCE_IDS or not nonblank(revision):
        raise ValueError("The approval must name a registered MedMCQA source and revision")
    with (root / "data/sources.csv").open(encoding="utf-8", newline="") as handle:
        declared = [r for r in csv.DictReader(handle)
                    if r.get("source_id") == source_id and r.get("intended_use") == "eval-only"]
    if len(declared) != 1 or declared[0].get("rights_status") not in ("private_processing", "redistributable"):
        raise ValueError(f"{source_id} has no recorded private-processing permission in Recall")

    try:
        approval = load_object(approval_path)
    except (OSError, ValueError):
        raise ValueError("A readable private-processing approval is required") from None
    referenced = approval.get("permissionRef")
    role = approval.get("approvedByRole")
    if (role not in ("founder", "medical_lead") or not nonblank(referenced)
            or any(approval.get(k) != value for k, value in
                   approval_record(manifest, manifest_hash, referenced, role).items())):
        raise ValueError("A scoped founder or medical-lead private-processing approval is required")
    return referenced, role
