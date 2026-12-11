import json
import re
import unittest
from pathlib import Path

NOTEBOOK = Path(__file__).with_name("kaggle-drama-gpu-runner.ipynb")
EXPECTED_BRANCH = "fix/kaggle-worker-hardware-and-bounded-run"


class KaggleNotebookSafetyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.notebook = json.loads(NOTEBOOK.read_text(encoding="utf-8"))
        cls.cells = [
            "".join(cell.get("source", []))
            for cell in cls.notebook.get("cells", [])
            if cell.get("cell_type") == "code"
        ]

    def test_notebook_defaults_to_current_movie_studio_branch(self):
        source = "\n".join(self.cells)
        self.assertIn(
            f"AAM_DRAMA_GIT_BRANCH', '{EXPECTED_BRANCH}'",
            source,
        )

    def test_gpu_setup_and_queue_worker_are_off_by_default(self):
        source = "\n".join(self.cells)
        self.assertRegex(source, r"ENABLE_GPU_SETUP_AND_SMOKE_TESTS\s*=\s*False")
        self.assertRegex(source, r"ENABLE_DRAMA_QUEUE_WORKER\s*=\s*False")

    def test_read_only_cell_checks_live_ipadapter_schema(self):
        diagnostic = next(
            (cell for cell in self.cells if "Read-only ComfyUI connection diagnostic" in cell),
            "",
        )
        self.assertIn("/object_info", diagnostic)
        self.assertIn("extract_contract", diagnostic)
        self.assertIn("requests.get", diagnostic)
        self.assertNotIn("requests.post", diagnostic)
        self.assertNotIn("worker.py", diagnostic)
        self.assertNotIn("subprocess.run", diagnostic)

    def test_live_schema_capture_is_saved_for_offline_validation(self):
        diagnostic = next(
            (cell for cell in self.cells if "Read-only ComfyUI connection diagnostic" in cell),
            "",
        )
        self.assertIn("object_info_payload = object_info_response.json()", diagnostic)
        self.assertIn("aam_comfyui_object_info.json", diagnostic)
        self.assertIn("OBJECT_INFO_CAPTURE_PATH.write_text", diagnostic)
        self.assertLess(
            diagnostic.index("OBJECT_INFO_CAPTURE_PATH.write_text"),
            diagnostic.index("schema_report = extract_contract(object_info_payload)"),
        )

    def test_read_only_diagnostic_adds_engine_path_before_import(self):
        diagnostic = next(
            (cell for cell in self.cells if "Read-only ComfyUI connection diagnostic" in cell),
            "",
        )
        self.assertIn("sys.path.insert(0, str(ENGINE))", diagnostic)
        self.assertLess(
            diagnostic.index("sys.path.insert(0, str(ENGINE))"),
            diagnostic.index("from inspect_ipadapter_schema import extract_contract"),
        )
        self.assertIn("pathlib.Path(ENGINE).is_dir()", diagnostic)


    def test_supabase_preflight_is_read_only_and_worker_write_gate_stays_closed(self):
        source = self.cells[1]
        self.assertIn("SUPABASE_READ_PREFLIGHT_OK = False", source)
        self.assertIn("SUPABASE_PREFLIGHT_OK = False", source)
        self.assertIn("requests.get(", source)
        self.assertNotIn("requests.post(", source)
        self.assertNotIn("requests.delete(", source)
        self.assertNotIn("probe_payload", source)
        self.assertIn("no records were created, changed, or deleted", source)

    def test_notebook_has_no_stale_branch_default(self):
        source = "\n".join(self.cells)
        self.assertNotRegex(source, r"AAM_DRAMA_GIT_BRANCH',\s*'fix/chat-voice-stan-genflo-audit'")

if __name__ == "__main__":
    unittest.main()
