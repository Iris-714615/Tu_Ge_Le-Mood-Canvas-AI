import unittest
from blind_review_summary import aggregate


class ReviewSummaryContracts(unittest.TestCase):
    def test_pairs_remap_choice_and_preserve_axis_denominators(self):
        def reply(source,emotion=None):
            rating={'vision':'5','natural':'4','serious':'no'}
            if emotion:rating['emotion']=emotion
            return {'source':source,'rating':rating}
        rows=[{'id':'a','answers':[reply('V31','4'),reply('V25','2')],'preference':'0','note':'DO NOT RETAIN'},
              {'id':'o','answers':[reply('V25'),reply('V31')],'preference':'1'}]
        ballot={'type':'synthetic-pair-review','results':rows}
        reverse={**ballot,'results':[{**r,'answers':r['answers'][::-1],'preference':str(1-int(r['preference']))} for r in rows]}
        result=aggregate([ballot,reverse])
        self.assertEqual(result['duplicate_exports_ignored'],1)
        self.assertEqual(result['versions']['V31']['emotion']['rated'],1)
        self.assertEqual(result['versions']['V31']['vision']['rated'],2)
        self.assertEqual(result['paired_preference'],{'V31':2})
        self.assertNotIn('DO NOT RETAIN',str(result))

    def test_rejects_incompatible_input(self):
        with self.assertRaises(ValueError):aggregate([{'type':'other'}])


if __name__=='__main__':unittest.main()
