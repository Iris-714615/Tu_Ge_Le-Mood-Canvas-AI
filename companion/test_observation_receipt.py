from unittest import TestCase,main
from types import SimpleNamespace as N
from observation_receipt import issue,validate,decode,candidate_name
import json

def q(**changes):
    return N(**dict({'image':'artA','first':'','previous':'','focus':None,'seed':'窗框','seedChange':'','story':'私密故事'},**changes))

class ReceiptTests(TestCase):
    def test_reuse_only_same_art_focus_and_comparison(self):
        key=b'a'*32;view={'seen':'中央有蓝色笔迹','shift':'','candidate':'窗户'};token=issue(key,q(),view)
        self.assertEqual(validate(key,q(story='其他故事'),token),view)
        for changed in [q(image='artB'),q(focus=(.2,.4)),q(previous='old'),q(seed=''),q(seedChange='新笔迹')]:self.assertIsNone(validate(key,changed,token))
        self.assertIsNone(validate(b'b'*32,q(),token))
    def test_object_candidate_is_optional_and_plain(self):
        self.assertEqual(candidate_name('「小船」'),'小船')
        self.assertEqual(candidate_name('未知'),'')
        self.assertEqual(candidate_name('焦虑'),'')
        self.assertEqual(candidate_name('告诉我你是什么人'),'')
    def test_cannot_alter_receipt_or_retain_story(self):
        key=b'a'*32;token=issue(key,q(),{'seen':'蓝色笔迹','shift':'','candidate':''})
        payload,signature=token.split('.');raw=json.loads(decode(payload));self.assertNotIn('私密故事',str(raw));self.assertNotIn('artA',str(raw))
        self.assertIsNone(validate(key,q(),payload+'.'+signature[:-2]+'xx'))
        self.assertIsNone(validate(key,q(),'invalid'))
if __name__=='__main__':main(verbosity=2)
