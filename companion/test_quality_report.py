import unittest
import sys; sys.path.insert(0, "companion")\nfrom quality_report import summarize

class QualityReportContracts(unittest.TestCase):
    def test_v324_summary_is_deterministic(self):
        report=summarize([{"passed":True,"factCoverage":1,"emotionCoverage":1},{"passed":False,"factCoverage":0,"emotionCoverage":0}])
        self.assertEqual(report,{"total":2,"passed":1,"passRate":0.5,"factCoverage":0.5,"emotionCoverage":0.5})

if __name__=="__main__": unittest.main()
