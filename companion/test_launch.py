import unittest
from launch import ai_startup_message


class LaunchDiagnosticsContracts(unittest.TestCase):
    def test_missing_ai_assets_message_keeps_web_available(self):
        message=ai_startup_message(["视觉模型", "视觉投影文件"])
        self.assertIn("网页仍可使用", message)
        self.assertIn("视觉模型", message)
        self.assertIn("画作和故事仍会保留", message)

    def test_ready_ai_assets_message_is_empty(self):
        self.assertEqual(ai_startup_message([]), "")


if __name__ == "__main__":
    unittest.main()
