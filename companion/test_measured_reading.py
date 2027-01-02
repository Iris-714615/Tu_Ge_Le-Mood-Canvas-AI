import unittest
from types import SimpleNamespace as NS
import numpy as np
from replay_benchmark import make_image,score_case
from grounding import wants_observation,observation_only_reply,hard_grounding_fault,emotion_clause_map,_angle_fallback_options
from evidence import visual_facts,compact_mark,location_conflict

class MeasuredReading(unittest.TestCase):
    def test_low_chroma_violet_and_dot(self):
        facts,_=visual_facts(NS(image=make_image('orange-point'),focus=None))
        self.assertEqual(facts,'左侧有紫色笔迹，右侧有橙色圆点')
        self.assertTrue(location_conflict('右侧有紫色折线，左侧有橙色圆点。',facts))
        self.assertFalse(location_conflict('紫色折线在橙色圆点左侧。',facts))

    def test_blue_antialiasing_and_eight_pixel_dot(self):
        from evidence import pigment_groups
        self.assertEqual(pigment_groups(np.array([[160,188,226],[87,140,212],[163,132,201]])).tolist(),[4,4,5])
        # Real 720px browser export, after JPEG sampling at quality 0.92.
        y,x=np.indices((8,8))
        mask=np.array([list(row) for row in ('00111000','11111110','11111110','11111111','11111111','11111111','11111110','01111100')])=='1'
        self.assertEqual(compact_mark(x[mask],y[mask]),'圆点')

    def test_focus_on_small_dot(self):
        _,focus=visual_facts(NS(image=make_image('focus-dot'),focus=(.85,.43)))
        self.assertIn('右侧',focus); self.assertIn('橙色圆点',focus)

    def test_ring_and_square_are_not_dots(self):
        y,x=np.indices((41,41));r=(x-20)**2+(y-20)**2
        for mask in [r>=0,(r>64)&(r<=400), (x<5)|(x>35)]:
            self.assertEqual(compact_mark(x[mask],y[mask]),'笔迹')

    def test_observe_only_requires_a_request_to_look(self):
        q=NS(story='请你认真看看这两处，不用替我解释。',correction=False)
        self.assertTrue(wants_observation(q))
        result=observation_only_reply(q,{'seen':'左上方有绿色笔迹，右下方有蓝色笔迹。'})
        self.assertEqual(result['next'],'');self.assertIn('右下方',result['letter'])
        for story in ['我只想看看她。','不用解释。','别再看，就到这里吧。','我不是只想让你看看。']:
            self.assertFalse(wants_observation(NS(story=story,correction=False)))

    def test_first_person_belongs_to_the_artist(self):
        story='紫色的太阳是我今天画得最痛快的地方，但想到明天还是有点紧张。'
        options=_angle_fallback_options(story,story[:-1].split('，'),'feeling')
        self.assertIn('是你今天画',options[0]);self.assertIn('明天还是有点紧张',options[0])
        self.assertTrue(hard_grounding_fault(NS(story=story),{'letter':'紫色的太阳是我今天画得最痛快的地方。'}))

    def test_focal_contrast_is_part_of_the_story(self):
        from grounding import focal_issue
        story='窗边的花才是主角，不要被红色屋顶抢了风头。'
        self.assertTrue(focal_issue(story,'窗边的花才是主角。'))
        for reply in _angle_fallback_options(story,[], 'art'):
            self.assertIn('红色屋顶',reply)
            self.assertFalse(focal_issue(story,reply))

    def test_no_missing_action_or_first_person_leak(self):
        q=NS(story='画册刚才寄回去了，有点失落。')
        self.assertTrue(hard_grounding_fault(q,{'letter':'画册刚才回去了，有点失落。'}))
        self.assertFalse(hard_grounding_fault(q,{'letter':'刚才寄回画册时，你有点失落。'}))
        story='绿色是我给自己留的一点轻松，但我也有点舍不得。'
        options=_angle_fallback_options(story,story[:-1].split('，'),'feeling')
        self.assertIn('是你给自己',options[0])
        q=NS(story='绿色是我给自己留的一点轻松。')
        self.assertTrue(hard_grounding_fault(q,{'letter':'你说绿色是我给自己留的一点轻松。'}))
        self.assertFalse(hard_grounding_fault(q,{'letter':'你说「绿色是我给自己留的一点轻松」。'}))

    def test_emotion_origin(self):
        items=emotion_clause_map('她很难过，我没有生气，我只是有点紧张。')
        self.assertEqual([(x['degree'],x['term']) for x in items],[('有点','紧张')])

    def test_author_words_cannot_pass_as_image_evidence(self):
        case={'id':'a','expected':{'visual':[['蓝色'],['右侧']]}}
        self.assertFalse(score_case(case,{'seen':'留白','letter':'你说右侧有蓝色'})['passed'])
        self.assertFalse(score_case(case,{'seen':'右侧蓝色','letter':''})['passed'])
