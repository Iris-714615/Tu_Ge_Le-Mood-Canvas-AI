from unittest import TestCase,main
from types import SimpleNamespace as N
from psychology import CARDS,SOURCES,select_cards,guidance,selected_exploration,continuity_acknowledgment
from server import Read
from grounding import relation_issue,cite_visible_details,author_and_view_issue
from pydantic import ValidationError

def request(**kwargs):
    return N(**({'story':'','earlier':[],'corrections':[],'correction':False,'avoid':[],'mode':'listen','feedback':'','first':'','previous':'','focus':None,'priorPsychology':[]}|kwargs))
VIEW={'pixelFacts':'左侧有蓝色笔迹，右侧有黄色笔迹','seen':'一把伞','candidate':'伞','composition':'蓝色笔迹主要在左侧，黄色笔迹主要在右侧，两种颜色的主要分布区域分开。','shift':''}
class PsychologyContracts(TestCase):
    def test_library(self):
        self.assertEqual(len(CARDS),40)
        self.assertEqual(len({c['id'] for c in CARDS}),40)
        self.assertEqual(len({c['category'] for c in CARDS}),6)
        for card in CARDS:
            self.assertIn(card['source'],SOURCES)
            self.assertTrue(card['boundary'])
            self.assertIn(card['evidenceLevel'],('research-informed','exploration-practice'))
    def test_visible_evidence_selects_distinct_cards(self):
        cards=select_cards(request(),VIEW,['蓝色','黄色'])
        self.assertEqual(len(cards),2)
        self.assertEqual({c['category'] for c in cards},{'色彩','空间构图'})
        self.assertFalse(any('伞' in str(c) for c in cards))
        self.assertLessEqual(len(guidance(cards)),520)
    def test_rotate_prior(self):
        first=select_cards(request(),VIEW,['蓝色','黄色'])
        later=select_cards(request(priorPsychology=[c['id'] for c in first]),VIEW,['蓝色','黄色'])
        self.assertFalse({c['id'] for c in first}&{c['id'] for c in later})
    def test_other_person_emotion(self):
        cards=select_cards(request(story='妈妈很担心，我自己反而很轻松。'),VIEW,['蓝色','黄色'])
        self.assertNotIn('E01',[c['id'] for c in cards])
        self.assertTrue(all(c['category']!='色彩' for c in cards))
    def test_two_self_feelings(self):
        cards=select_cards(request(story='我很开心，但也有点担心。'),VIEW,['蓝色','黄色'])
        self.assertIn('E01',[c['id'] for c in cards])
    def test_selected_card_is_revalidated(self):
        q=request(story='让我觉得很平静。',explorationId='C01',priorPsychology=['C01'])
        selected=selected_exploration(q,VIEW,['蓝色','黄色'])
        self.assertEqual(selected['id'],'C01')
        self.assertIsNone(selected_exploration(q,VIEW,['蓝色']))
        self.assertIsNone(selected_exploration(request(story='这是什么',explorationId='I01'),VIEW,['蓝色','黄色']))
        self.assertIsNone(selected_exploration(request(story='不想再说',explorationId='C01'),VIEW,['蓝色','黄色']))
    def test_explicit_continuity_when_model_abstains(self):
        q=request(story='蓝色让我很安心。')
        v={'personalMeaning':{'subject':'蓝色','meaning':'去年旅行时看到的海面'},'meaningRelated':True}
        voice={'letter':'我先记下这句话。','confirmation':True,'next':''}
        result=continuity_acknowledgment(q,v,voice,lambda x:False)
        self.assertTrue(result['contextualAcknowledgment'])
        self.assertIn('去年旅行时看到的海面',result['letter'])
        self.assertIn('很安心',result['letter'])
        short={'letter':'蓝色让你安心，这感觉真具体。','next':''}
        self.assertTrue(continuity_acknowledgment(q,v,short,lambda x:False)['contextualAcknowledgment'])
        deep={'letter':'之前的海面记忆和此刻的安心都是你亲口描述的。','next':''}
        self.assertEqual(continuity_acknowledgment(q,v,deep,lambda x:False),deep)
        self.assertEqual(continuity_acknowledgment(request(story='妈妈说蓝色让她很安心。'),v,voice,lambda x:False),voice)
        self.assertEqual(continuity_acknowledgment(q,{},voice,lambda x:False),voice)
    def test_refusal_and_correction(self):
        self.assertFalse(select_cards(request(story='蓝色是我选的，不想再说'),VIEW,['蓝色']))
        self.assertFalse(select_cards(request(correction=True,story='不是伞'),VIEW,['蓝色']))
    def test_empty_no_imagined_objects(self):
        cards=select_cards(request(),{'pixelFacts':'画面暂无可确认的明显笔迹','seen':'','composition':'','shift':''},[])
        self.assertEqual([c['id'] for c in cards],['A06'])
    def test_meaning_input_bounded(self):
        good=Read(image='',personalMeaning={'subject':'蓝色','meaning':'那年旅行的天空'})
        self.assertEqual(good.personalMeaning.subject,'蓝色')
        for info in [{'subject':'a'*25,'meaning':'x'},{'subject':'蓝色','meaning':'x'*101},{'subject':'蓝色','meaning':'x','privateNote':'secret'}]:
            with self.assertRaises(ValidationError):Read(image='',personalMeaning=info)
        with self.assertRaises(ValidationError):Read(image='',priorPsychology=['C01']*13)
    def test_personal_association_should_not_be_replaced_by_pixels(self):
        story='这次蓝色让我想起了海边，今天想把这段记忆留在画里。'
        q=request(story=story)
        self.assertFalse(cite_visible_details(q))
        self.assertTrue(relation_issue(story,'你今天真把海边那抹蓝留在画里了。'))
        self.assertTrue(author_and_view_issue(q,'你想留下海边的记忆，蓝色在中央，黄色在右上方。',VIEW))
        self.assertFalse(relation_issue(story,'你想保留海边的这段记忆。'))
        direct=request(story='蓝色让我很安心。')
        self.assertFalse(cite_visible_details(direct))
        self.assertTrue(author_and_view_issue(direct,'蓝色让人安心。',VIEW))
        self.assertTrue(author_and_view_issue(direct,'黄色在右上角。蓝色让你安心。',VIEW))
        self.assertFalse(author_and_view_issue(q,'你看到蓝色就想起海边，想把这段记忆留在画里。',VIEW))
    def test_no_visual_topic_in_story(self):
        cards=select_cards(request(story='我很难过，工作上的事让我心里难受。'),VIEW,['蓝色','黄色'])
        self.assertTrue(cards)
        self.assertTrue(all(c['category']=='情绪觉察' for c in cards))
if __name__=='__main__':main()
