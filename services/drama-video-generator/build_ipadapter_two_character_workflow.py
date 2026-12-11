#!/usr/bin/env python3
"""Build and structurally validate a two-reference SD 1.5 IP-Adapter Plus workflow.

This emits a ComfyUI API prompt graph only. It never contacts ComfyUI, downloads
models, installs nodes, or submits a generation job.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

DEFAULTS = {
    "width": 512,
    "height": 512,
    "steps": 24,
    "cfg": 7.0,
    "seed": 1,
    "sampler_name": "euler",
    "scheduler": "normal",
    "adapter_weight": 0.8,
}

# Numeric slots used by links in the generated API graph.
OUTPUT_COUNTS = {
    "CheckpointLoaderSimple": 3,
    "IPAdapterUnifiedLoader": 2,
    "SolidMask": 1,
    "MaskComposite": 1,
    "LoadImage": 2,
    "IPAdapterAdvanced": 1,
    "CLIPTextEncode": 1,
    "EmptyLatentImage": 1,
    "KSampler": 1,
    "VAEDecode": 1,
    "SaveImage": 0,
}

def _link(node_id: int, output: int = 0) -> list[int]:
    return [node_id, output]

def build_workflow(config: dict[str, Any]) -> dict[str, Any]:
    """Return a ComfyUI API-format graph with two independently masked refs."""
    cfg = {**DEFAULTS, **config}
    w, h = int(cfg["width"]), int(cfg["height"])
    a, b = cfg["character_a_region"], cfg["character_b_region"]
    nodes: dict[str, Any] = {}

    def add(node_id: int, class_type: str, inputs: dict[str, Any], title: str) -> None:
        nodes[str(node_id)] = {
            "class_type": class_type,
            "inputs": inputs,
            "_meta": {"title": title},
        }

    # Base model and shared IP-Adapter Plus / CLIP-Vision pipeline.
    add(1, "CheckpointLoaderSimple", {"ckpt_name": cfg["checkpoint"]}, "SD 1.5 checkpoint")
    add(2, "IPAdapterUnifiedLoader", {
        "model": _link(1, 0),
        "preset": "PLUS (high strength)",
    }, "Shared IP-Adapter Plus loader")

    # Each regional mask is a white rectangle composited onto its own black canvas.
    add(3, "SolidMask", {"value": 0.0, "width": w, "height": h}, "Character A black mask base")
    add(4, "SolidMask", {
        "value": 1.0, "width": int(a["width"]), "height": int(a["height"]),
    }, "Character A white region")
    add(5, "MaskComposite", {
        "destination": _link(3), "source": _link(4),
        "x": int(a["x"]), "y": int(a["y"]), "operation": "add",
    }, "Character A attention mask")

    add(6, "SolidMask", {"value": 0.0, "width": w, "height": h}, "Character B black mask base")
    add(7, "SolidMask", {
        "value": 1.0, "width": int(b["width"]), "height": int(b["height"]),
    }, "Character B white region")
    add(8, "MaskComposite", {
        "destination": _link(6), "source": _link(7),
        "x": int(b["x"]), "y": int(b["y"]), "operation": "add",
    }, "Character B attention mask")

    add(9, "LoadImage", {"image": cfg["character_a_image"]}, "Character A reference")
    add(10, "LoadImage", {"image": cfg["character_b_image"]}, "Character B reference")

    # Chain the two masked references over the same base model and adapter.
    common = {
        "ipadapter": _link(2, 1),
        "weight": float(cfg["adapter_weight"]),
        "weight_type": "linear",
        "combine_embeds": "concat",
        "start_at": 0.0,
        "end_at": 1.0,
        "embeds_scaling": "V only",
    }
    add(11, "IPAdapterAdvanced", {
        **common, "model": _link(2, 0), "image": _link(9), "attn_mask": _link(5),
    }, "Apply character A regional reference")
    add(12, "IPAdapterAdvanced", {
        **common, "model": _link(11), "image": _link(10), "attn_mask": _link(8),
    }, "Apply character B regional reference")

    add(13, "CLIPTextEncode", {
        "clip": _link(1, 1), "text": cfg["positive_prompt"],
    }, "Scene prompt")
    add(14, "CLIPTextEncode", {
        "clip": _link(1, 1), "text": cfg["negative_prompt"],
    }, "Negative prompt")
    add(15, "EmptyLatentImage", {
        "width": w, "height": h, "batch_size": 1,
    }, "Output canvas")
    add(16, "KSampler", {
        "model": _link(12), "positive": _link(13), "negative": _link(14),
        "latent_image": _link(15), "seed": int(cfg["seed"]),
        "steps": int(cfg["steps"]), "cfg": float(cfg["cfg"]),
        "sampler_name": cfg["sampler_name"], "scheduler": cfg["scheduler"],
        "denoise": 1.0,
    }, "Generate opening frame")
    add(17, "VAEDecode", {"samples": _link(16), "vae": _link(1, 2)}, "Decode image")
    add(18, "SaveImage", {
        "images": _link(17), "filename_prefix": cfg.get("filename_prefix", "studio/two_character_opening"),
    }, "Save opening frame")

    return nodes

def validate_config(config: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    try:
        w, h = int(config["width"]), int(config["height"])
        if w < 64 or h < 64 or w % 8 or h % 8:
            errors.append("Canvas width and height must be >=64 and divisible by 8.")
        for label in ("character_a_region", "character_b_region"):
            r = config[label]
            x, y, rw, rh = (int(r[k]) for k in ("x", "y", "width", "height"))
            if x < 0 or y < 0 or rw <= 0 or rh <= 0 or x + rw > w or y + rh > h:
                errors.append(f"{label} must be a positive rectangle fully inside the canvas.")
        if not errors:
            a, b = config["character_a_region"], config["character_b_region"]
            overlap_w = min(a["x"] + a["width"], b["x"] + b["width"]) - max(a["x"], b["x"])
            overlap_h = min(a["y"] + a["height"], b["y"] + b["height"]) - max(a["y"], b["y"])
            if overlap_w > 0 and overlap_h > 0:
                errors.append("Character attention-mask rectangles must not overlap.")
        if not str(config["checkpoint"]).strip():
            errors.append("A local SD 1.5 checkpoint filename is required.")
        for key in ("character_a_image", "character_b_image", "positive_prompt"):
            if not str(config[key]).strip():
                errors.append(f"{key} must not be empty.")
        if not str(config.get("negative_prompt", "")).strip():
            errors.append("negative_prompt must not be empty.")
    except (KeyError, TypeError, ValueError):
        errors.append("Configuration is missing required fields or has invalid numeric values.")
    return errors

def validate_graph(graph: dict[str, Any]) -> list[str]:
    """Check all links point to existing nodes and expected graph topology is intact."""
    errors: list[str] = []
    for node_id, node in graph.items():
        for input_name, value in node.get("inputs", {}).items():
            if isinstance(value, list) and len(value) == 2 and all(isinstance(v, int) for v in value):
                source, output = str(value[0]), value[1]
                if source not in graph:
                    errors.append(f"Node {node_id}.{input_name} references missing node {source}.")
                elif output < 0:
                    errors.append(f"Node {node_id}.{input_name} has a negative output index.")
                else:
                    source_type = graph[source].get("class_type")
                    output_count = OUTPUT_COUNTS.get(source_type)
                    if output_count is None:
                        errors.append(f"Node {node_id}.{input_name} references unsupported source node type {source_type!r}.")
                    elif output >= output_count:
                        errors.append(
                            f"Node {node_id}.{input_name} requests output slot {output} "
                            f"from {source_type}, which has {output_count} output slot(s)."
                        )
    if graph.get("11", {}).get("inputs", {}).get("model") != [2, 0]:
        errors.append("Character A adapter must start from the shared loader model output.")
    if graph.get("12", {}).get("inputs", {}).get("model") != [11, 0]:
        errors.append("Character B adapter must chain from character A adapter output.")
    if graph.get("11", {}).get("inputs", {}).get("attn_mask") != [5, 0]:
        errors.append("Character A adapter must use its own regional mask.")
    if graph.get("12", {}).get("inputs", {}).get("attn_mask") != [8, 0]:
        errors.append("Character B adapter must use its own regional mask.")
    if graph.get("11", {}).get("inputs", {}).get("ipadapter") != [2, 1] or graph.get("12", {}).get("inputs", {}).get("ipadapter") != [2, 1]:
        errors.append("Both adapters must share the unified loader IP-Adapter output.")
    if graph.get("16", {}).get("inputs", {}).get("model") != [12, 0]:
        errors.append("Sampler must use the model after both regional adapters.")
    return errors

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", required=True, help="JSON config file")
    parser.add_argument("--output", required=True, help="Output workflow JSON path")
    args = parser.parse_args()
    config = json.loads(Path(args.config).read_text(encoding="utf-8"))
    errors = validate_config(config)
    if errors:
        raise SystemExit("\n".join(errors))
    graph = build_workflow(config)
    errors = validate_graph(graph)
    if errors:
        raise SystemExit("\n".join(errors))
    Path(args.output).write_text(json.dumps(graph, indent=2) + "\n", encoding="utf-8")
    print(f"Validated static workflow written to {args.output}; no generation was submitted.")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
