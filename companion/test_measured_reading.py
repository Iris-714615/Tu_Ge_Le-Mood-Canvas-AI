import unittest
from types import SimpleNamespace as NS
import numpy as np
from replay_benchmark import make_image,score_case
from grounding import wants_observation,observation_only_reply,hard_grounding_fault,emotion_clause_map,_angle_fallback_options
from evidence import visual_facts,compact_mark,location_conflict

class MeasuredReading(unittest.TestCase):
    def test_marked_focus_is_not_a_record_of_other_actions(self):
        from grounding import focal_issue
        story='右边这个小点才是主角。'
        for extra in ('确实没动它。','你画的那块蓝在左侧。','你没有再改过那一处。'):
            self.assertTrue(focal_issue(story,story+extra))
            self.assertTrue(hard_grounding_fault(NS(story=story),{'letter':story+extra}))
        self.assertFalse(focal_issue(story,story+'左边有蓝色笔迹。'))
        self.assertFalse(focal_issue(story+'蓝色我没动。',story+'你没动蓝色。'))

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

    def test_radial_strokes_require_enclosure_and_orientation(self):
        from evidence import radial_group
        from PIL import Image,ImageDraw
        facts,_=visual_facts(NS(image=make_image('purple-sun'),focus=None))
        self.assertIn('四周有向外放射的短线',facts)
        self.assertNotIn('太阳',facts)
        def sample(count=6,parallel=False,square=False,ring=False):
            im=Image.new('L',(400,300));d=ImageDraw.Draw(im)
            shape=d.rectangle if square else d.ellipse
            shape((90,80,190,180),fill=None if ring else 255,outline=255,width=6)
            for a in np.arange(count)*np.pi/3+.28:
                unit=np.array([np.cos(a),np.sin(a)])
                start=np.array([140,130])+unit*68
                end=start+(np.array([24,0]) if parallel else unit*24)
                d.line([tuple(start),tuple(end)],fill=255,width=5)
            y,x=np.nonzero(np.asarray(im));return radial_group(x,y)
        self.assertTrue(sample())
        for options in ({'count':1},{'count':3},{'parallel':True},{'square':True},{'ring':True}):
            self.assertFalse(sample(**options),options)

    def test_wish_and_completion_without_multiple_quotes(self):
        from grounding import story_echoes,quoted_recap
        for story in ['画册昨天寄回去了，有点失落，仍然想再翻一遍','旧书已经送人了，我有点难过，还是想再读一读']:
            clauses=story.split('，');text=story_echoes(story,clauses)[0]
            self.assertIn(clauses[-1],text)
            self.assertIn(clauses[0],text)
            self.assertFalse(quoted_recap(story,text))
            self.assertTrue(quoted_recap(story,'。'.join('「'+c+'」' for c in clauses)))

    def test_followup_wish_does_not_become_assistant_intent(self):
        from grounding import grounded_fallback
        from test_grounding import request
        q=request(story='我明天还想再画一次，今天有点舍不得。')
        self.assertTrue(hard_grounding_fault(q,{'letter':'我明天还想再画一次。今天有点舍不得。'}))
        out=grounded_fallback(q,{'replyAngle':'feeling'},lambda _:False)
        self.assertIn('你明天还想再画一次',out['letter'])
        self.assertIn('有点舍不得',out['letter'])

    def test_repeat_can_change_focus_without_reversing_feelings(self):
        from grounding import grounded_fallback,similar
        from test_grounding import request
        story='今天终于忙完了，蓝色是我给自己留的一点轻松，但我也有一点舍不得这一天结束。'
        q=request(story=story);view={'replyAngle':'feeling'}
        first=grounded_fallback(q,view,lambda _:False)['letter']
        q.earlier=[NS(reply=first,answer=story,corrected=False,question='')]
        second=grounded_fallback(q,view,lambda _:False)['letter']
        self.assertLess(second.index('轻松'),second.index('舍不得'))
        self.assertFalse(similar(first,second))

    def test_consent_for_changed_personal_meaning(self):
        from psychology import continuity_acknowledgment
        from test_grounding import request
        view={'personalMeaning':{'subject':'蓝色','meaning':'河面'},'meaningRelated':True}
        def response(story):return continuity_acknowledgment(request(story=story),view,{'letter':'','confirmation':True},lambda _:False)['letter']
        text=response('今天我画的蓝色是窗帘。')
        self.assertIn('河面',text);self.assertIn('窗帘',text)
        for story in ('今天蓝色不是窗帘。','今天蓝色可能是窗帘。','今天蓝色是窗帘，我有点失落。'):
            self.assertFalse(response(story))
