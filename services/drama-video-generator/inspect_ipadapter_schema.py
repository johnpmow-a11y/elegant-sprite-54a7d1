#!/usr/bin/env python3
"""Read-only ComfyUI /object_info inspector for standard IP-Adapter Plus.

This tool only performs GET /object_info. It does not install custom nodes,
download model weights, start ComfyUI, or submit a prompt.
"""
from __future__ import annotations

import argparse
import json
from urllib.request import urlopen

TARGET_NODES = (
    "IPAdapterUnifiedLoader",
    "IPAdapterAdvanced",
    "SolidMask",
    "MaskComposite",
)

EXPECTED_REQUIRED = {
    "IPAdapterUnifiedLoader": {"model", "preset"},
    "IPAdapterAdvanced": {
        "model", "ipadapter", "image", "weight", "weight_type",
        "combine_embeds", "start_at", "end_at", "embeds_scaling",
    },
}


def extract_contract(object_info: dict) -> dict:
    if not isinstance(object_info, dict) or not object_info:
        raise ValueError("ComfyUI /object_info response is empty or invalid.")
    nodes = {}
    for name in TARGET_NODES:
        schema = object_info.get(name)
        if not isinstance(schema, dict):
            nodes[name] = {"available": False}
            continue
        inputs = schema.get("input") or {}
        required = inputs.get("required") or {}
        optional = inputs.get("optional") or {}
        nodes[name] = {
            "available": True,
            "required_inputs": sorted(required),
            "optional_inputs": sorted(optional),
            "outputs": list(schema.get("output") or []),
            "output_names": list(schema.get("output_name") or []),
        }

    errors = []
    for name, expected in EXPECTED_REQUIRED.items():
        node = nodes[name]
        if not node["available"]:
            errors.append(f"Required node {name} is not installed.")
            continue
        missing = sorted(expected - set(node["required_inputs"]))
        if missing:
            errors.append(f"{name} is missing expected required inputs: {', '.join(missing)}.")
    advanced = nodes["IPAdapterAdvanced"]
    if advanced["available"] and "attn_mask" not in advanced["optional_inputs"]:
        errors.append("IPAdapterAdvanced does not expose optional attn_mask.")
    return {
        "stage": "standard_ipadapter_plus_schema_capture",
        "read_only": True,
        "nodes": nodes,
        "contract_ok": not errors,
        "errors": errors,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8188")
    parser.add_argument("--output", help="Optional JSON output path; stdout otherwise.")
    args = parser.parse_args()
    url = args.url.rstrip("/") + "/object_info"
    with urlopen(url, timeout=15) as response:
        payload = json.loads(response.read().decode("utf-8"))
    report = extract_contract(payload)
    rendered = json.dumps(report, indent=2)
    if args.output:
        from pathlib import Path
        Path(args.output).write_text(rendered + "\\n", encoding="utf-8")
    print(rendered)
    return 0 if report["contract_ok"] else 2


if __name__ == "__main__":
    raise SystemExit(main())
