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
