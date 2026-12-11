import importlib.util
import unittest
from pathlib import Path

SCRIPT = Path(__file__).with_name("inspect_ipadapter_schema.py")
SPEC = importlib.util.spec_from_file_location("inspect_ipadapter_schema", SCRIPT)
inspector = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(inspector)


def node(required, optional=None, outputs=None, names=None):
    return {
        "input": {
            "required": required,
            "optional": optional or {},
        },
        "output": outputs if outputs is not None else ["MODEL"],
        "output_name": names if names is not None else ["model"],
    }


class IPAdapterSchemaInspectorTests(unittest.TestCase):
    def fixture(self):
        return {
            "IPAdapterUnifiedLoader": node(
                {
                    "model": ["MODEL"],
                    "preset": [["STANDARD", "PLUS (high strength)"], {"default": "STANDARD"}],
                },
                outputs=["MODEL", "IPADAPTER"],
                names=["model", "ipadapter"],
            ),
            "IPAdapterAdvanced": node(
                {key: [] for key in (
                    "model", "ipadapter", "image", "weight", "weight_type",
                    "combine_embeds", "start_at", "end_at", "embeds_scaling",
                )},
                {"attn_mask": [], "image_negative": [], "clip_vision": []},
                outputs=["MODEL"],
            ),
            "SolidMask": node(
                {key: [] for key in ("value", "width", "height")},
                outputs=["MASK"],
                names=["mask"],
            ),
            "MaskComposite": node(
                {
                    **{key: [] for key in ("destination", "source", "x", "y")},
                    "operation": [["multiply", "add", "subtract", "and", "or", "xor"], {}],
                },
                outputs=["MASK"],
                names=["mask"],
            ),
            "CheckpointLoaderSimple": node({"ckpt_name": []}, outputs=["MODEL", "CLIP", "VAE"]),
            "LoadImage": node({"image": []}, outputs=["IMAGE", "MASK"]),
            "CLIPTextEncode": node({"clip": [], "text": []}, outputs=["CONDITIONING"]),
            "EmptyLatentImage": node({"width": [], "height": [], "batch_size": []}, outputs=["LATENT"]),
            "KSampler": node({key: [] for key in (
                "model", "positive", "negative", "latent_image", "seed", "steps",
                "cfg", "sampler_name", "scheduler", "denoise",
            )}, outputs=["LATENT"]),
            "VAEDecode": node({"samples": [], "vae": []}, outputs=["IMAGE"]),
            "SaveImage": node({"images": [], "filename_prefix": []}, outputs=[]),
        }

    def test_standard_nodes_and_mask_contract_pass(self):
        report = inspector.extract_contract(self.fixture())
        self.assertTrue(report["contract_ok"], report["errors"])
        self.assertIn("attn_mask", report["nodes"]["IPAdapterAdvanced"]["optional_inputs"])
        self.assertIn(
            "PLUS (high strength)",
            report["nodes"]["IPAdapterUnifiedLoader"]["preset_options"],
        )
        self.assertIn("add", report["nodes"]["MaskComposite"]["operation_options"])
        self.assertEqual(report["nodes"]["MaskComposite"]["outputs"], ["MASK"])

    def test_missing_mask_input_fails_closed(self):
        info = self.fixture()
        info["IPAdapterAdvanced"]["input"]["optional"].pop("attn_mask")
        report = inspector.extract_contract(info)
        self.assertFalse(report["contract_ok"])
        self.assertTrue(any("attn_mask" in error for error in report["errors"]))

    def test_missing_required_node_fails_closed(self):
        info = self.fixture()
        del info["IPAdapterUnifiedLoader"]
        report = inspector.extract_contract(info)
        self.assertFalse(report["contract_ok"])

    def test_missing_loader_preset_fails_closed(self):
        info = self.fixture()
        info["IPAdapterUnifiedLoader"]["input"]["required"]["preset"] = [
            ["STANDARD"], {"default": "STANDARD"}
        ]
        report = inspector.extract_contract(info)
        self.assertFalse(report["contract_ok"])
        self.assertTrue(any("PLUS (high strength)" in error for error in report["errors"]))

    def test_wrong_mask_output_fails_closed(self):
        info = self.fixture()
        info["MaskComposite"]["output"] = ["IMAGE"]
        report = inspector.extract_contract(info)
        self.assertFalse(report["contract_ok"])
        self.assertTrue(any("MaskComposite" in error for error in report["errors"]))

    def test_swapped_loader_output_slots_fail_closed(self):
        info = self.fixture()
        info["IPAdapterUnifiedLoader"]["output"] = ["IPADAPTER", "MODEL"]
        report = inspector.extract_contract(info)
        self.assertFalse(report["contract_ok"])
        self.assertTrue(any("output slots" in error for error in report["errors"]))

    def test_swapped_checkpoint_output_slots_fail_closed(self):
        info = self.fixture()
        info["CheckpointLoaderSimple"]["output"] = ["CLIP", "MODEL", "VAE"]
        report = inspector.extract_contract(info)
        self.assertFalse(report["contract_ok"])
        self.assertTrue(any("CheckpointLoaderSimple output slots" in error for error in report["errors"]))

    def test_empty_object_info_rejected(self):
        with self.assertRaises(ValueError):
            inspector.extract_contract({})


if __name__ == "__main__":
    unittest.main()
