import unittest

from qwen_opening_frame_runner import (
    PNG_SIGNATURE,
    project_cast,
    replace_reference_placeholders,
    require_uuid,
    require_qwen_gpu_headroom,
    validate_png,
)


PROJECT = "22222222-2222-4222-8222-222222222222"


class QwenOpeningFrameRunnerTests(unittest.TestCase):
    def project_data(self):
        return {
            "_project_id": PROJECT,
            "characters": {
                "Stanley": {"age": 28, "identity_anchor": "Stanley identity"},
                "Amara": {"age": 26, "identity_anchor": "Amara identity"},
                "Emeka": {"age": 31, "identity_anchor": "Emeka identity"},
            },
            "character_references": {
                name: {
                    "storage_path": f"admin/drama-character-references/{PROJECT}/{name.lower()}.png",
                    "mime_type": "image/png",
                }
                for name in ("Stanley", "Amara", "Emeka")
            },
        }

    def test_project_cast_resolves_exact_names_in_scene_order(self):
        resolved = project_cast(self.project_data(), ["Amara", "Stanley"])
        self.assertEqual([item["character_name"] for item in resolved], ["Amara", "Stanley"])
        self.assertEqual(resolved[0]["character_bible"]["identity_anchor"], "Amara identity")

    def test_missing_project_reference_fails_closed(self):
        data = self.project_data()
        del data["character_references"]["Amara"]
        with self.assertRaisesRegex(ValueError, "no saved reference"):
            project_cast(data, ["Amara"])

    def test_unknown_project_character_fails_closed(self):
        with self.assertRaisesRegex(ValueError, "no saved reference"):
            project_cast(self.project_data(), ["Not In Bible"])

    def test_qwen_placeholders_are_replaced_once(self):
        graph = {
            "4": {"class_type": "LoadImage", "inputs": {"image": "__CHARACTER_REFERENCE_1__"}},
            "5": {"class_type": "LoadImage", "inputs": {"image": "__CHARACTER_REFERENCE_2__"}},
        }
        result = replace_reference_placeholders(graph, ["stanley.png", "amara.png"])
        self.assertEqual(result["4"]["inputs"]["image"], "stanley.png")
        self.assertEqual(result["5"]["inputs"]["image"], "amara.png")
        self.assertEqual(graph["4"]["inputs"]["image"], "__CHARACTER_REFERENCE_1__")

    def test_missing_or_duplicate_placeholder_fails_closed(self):
        with self.assertRaisesRegex(ValueError, "exactly one placeholder"):
            replace_reference_placeholders(
                {"4": {"class_type": "LoadImage", "inputs": {"image": "__CHARACTER_REFERENCE_1__"}}},
                ["one.png", "two.png"],
            )
        with self.assertRaisesRegex(ValueError, "exactly one placeholder"):
            replace_reference_placeholders(
                {
                    "4": {"class_type": "LoadImage", "inputs": {"image": "__CHARACTER_REFERENCE_1__"}},
                    "5": {"class_type": "LoadImage", "inputs": {"image": "__CHARACTER_REFERENCE_1__"}},
                },
                ["one.png"],
            )

    def test_qwen_gate_does_not_add_two_t4_gpus_together(self):
        devices = [
            {"name": "Tesla T4", "total_vram_mib": 15360, "free_vram_mib": 15000},
            {"name": "Tesla T4", "total_vram_mib": 15360, "free_vram_mib": 15000},
        ]
        with self.assertRaisesRegex(RuntimeError, "VRAM across devices is not pooled"):
            require_qwen_gpu_headroom(devices)

    def test_qwen_gate_requires_one_device_with_24_gib_free(self):
        require_qwen_gpu_headroom([
            {"name": "Large GPU", "total_vram_mib": 49152, "free_vram_mib": 30000}
        ])
        with self.assertRaisesRegex(RuntimeError, "at least 24 GiB free VRAM"):
            require_qwen_gpu_headroom([
                {"name": "Large GPU", "total_vram_mib": 49152, "free_vram_mib": 20000}
            ])

    def make_png(self, corrupt_crc=False, raw_scanlines=None, compressed_payload=None):
        import struct
        import zlib

        def chunk(kind, payload):
            crc = zlib.crc32(kind + payload) & 0xFFFFFFFF
            if corrupt_crc and kind == b"IDAT":
                crc ^= 1
            return struct.pack(">I", len(payload)) + kind + payload + struct.pack(">I", crc)

        ihdr = struct.pack(">IIBBBBB", 2, 2, 8, 6, 0, 0, 0)
        if compressed_payload is None:
            raw = raw_scanlines if raw_scanlines is not None else (
                b"\\x00" + b"\\x00" * 8 + b"\\x00" + b"\\x00" * 8
            )
            compressed_payload = zlib.compress(raw)
        return (
            PNG_SIGNATURE
            + chunk(b"IHDR", ihdr)
            + chunk(b"IDAT", compressed_payload)
            + chunk(b"IEND", b"")
        )

    def test_png_structure_and_chunk_crc_are_required(self):
        validate_png(self.make_png())
        with self.assertRaisesRegex(ValueError, "structurally valid PNG"):
            validate_png(self.make_png(corrupt_crc=True))
        with self.assertRaisesRegex(ValueError, "structurally valid PNG"):
            validate_png(PNG_SIGNATURE + b"x" * 64)
        with self.assertRaisesRegex(ValueError, "structurally valid PNG"):
            validate_png(self.make_png()[:-4])
        with self.assertRaisesRegex(ValueError, "structurally valid PNG"):
            validate_png(b"not a png")

    def test_png_pixel_stream_must_decompress_to_exact_scanlines(self):
        import zlib

        with self.assertRaisesRegex(ValueError, "structurally valid PNG"):
            validate_png(self.make_png(compressed_payload=b"not-zlib"))
        with self.assertRaisesRegex(ValueError, "structurally valid PNG"):
            validate_png(self.make_png(raw_scanlines=b"\\x00" + b"\\x00" * 8))
        invalid_filter_rows = b"\\x05" + b"\\x00" * 8 + b"\\x00" + b"\\x00" * 8
        with self.assertRaisesRegex(ValueError, "structurally valid PNG"):
            validate_png(self.make_png(raw_scanlines=invalid_filter_rows))


if __name__ == "__main__":
    unittest.main()
