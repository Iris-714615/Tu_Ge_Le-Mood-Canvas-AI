import unittest
from runtime_check import check

class RuntimeCheckContracts(unittest.TestCase):
    def test_v327_missing_secrets_are_explicit(self):
        result=check({})
        self.assertFalse(result["ready"])
        self.assertIn("SESSION_SECRET",result["missing"])
        self.assertFalse(result["modelVerified"])

if __name__=="__main__":unittest.main()
