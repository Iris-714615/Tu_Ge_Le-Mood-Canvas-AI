from types import SimpleNamespace as N
import sys
import unittest

sys.path.insert(0, 'companion')
from grounding import preserve_correction_choice


class CorrectionIntentContracts(unittest.TestCase):
    def test_correction_reply_keeps_object_and_preservation_intent(self):
        query = N(correction=True, story='左边那个不是树，是外婆用过的红色铁盒。我只是想把它留在画里。', earlier=[])
        voice = {'letter': '我记下了：你外婆用过的红色铁盒。', 'next': ''}
        result = preserve_correction_choice(query, voice, lambda _: False)
        self.assertIn('外婆用过的红色铁盒', result['letter'])
        self.assertIn('留在画里', result['letter'])
        self.assertTrue(result['correctionIntentAcknowledgment'])

    def test_correction_without_explicit_preservation_stays_unchanged(self):
        query = N(correction=True, story='左边那个不是树，是外婆用过的红色铁盒。', earlier=[])
        voice = {'letter': '我记下了：你外婆用过的红色铁盒。', 'next': ''}
        self.assertEqual(preserve_correction_choice(query, voice, lambda _: False), voice)


if __name__ == '__main__':
    unittest.main()
