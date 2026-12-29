import unittest
from pathlib import Path
from launch import ai_startup_message, HEALTH_VERSION


class LaunchDiagnosticsContracts(unittest.TestCase):
    def test_missing_ai_assets_message_keeps_web_available(self):
        message=ai_startup_message(["视觉模型", "视觉投影文件"])
        self.assertIn("网页仍可使用", message)
        self.assertIn("视觉模型", message)
        self.assertIn("画作和故事仍会保留", message)

    def test_ready_ai_assets_message_is_empty(self):
        self.assertEqual(ai_startup_message([]), "")

    def test_launcher_uses_shared_health_version(self):
        server_source = Path(__file__).with_name("server.py").read_text(encoding="utf-8")
        self.assertIn("'version':HEALTH_VERSION", server_source)
        self.assertEqual(HEALTH_VERSION, 51)


if __name__ == "__main__":
    unittest.main()
