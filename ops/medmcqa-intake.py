#!/usr/bin/env python3
"""Verify a private MedMCQA intake, compare it with Recall, and build an authoring queue."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from uuid import UUID

from source_policy import approval_record, check_medmcqa_policy, load_object, nonblank

ROOT = Path(__file__).resolve().parent.parent
OPS = ROOT / "ops"
COLUMNS = ["id", "question", "opa", "opb", "opc", "opd", "cop",
           "choice_type", "subject_name", "topic_name"]
KEY_BASE = {"train": 0, "validation": 0, "test": None}


def private_path(path, what):
    resolved = path.resolve()
    if resolved.is_relative_to(ROOT):
        raise ValueError(f"{what} must be outside the checkout")
    return resolved


def sha256(handle):
    digest = hashlib.sha256()
    while chunk := handle.read(1024 * 1024):
        digest.update(chunk)
    return digest.hexdigest()


def validate(manifest_path, approval_path):
    """Check the approval and scope before opening any Parquet file."""
    manifest_path = private_path(manifest_path, "Manifest")
    approval_path = private_path(approval_path, "Approval")
    raw = manifest_path.read_bytes()
    manifest = json.loads(raw)
    if not isinstance(manifest, dict):
        raise ValueError("Expected an intake manifest object")
    source_id = manifest.get("sourceId")
    revision = manifest.get("revision")
    scope = manifest.get("scope")
    if (manifest.get("schema") != "recall-medmcqa-parquet/1"
            or not isinstance(source_id, str) or not nonblank(revision)
            or scope not in ("complete", "subset")):
        raise ValueError("Expected a pinned MedMCQA Parquet manifest")
    permission, role = check_medmcqa_policy(ROOT, manifest, hashlib.sha256(raw).hexdigest(), approval_path)
    splits = manifest.get("splits")
    if not isinstance(splits, list) or not splits or len(splits) > 3:
        raise ValueError("Expected one to three unique split declarations")
    paths, specs = set(), {}
    for spec in splits:
        if not isinstance(spec, dict):
            raise ValueError("Invalid split declaration")
        name, filename = spec.get("name"), spec.get("file")
        rows, digest = spec.get("rows"), spec.get("sha256")
        if (not isinstance(name, str) or name not in KEY_BASE or name in specs
                or not nonblank(filename) or Path(filename).name != filename
                or Path(filename).suffix != ".parquet" or type(rows) is not int or rows < 1
                or not isinstance(digest, str) or len(digest) != 64
                or any(c not in "0123456789abcdef" for c in digest)):
            raise ValueError("Split declarations need valid name, local Parquet file, row count and SHA-256")
        path = private_path(manifest_path.parent / filename, "Split")
        if path.parent != manifest_path.parent or path in paths:
            raise ValueError("Split files must be distinct and in the manifest directory")
        paths.add(path)
        specs[name] = (path, rows, digest)
    if scope == "complete" and set(specs) != set(KEY_BASE):
        raise ValueError("Complete scope requires train, validation and test")
    return manifest, permission, role, specs


def convert(manifest, permission, role, specs, staging):
    import pyarrow.parquet as pq

    identities = set()
    converted = []
    conversions = []
    for name, (path, expected_rows, expected_hash) in sorted(specs.items()):
        file = staging / f"{name}.jsonl"
        with path.open("rb") as handle, file.open("w", encoding="utf-8") as out:
            if sha256(handle) != expected_hash:
                raise ValueError(f"{name}: Parquet checksum mismatch")
            handle.seek(0)
            table = pq.ParquetFile(handle)
            schema = table.schema_arrow
            if not set(COLUMNS) <= set(schema.names) or len(set(schema.names)) != len(schema.names):
                raise ValueError(f"{name}: missing or ambiguous Parquet columns")
            if table.metadata.num_rows != expected_rows:
                raise ValueError(f"{name}: Parquet row count mismatch")
            count = 0
            for batch in table.iter_batches(batch_size=4096, columns=COLUMNS):
                for row in batch.to_pylist():
                    identity = row["id"]
                    try:
                        if type(identity) is not str or str(UUID(identity)) != identity:
                            raise ValueError
                    except (AttributeError, ValueError):
                        raise ValueError(f"{name}: invalid source UUID at row {count + 1}") from None
                    if identity in identities:
                        raise ValueError(f"{name}: repeated source UUID at row {count + 1}")
                    identities.add(identity)
                    if name == "test" and (type(row["cop"]) is not int or row["cop"] != -1):
                        raise ValueError(f"{name}: expected withheld key at row {count + 1}")
                    out.write(json.dumps(row, sort_keys=True, ensure_ascii=True, allow_nan=False) + "\n")
                    count += 1
            if count != expected_rows:
                raise ValueError(f"{name}: decoded row count mismatch")
            # Verify the already-open source again before accepting derived output.
            handle.seek(0)
            if sha256(handle) != expected_hash:
                raise ValueError(f"{name}: Parquet changed during conversion")
        with file.open("rb") as handle:
            converted.append({"name": name, "file": file.name, "rows": count,
                              "sha256": sha256(handle), "keyBase": KEY_BASE[name]})
        conversions.append({"name": name, "rows": count, "parquetSha256": expected_hash})
    comparand = staging / "comparison-input.json"
    converted_manifest = {
        "dataset": "MedMCQA", "sourceId": manifest["sourceId"], "revision": manifest["revision"],
        "scope": manifest["scope"], "format": "medmcqa-jsonl", "permissionRef": permission,
        "privateProcessingAuthorized": True, "splits": converted,
    }
    raw = json.dumps(converted_manifest).encode()
    comparand.write_bytes(raw)
    receipt = staging / "comparison-approval.json"
    receipt.write_text(json.dumps(approval_record(converted_manifest, hashlib.sha256(raw).hexdigest(),
                                                   permission, role)), encoding="utf-8")
    return comparand, receipt, conversions


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", required=True, type=Path)
    parser.add_argument("--approval", required=True, type=Path)
    parser.add_argument("--output-dir", required=True, type=Path)
    parser.add_argument("--recall-dir", type=Path, default=ROOT / "data/content/normalized")
    parser.add_argument("--release-snapshot", type=Path)
    parser.add_argument("--jobs", default=1, type=int)
    args = parser.parse_args(argv)
    os.umask(0o077)
    try:
        output = private_path(args.output_dir, "Output")
        if output.exists() or not output.parent.is_dir():
            raise ValueError("Output must be a new directory under an existing private directory")
        if not 1 <= args.jobs <= (os.cpu_count() or 1):
            raise ValueError("--jobs must be between 1 and the number of visible CPUs")
        manifest, permission, role, specs = validate(args.manifest, args.approval)
        with tempfile.TemporaryDirectory(dir=output.parent, prefix=".recall-intake-") as temp:
            root = Path(temp)
            staging = root / "private"
            staging.mkdir()
            result = root / "result"
            result.mkdir()
            comparand, receipt, sources = convert(manifest, permission, role, specs, staging)
            cmd = [sys.executable, "-B", str(OPS / "compare-question-banks.py"),
                   "--recall-dir", str(args.recall_dir), "--medmcqa-manifest", str(comparand),
                   "--medmcqa-approval", str(receipt), "--output-dir", str(result / "comparison"),
                   "--jobs", str(args.jobs)]
            if args.release_snapshot is not None:
                cmd += ["--release-snapshot", str(args.release_snapshot)]
            subprocess.run(cmd, check=True)
            subprocess.run([sys.executable, "-B", str(OPS / "build-writing-queue.py"),
                            "--recall-dir", str(args.recall_dir), "--comparison", str(result / "comparison"),
                            "--output-dir", str(result / "writing")], check=True)
            report = load_object(result / "comparison/report.json")
            count = sum(s["rows"] for s in sources)
            if report["byBank"]["medmcqa"]["rows"] != count:
                raise ValueError("Comparison did not account for every external row")
            (result / "intake.json").write_text(json.dumps({
                "schema": "recall-medmcqa-intake/1", "runId": report["runId"],
                "sourceId": manifest["sourceId"], "revision": manifest["revision"],
                "scope": manifest["scope"], "splits": sources, "externalRows": count,
                "learnerItemsImported": 0,
            }, indent=2, sort_keys=True) + "\n", encoding="utf-8")
            if output.exists():
                raise ValueError("Output already exists")
            result.rename(output)
        return 0
    except ImportError:
        parser.exit(1, "Intake failed: install the reviewed PyArrow dependency first.\n")
    except subprocess.CalledProcessError:
        parser.exit(1, "Intake failed: no final output was created.\n")
    except (OSError, ValueError) as error:
        # Most parse errors are controlled above; JSONDecodeError can echo inputs in some parsers.
        reason = ("unreadable private inputs" if isinstance(error, (OSError, json.JSONDecodeError))
                  else str(error))
        parser.exit(1, f"Intake failed: {reason}\n")


if __name__ == "__main__":
    sys.exit(main())
