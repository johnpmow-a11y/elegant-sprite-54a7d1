import importlib.util
import unittest
from pathlib import Path

SCRIPT = Path(__file__).with_name("build_ipadapter_two_character_workflow.py")
SPEC = importlib.util.spec_from_file_location("build_ipadapter_two_character_workflow", SCRIPT)
builder = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(builder)


def config():
    return {
        "checkpoint": "sd15_fp16.safetensors",
        "character_a_image": "character_a.png",
        "character_b_image": "character_b.png",
        "positive_prompt": "Two people talking in a warmly lit restaurant.",
        "negative_prompt": "blurry, distorted, extra limbs, text, watermark",
        "width": 512,
        "height": 512,
        "character_a_region": {"x": 16, "y": 32, "width": 224, "height": 448},
        "character_b_region": {"x": 272, "y": 32, "width": 224, "height": 448},
    }



def contract_field(kind):
    return [kind, {}]


def combo_field(*choices):
    return [list(choices), {}]


def object_info_contract():
    return {
        "CheckpointLoaderSimple": {"input": {"required": {"ckpt_name": combo_field("sd15_fp16.safetensors")}}, "output": ["MODEL", "CLIP", "VAE"]},
        "IPAdapterUnifiedLoader": {"input": {"required": {"model": contract_field("MODEL"), "preset": combo_field("PLUS (high strength)")}}, "output": ["MODEL", "IPADAPTER"]},
        "SolidMask": {"input": {"required": {"value": contract_field("FLOAT"), "width": contract_field("INT"), "height": contract_field("INT")}}, "output": ["MASK"]},
        "MaskComposite": {"input": {"required": {"destination": contract_field("MASK"), "source": contract_field("MASK"), "x": contract_field("INT"), "y": contract_field("INT"), "operation": combo_field("add")}}, "output": ["MASK"]},
        "LoadImage": {"input": {"required": {"image": combo_field("character_a.png", "character_b.png")}}, "output": ["IMAGE", "MASK"]},
        "IPAdapterAdvanced": {"input": {"required": {"model": contract_field("MODEL"), "ipadapter": contract_field("IPADAPTER"), "image": contract_field("IMAGE"), "weight": contract_field("FLOAT"), "weight_type": combo_field("linear"), "combine_embeds": combo_field("concat"), "start_at": contract_field("FLOAT"), "end_at": contract_field("FLOAT"), "embeds_scaling": combo_field("V only")}, "optional": {"attn_mask": contract_field("MASK")}}, "output": ["MODEL"]},
        "CLIPTextEncode": {"input": {"required": {"clip": contract_field("CLIP"), "text": contract_field("STRING")}}, "output": ["CONDITIONING"]},
        "EmptyLatentImage": {"input": {"required": {"width": contract_field("INT"), "height": contract_field("INT"), "batch_size": contract_field("INT")}}, "output": ["LATENT"]},
        "KSampler": {"input": {"required": {"model": contract_field("MODEL"), "positive": contract_field("CONDITIONING"), "negative": contract_field("CONDITIONING"), "latent_image": contract_field("LATENT"), "seed": contract_field("INT"), "steps": contract_field("INT"), "cfg": contract_field("FLOAT"), "sampler_name": combo_field("euler"), "scheduler": combo_field("normal"), "denoise": contract_field("FLOAT")}}, "output": ["LATENT"]},
        "VAEDecode": {"input": {"required": {"samples": contract_field("LATENT"), "vae": contract_field("VAE")}}, "output": ["IMAGE"]},
        "SaveImage": {"input": {"required": {"images": contract_field("IMAGE"), "filename_prefix": contract_field("STRING")}}, "output": []},
    }


