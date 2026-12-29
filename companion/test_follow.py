import unittest
from unittest.mock import patch
from types import SimpleNamespace as N
from grounding import compose_conversation,follow_issues,visual_observation_reply,intensity_error,direct_correction,understand,object_name,compose

def q(**kw):return N(**dict({'story':'屋里只剩我一个人了，今晚有点孤单。','mode':'ask','earlier':[],'corrections':[],'correction':False,'avoid':[],'feedback':'','focus':None},**kw))
VIEW={'seen':'中央有黑色笔迹。','pixelFacts':'中央有黑色笔迹','shift':'','composition':'主要笔迹周围都有明显留白。','palette':['黑色']}
MODES={'listen':'只倾听','ask':'开放提问','act':'小行动'}
class FollowContracts(unittest.IsolatedAsyncioTestCase):
 async def test_bad_question_does_not_destroy_valid_letter(self):
  async def fake_letter(*args):
   assert args[0].mode=='listen';return {'letter':'今夜的孤单，和一个人住在屋里的感觉连在了一起。','next':''}
  calls=iter([{'next':'你打算做点什么来缓解孤单感吗？'},{'next':'今晚哪个时刻让你特别觉得孤单？'},{'verdict':'pass','issue':''}])
  async def generate(*_):return next(calls)
  request=q()
  with patch('grounding.compose',fake_letter):result=await compose_conversation(request,VIEW,generate,lambda _:False,MODES)
  self.assertEqual(request.mode,'ask');self.assertIn('今夜的孤单',result['letter']);self.assertEqual(result['next'],'你提到「今晚有点孤单」，接下来最想说哪一点？');self.assertTrue(result['followupFallback'])
 async def test_fallback_is_explicit(self):
  async def fake_letter(*_):return {'letter':'今晚的孤单，我听到了。','next':''}
  async def generate(*_):return {'next':'要不要做点什么？'}
  with patch('grounding.compose',fake_letter):result=await compose_conversation(q(),VIEW,generate,lambda _:False,MODES)
  self.assertEqual(result['letter'],'今晚的孤单，我听到了。');self.assertTrue(result['followupFallback']);self.assertIn('今晚有点孤单',result['next'])
 async def test_visual_note_uses_measured_composition_without_language_generation(self):
  async def fail(*_):raise AssertionError('no language inference for visual-only listen')
  request=q(story='',mode='listen')
  result=await compose_conversation(request,VIEW,fail,lambda _:False,MODES)
  self.assertEqual(result,{'letter':'主要笔迹周围都有明显留白。','next':'','visualNote':True})
  request.avoid=[result['letter']];fresh=visual_observation_reply(request,VIEW)
  self.assertEqual(fresh['letter'],'中央有黑色笔迹。')
 def test_visual_repeat_prefers_new_measured_detail(self):
  request=q(story='', mode='listen', priorObservation='中央有黑色笔迹。')
  view={**VIEW, 'seen':'中央有黑色笔迹。右侧有橙色小点。', 'pixelFacts':'中央有黑色笔迹，右侧有橙色小点。'}
  fresh=visual_observation_reply(request, view)
  self.assertIn('橙色小点', fresh['letter'])
  self.assertNotIn('中央有黑色笔迹', fresh['letter'])
 def test_visual_repeat_is_honest_when_no_new_detail_exists(self):
  request=q(story='', mode='listen', priorObservation='中央有黑色笔迹。')
  fresh=visual_observation_reply(request, {'seen':'中央有黑色笔迹。','pixelFacts':'中央有黑色笔迹','shift':'','composition':''})
  self.assertTrue(fresh['noNewVisualEvidence'])
  self.assertIn('没有比上一轮更可靠的新细节', fresh['letter'])
 def test_intensity_not_escalated(self):
  self.assertTrue(intensity_error('我就是很累。','你身心都撑不住，被压着走不动了。'))
  self.assertFalse(intensity_error('我真的撑不住了。','你说自己已经撑不住了。'))
 def test_question_does_not_presume_other_persons_usage(self):
  request=q(story='没有它我还真不知道怎么记起那些散步的日子。',corrections=['左边那块不是树，是爷爷以前用的拐杖。'])
  self.assertTrue(follow_issues(request,'你用它去散步的时候最想念哪里？',VIEW,lambda _:False))
 async def test_explicit_object_correction_requires_no_generation(self):
  async def fail(*_):raise AssertionError('an explicit name should be accepted')
  request=q(story='这不是钟，是我妹妹送的指南针。',mode='listen',correction=True)
  result=await compose_conversation(request,VIEW,fail,lambda _:False,MODES)
  self.assertTrue(result['correctionAcknowledgment']);self.assertIn('妹妹送的指南针',result['letter']);self.assertNotIn('钟',result['letter'])
 async def test_emotion_correction_does_not_reuse_historical_name(self):
  request=q(story='我已经说过我不是害怕，我就是很累。',mode='listen',correction=True,corrections=['这不是钟，是我妹妹送的指南针。'])
  self.assertEqual(object_name(request),'指南针')
  result=direct_correction(request,VIEW,lambda _:False)
  self.assertTrue(result['correctionAcknowledgment']);self.assertIn('很累',result['letter']);self.assertNotIn('指南针',result['letter'])
 def test_unprompted_emotion_contrast_is_full_reply_intent(self):
  self.assertIsNone(direct_correction(q(story='我一点都不开心，只是终于松了一口气。'),VIEW,lambda _:False))
 async def test_secondary_focus_is_verbatim(self):
  async def generate(*_):return {'anchor':'今晚有点孤单','secondary':'家里没人关心我','lens':'feeling'}
  result=await understand(q(),generate)
  self.assertEqual(result[0],'今晚有点孤单');self.assertEqual(result[2],'')
  async def generate_valid(*_):return {'anchor':'今晚有点孤单','secondary':'屋里只剩我一个人了','lens':'feeling'}
  result=await understand(q(),generate_valid)
  self.assertEqual(result[2],'屋里只剩我一个人了')
 async def test_ask_correction_keeps_name_and_independent_question(self):
  calls=iter([{'next':'这件指南针里有什么故事想讲给我听？'},{'verdict':'pass','issue':''}])
  async def generate(*_):return next(calls)
  result=await compose_conversation(q(story='这不是钟，是我妹妹送的指南针。',mode='ask',correction=True),VIEW,generate,lambda _:False,MODES)
  self.assertTrue(result['correctionAcknowledgment']);self.assertIn('指南针',result['letter']);self.assertIn('指南针',result['next']);self.assertFalse(result['followupFallback'])
 def test_question_does_not_link_pixels_with_unrelated_feeling(self):
  self.assertTrue(follow_issues(q(),'你今晚的孤单，是和那片橙色、那条蓝色折线一起存在的吗？',VIEW,lambda _:False))
  self.assertTrue(follow_issues(q(),'今晚一个人的时候，哪一刻觉得特别孤单？',VIEW,lambda _:False))
  self.assertFalse(follow_issues(q(),'今晚一个人的时候，哪一刻觉得有点孤单？',VIEW,lambda _:False))
 def test_action_should_not_require_modification(self):
  self.assertTrue(follow_issues(q(story='我在窗外添了一笔。',mode='act'),'在绿色弧线右侧添加一条细线。',VIEW,lambda _:False))
 def test_question_does_not_require_phone_to_have_a_mouse(self):
  self.assertTrue(follow_issues(q(story='我在窗外添了一笔。',mode='act'),'用鼠标指针在画上悬停三秒。',VIEW,lambda _:False))
 async def test_measured_change_gets_an_optional_action_without_drawing_instruction(self):
  async def fake_letter(*_):return {'letter':'右边是你这次加的绿色。','next':''}
  async def fail(*_):raise AssertionError('measured action does not require inference')
  with patch('grounding.compose',fake_letter):
   result=await compose_conversation(q(story='我在窗外添了一笔。',mode='act'),{**VIEW,'shift':'右侧新增了绿色笔迹。'},fail,lambda _:False,MODES)
  self.assertIn('右侧',result['next']);self.assertIn('如果你愿意',result['next'])
  self.assertTrue(follow_issues(q(story='我在窗外添了一笔。',mode='act'),'用铅笔轻轻圈出橙色笔迹。',VIEW,lambda _:False))
 async def test_ai_generated_history_never_becomes_author_context(self):
  previous=N(reply='我替你买了草莓钥匙扣。',question='你和小鹿一起出去了？',answer='屋里只剩我一个人了。',corrected=False)
  request=q(earlier=[previous],mood='',wish='')
  async def generate(system,data,fields,*_):
   self.assertNotIn('草莓钥匙扣',str(data));self.assertNotIn('小鹿',str(data))
   if fields==['anchor','secondary','lens']:return {'anchor':'今晚有点孤单','secondary':'屋里只剩我一个人了','lens':'feeling'}
   if fields==['letter']:return {'letter':'今晚一个人在屋里，这一点孤单也可以先说给我听。'}
   return {'verdict':'pass','issue':''}
  request.mode='listen';result=await compose(request,VIEW,generate,lambda _:False,MODES)
  self.assertNotIn('草莓钥匙扣',result['letter'])
if __name__=='__main__':unittest.main()
