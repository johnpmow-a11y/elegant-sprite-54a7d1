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
    "CheckpointLoaderSimple",
    "LoadImage",
    "CLIPTextEncode",
    "EmptyLatentImage",
    "KSampler",
    "VAEDecode",
    "SaveImage",
)

EXPECTED_REQUIRED = {
    "IPAdapterUnifiedLoader": {"model", "preset"},
    "IPAdapterAdvanced": {
        "model", "ipadapter", "image", "weight", "weight_type",
        "combine_embeds", "start_at", "end_at", "embeds_scaling",
    },
    "SolidMask": {"value", "width", "height"},
    "MaskComposite": {"destination", "source", "x", "y", "operation"},
    "CheckpointLoaderSimple": {"ckpt_name"},
    "LoadImage": {"image"},
    "CLIPTextEncode": {"clip", "text"},
    "EmptyLatentImage": {"width", "height", "batch_size"},
    "KSampler": {"model", "positive", "negative", "latent_image", "seed", "steps", "cfg", "sampler_name", "scheduler", "denoise"},
    "VAEDecode": {"samples", "vae"},
    "SaveImage": {"images", "filename_prefix"},
}
EXPECTED_OUTPUTS = {
    # Output order matters: ComfyUI API links use numeric output slots.
    "IPAdapterUnifiedLoader": ["MODEL", "IPADAPTER"],
    "IPAdapterAdvanced": ["MODEL"],
    "SolidMask": ["MASK"],
    "MaskComposite": ["MASK"],
    "CheckpointLoaderSimple": ["MODEL", "CLIP", "VAE"],
    "LoadImage": ["IMAGE", "MASK"],
    "CLIPTextEncode": ["CONDITIONING"],
    "EmptyLatentImage": ["LATENT"],
    "KSampler": ["LATENT"],
    "VAEDecode": ["IMAGE"],
    "SaveImage": [],
}
REQUIRED_PRESET = "PLUS (high strength)"


def _combo_options(field_schema) -> list[str]:
    """Extract ComfyUI COMBO options without assuming every field is a combo."""
    if not isinstance(field_schema, (list, tuple)) or not field_schema:
        return []
    # Classic /object_info encodes COMBO choices as [choices, metadata].
    # Newer schema adapters may encode them as ["COMBO", {"options": choices}].
    first = field_schema[0]
    if isinstance(first, (list, tuple)):
        return [str(value) for value in first]
    if len(field_schema) < 2 or not isinstance(field_schema[1], dict):
        return []
    options = field_schema[1].get("options")
    return [str(value) for value in options] if isinstance(options, (list, tuple)) else []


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
        if name == "IPAdapterUnifiedLoader":
            nodes[name]["preset_options"] = _combo_options(required.get("preset"))
        if name == "MaskComposite":
            nodes[name]["operation_options"] = _combo_options(required.get("operation"))

    errors = []
    for name, expected in EXPECTED_REQUIRED.items():
        node = nodes[name]
        if not node["available"]:
            errors.append(f"Required node {name} is not installed.")
            continue
        missing = sorted(expected - set(node["required_inputs"]))
        if missing:
            errors.append(f"{name} is missing expected required inputs: {', '.join(missing)}.")
        expected_outputs = EXPECTED_OUTPUTS[name]
        actual_outputs = node["outputs"]
        if actual_outputs != expected_outputs:
            errors.append(
                f"{name} output slots must be {expected_outputs!r}; got {actual_outputs!r}."
            )

    loader = nodes["IPAdapterUnifiedLoader"]
    if loader["available"] and REQUIRED_PRESET not in loader.get("preset_options", []):
        errors.append(
            f"IPAdapterUnifiedLoader does not expose required preset {REQUIRED_PRESET!r}."
        )
    composite = nodes["MaskComposite"]
    if composite["available"] and "add" not in composite.get("operation_options", []):
        errors.append("MaskComposite does not expose the required 'add' operation.")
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
    parser.add_argument("--output", help="Optional contract report JSON output path; stdout otherwise.")
    parser.add_argument("--raw-output", help="Optional path to save the raw /object_info JSON for offline graph validation.")
    args = parser.parse_args()
    url = args.url.rstrip("/") + "/object_info"
    with urlopen(url, timeout=15) as response:
        payload = json.loads(response.read().decode("utf-8"))
    report = extract_contract(payload)
    if args.raw_output:
        from pathlib import Path
        Path(args.raw_output).write_text(json.dumps(payload, indent=2) + "\\n", encoding="utf-8")
    rendered = json.dumps(report, indent=2)
    if args.output:
        from pathlib import Path
        Path(args.output).write_text(rendered + "\n", encoding="utf-8")
    print(rendered)
    return 0 if report["contract_ok"] else 2


if __name__ == "__main__":
    raise SystemExit(main())