class TwoCharacterWorkflowTests(unittest.TestCase):
    def test_valid_config_builds_expected_graph(self):
        cfg = config()
        self.assertEqual(builder.validate_config(cfg), [])
        graph = builder.build_workflow(cfg)
        self.assertEqual(builder.validate_graph(graph), [])
        self.assertEqual(graph["2"]["inputs"]["preset"], "PLUS (high strength)")
        self.assertEqual(graph["11"]["inputs"]["attn_mask"], [5, 0])
        self.assertEqual(graph["12"]["inputs"]["attn_mask"], [8, 0])
        self.assertEqual(graph["11"]["inputs"]["model"], [2, 0])
        self.assertEqual(graph["12"]["inputs"]["model"], [11, 0])
        self.assertEqual(graph["11"]["inputs"]["ipadapter"], [2, 1])
        self.assertEqual(graph["12"]["inputs"]["ipadapter"], [2, 1])
        self.assertEqual(graph["16"]["inputs"]["model"], [12, 0])
        self.assertEqual(graph["16"]["inputs"]["denoise"], 1.0)


    def test_graph_matches_node_input_types_and_combo_values(self):
        graph = builder.build_workflow(config())
        errors = builder.validate_graph_against_object_info(graph, object_info_contract())
        self.assertEqual(errors, [])

    def test_graph_rejects_mismatched_link_type(self):
        graph = builder.build_workflow(config())
        graph["13"]["inputs"]["clip"] = [1, 0]
        errors = builder.validate_graph_against_object_info(graph, object_info_contract())
        self.assertTrue(any("expects CLIP" in error and "is MODEL" in error for error in errors))

    def test_graph_accepts_new_style_combo_schema(self):
        graph = builder.build_workflow(config())
        info = object_info_contract()
        info["IPAdapterUnifiedLoader"]["input"]["required"]["preset"] = [
            "COMBO", {"options": ["PLUS (high strength)", "STANDARD"]}
        ]
        self.assertEqual(builder.validate_graph_against_object_info(graph, info), [])

    def test_graph_rejects_new_style_invalid_combo(self):
        graph = builder.build_workflow(config())
        graph["2"]["inputs"]["preset"] = "NOT A REAL PRESET"
        info = object_info_contract()
        info["IPAdapterUnifiedLoader"]["input"]["required"]["preset"] = [
            "COMBO", {"options": ["PLUS (high strength)", "STANDARD"]}
        ]
        errors = builder.validate_graph_against_object_info(graph, info)
        self.assertTrue(any("not in the installed choices" in error for error in errors))

    def test_graph_rejects_missing_required_input(self):
        graph = builder.build_workflow(config())
        del graph["2"]["inputs"]["preset"]
        errors = builder.validate_graph_against_object_info(graph, object_info_contract())
        self.assertTrue(any("missing required input 'preset'" in error for error in errors))

    def test_graph_rejects_unavailable_node_class(self):
        graph = builder.build_workflow(config())
        graph["2"]["class_type"] = "MissingCustomNode"
        errors = builder.validate_graph_against_object_info(graph, object_info_contract())
        self.assertTrue(any("unavailable ComfyUI node 'MissingCustomNode'" in error for error in errors))

    def test_graph_rejects_unknown_input_and_invalid_combo(self):
        graph = builder.build_workflow(config())
        graph["2"]["inputs"]["preset"] = "NOT A REAL PRESET"
        graph["2"]["inputs"]["unexpected"] = "value"
        errors = builder.validate_graph_against_object_info(graph, object_info_contract())
        self.assertTrue(any("not in the installed choices" in error for error in errors))
        self.assertTrue(any("unknown input 'unexpected'" in error for error in errors))

    def test_overlapping_regions_rejected(self):
        cfg = config()
        cfg["character_b_region"]["x"] = 200
        self.assertTrue(any("must not overlap" in e for e in builder.validate_config(cfg)))

    def test_region_outside_canvas_rejected(self):
        cfg = config()
        cfg["character_b_region"]["x"] = 400
        self.assertTrue(any("fully inside" in e for e in builder.validate_config(cfg)))

    def test_canvas_must_be_latent_aligned(self):
        cfg = config()
        cfg["width"] = 510
        self.assertTrue(any("divisible by 8" in e for e in builder.validate_config(cfg)))

    def test_graph_rejects_broken_character_chain(self):
        graph = builder.build_workflow(config())
        graph["12"]["inputs"]["model"] = [2, 0]
        self.assertTrue(any("must chain" in e for e in builder.validate_graph(graph)))

    def test_graph_rejects_missing_node_link(self):
        graph = builder.build_workflow(config())
        graph["11"]["inputs"]["image"] = [999, 0]
        self.assertTrue(any("missing node 999" in e for e in builder.validate_graph(graph)))

    def test_graph_rejects_out_of_range_output_slot(self):
        graph = builder.build_workflow(config())
        graph["11"]["inputs"]["model"] = [2, 9]
        self.assertTrue(any("requests output slot 9" in e for e in builder.validate_graph(graph)))


if __name__ == "__main__":
    unittest.main()
