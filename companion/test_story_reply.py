"""Synthetic regressions for product issues observed on local V390."""
import unittest
from types import SimpleNamespace as N
import grounding as g


def request(story, **extra):
    return N(**dict(dict(story=story,mode='listen',earlier=[],feedback='',correction=False,
                         corrections=[],avoid=[],focus=None,first='',replyDepth='full'),**extra))


def safe(_):return False


class StoryVisual(unittest.TestCase):
    view=dict(seen='右侧有橙色圆环。',observationBasis='model',pixelFacts='左侧有墨绿色笔迹，右侧有橙色笔迹',shift='')
    story='画里我添了橙色，画完有点轻松，也有点舍不得。'

    def test_named_pigment_and_emotions(self):
        q=request(self.story)
        voice={'letter':'画完以后，你有点轻松，也有点舍不得。','next':'还有哪一处？'}
        out=g.attach_story_observation(q,self.view,voice,safe)
        self.assertEqual(out['next'],voice['next'])
        self.assertTrue(out['letter'].endswith(voice['letter']))
        self.assertEqual(out['visualAnchor'],'右侧有橙色笔迹')
        self.assertNotRegex(out['letter'],'墨绿|圆环|因为|让你')
        self.assertEqual(g.reply_quality_signals(q,out,self.view)['emotionCoverage'],1)
        self.assertEqual(g.attach_story_observation(q,self.view,out,safe),out)

    def test_does_not_infer_a_reason(self):
        self.assertTrue(g.author_and_view_issue(request(self.story),'是那抹橙色让你想再留一会儿。',self.view))
        self.assertFalse(g.author_and_view_issue(request('画里这抹橙色让我安心。'),'你说橙色让你安心。',self.view))

    def test_never_borrow_another_location(self):
        self.assertTrue(g.author_and_view_issue(request(self.story),'左侧有橙色笔迹。',self.view))
        for wrong in ('左侧有橙色笔迹','右侧有墨绿色笔迹','右侧没有橙色笔迹','右侧有线条，橙色笔迹在别处'):
            self.assertFalse(g._visual_detail_mentioned(wrong,'右侧有橙色笔迹'),wrong)
        self.assertFalse(g._visual_detail_mentioned('右上方有橙色笔迹','左上方有橙色笔迹'))
        self.assertFalse(g._visual_detail_mentioned('有点累，已经明白','画上有小点'))

    def test_skip_unrelated_or_sensitive_context(self):
        for story in ('今天搬家了，有点轻松，也有点舍不得。','我在画里添了紫色，今天有点开心。','画里橙色让我安心。','我想把橙色留在画里。','画里橙色才是主角。','画里没有橙色。','画里有橙色，不想再说了。'):
            self.assertFalse(g.story_visual_anchor(request(story),self.view),story)
        for extra in (dict(correction=True),dict(corrections=['不是杯子，是手铃。']),dict(focus=[.2,.2]),dict(seed='线'),dict(earlier=[N(reply='右侧有橙色笔迹。')])):
            self.assertFalse(g.story_visual_anchor(request(self.story,**extra),self.view))
        self.assertFalse(g.story_visual_anchor(request(self.story),dict(seen='右侧有橙色笔迹',shift='左侧新增笔迹')))

    def test_visual_only_does_not_upgrade_model_shape(self):
        result=g.visual_observation_reply(request(''),self.view)
        self.assertNotIn('圆环',result['letter'])
        self.assertIn('墨绿',result['letter'])
        self.assertIn('橙色',result['letter'])

    def test_fallback_uses_author_feelings(self):
        result=g.grounded_fallback(request(self.story),dict(self.view,replyAngle='art'),safe)
        self.assertNotIn('圆环',result['letter'])
        for term in ('轻松','舍不得'):self.assertIn(term,result['letter'])


    def test_fallback_surfaces_color_mismatch_without_merging_meaning(self):
        q=request('我今天画了一个角落，蓝色是我想留下的安静，但我也有点怕明天又乱起来。')
        view=dict(seen='左侧有墨绿色笔迹，右侧有橙色笔迹。', observationBasis='model', pixelFacts='左侧有墨绿色笔迹，右侧有橙色笔迹', shift='')
        voice={'letter':'你今天画了一个角落。蓝色是你想留下的安静，同时有点怕明天又乱起来。', 'next':'', 'fallbackReply':True}
        out=g.attach_story_observation(q,view,voice,safe)
        self.assertTrue(out.get('visualMismatch'))
        self.assertIn('蓝色是我想留下的安静',out['letter'])
        self.assertIn('左侧有墨绿色笔迹',out['letter'])
        self.assertLessEqual(out['letter'].count('想留下的安静'),1)
        self.assertNotIn('蓝色就是左侧',out['letter'])




    def test_duplicate_visual_fact_and_open_metaphor_are_rejected(self):
        q=request(self.story)
        duplicated={'letter':'我在右侧看到了你说的橙色。你说有点轻松，我懂那橙色添完的自在。','next':''}
        issues=g.faults(duplicated,q,safe,{'seen':'右侧有橙色笔迹','pixelFacts':'右侧有橙色笔迹'})
        self.assertTrue(any('重复描述颜色' in issue for issue in issues))
        metaphor={'letter':'我在右侧看到了你说的橙色。也有点舍不得，像画中颜色刚落笔的温柔。','next':''}
        issues=g.faults(metaphor,q,safe,{'seen':'右侧有橙色笔迹','pixelFacts':'右侧有橙色笔迹'})
        self.assertTrue(any('隐喻' in issue for issue in issues))

    def test_existing_pigment_gets_location_without_second_pigment(self):
        q=request(self.story)
        voice={'letter':'你画里添了橙色后有点轻松，也有点舍不得。','next':''}
        out=g.attach_story_observation(q,self.view,voice,safe)
        self.assertIn('右侧',out['letter'])
        self.assertEqual(out['letter'].count('橙色'),1)


class EmotionEvidence(unittest.TestCase):
    def terms(self,story):return g.explicit_emotion_terms(story,limit=20)

    def test_other_and_author_in_same_family(self):
        q=request('妈妈有点担心，我却特别紧张。')
        self.assertEqual(self.terms(q.story),['紧张'])
        self.assertTrue(g.emotion_owner_error(q,'你有点担心，也特别紧张。'))
        self.assertFalse(g.emotion_owner_error(q,'妈妈有点担心，你却特别紧张。'))

    def test_same_family_keeps_both_terms(self):
        self.assertEqual(self.terms('我很担心，有点紧张，又有些不安。'),['担心','紧张','不安'])

    def test_reported_speech_does_not_own_the_author(self):
        self.assertEqual(self.terms('我妈妈说：“我很生气，也难过。”我却松了一口气。'),['松了一口气'])

    def test_indirect_recipients(self):
        for story,expected in [('我替她开心。',['开心']),('她替我开心。',[]),('我为外婆高兴。',['高兴']),('外婆有点累，我也累。',['累']),('我担心妈妈会生气。',['担心'])]:
            with self.subTest(story=story):self.assertEqual(self.terms(story),expected)

    def test_not_a_feeling(self):
        self.assertFalse(self.terms('今天画了开心果，积累了一点素材，还画了个可怕的怪兽。'))

    def test_wishes_and_hypotheticals(self):
        for story in ('我希望明天会开心。','我不知道会不会难过。','如果我很生气。','但愿我能安心。'):
            self.assertEqual(self.terms(story),[],story)

    def test_negated_degrees_are_not_arrivals(self):
        for story in ('不再担心','我也没有特别开心','我不太高兴','我并不感到难过','没那么孤单','我不用再担心','我没有丝毫庆幸'):
            self.assertFalse(self.terms(story),story)

    def test_affirmative_after_negative(self):
        self.assertEqual(self.terms('昨天不开心，今天有点开心，刚刚特别开心。'),['开心'])
        self.assertEqual(self.terms('我不是生气，我是庆幸。'),['庆幸'])

    def test_degree_and_sequence(self):
        story='我有点担心，后来却很紧张。'
        self.assertTrue(g.intensity_error(story,'你特别担心，后来却很紧张。'))
        self.assertTrue(g.emotion_clause_issue(story,'你很紧张，也有点担心。'))
        self.assertFalse(g.emotion_clause_issue(story,'你有点担心，后来很紧张。'))

    def test_negated_reply_is_not_an_echo(self):
        for answer in ('你没有特别开心。','妈妈很开心。'):
            report=g.reply_quality_signals(request('我有点开心。'),dict(letter=answer))
            self.assertEqual(report['emotionEcho'],[{'text':'开心','mentioned':False}])

    def test_dated_feelings_stay_dated(self):
        for story in ('昨天我不开心，今天我很高兴。','上午我有点担心，下午我很安心。'):
            out=g.listening_shortcut(request(story),safe)
            self.assertTrue(out['authorOnly'])
            self.assertNotRegex(out['letter'],'过去了|翻篇|放下|因为|突然|终于')
            self.assertEqual(g.reply_quality_signals(request(story),out)['emotionCoverage'],1)

    def test_dated_event_stays_open_to_the_model(self):
        self.assertIsNone(g.listening_shortcut(request('昨天我不开心，今天我很高兴，因为收到了回信。'),safe))

    def test_unstated_result(self):
        for text in ('你已经翻篇了。','这事情你放下了。','你没让妈妈先知道。','这事跟你没关系。','连笔都放得轻了。','这一天过得真充实。'):
            self.assertTrue(g.unsupported_reason_issue('今天我轻松了。',text),text)
        self.assertFalse(g.unsupported_reason_issue('这事我放下了。','这事你放下了。'))

    def test_hypothetical_reaction(self):
        self.assertTrue(g.other_reaction_issue('又怕妈妈会嫌太空。','妈妈已经嫌太空了。'))
        self.assertFalse(g.other_reaction_issue('又怕妈妈会嫌太空。','你怕妈妈会嫌太空。'))

    def test_question_does_not_assume_a_secret(self):
        q=request('我有点孤单。',mode='ask')
        for candidate in ('还有哪部分你还没说完？','你特别孤单的时候在想什么？','是因为你不愿面对吗？'):
            self.assertTrue(g.follow_issues(q,candidate,{},safe),candidate)


class RecoverySafety(unittest.TestCase):
    note='这个不是杯子，是外婆拿过的手铃。'
    def test_reference_keeps_author_quote(self):
        q=request('我还是想把它留在抽屉里。',corrections=[self.note])
        out=g.attach_story_observation(q,{},g.grounded_fallback(q,{},safe),safe)
        self.assertIn('手铃',out['letter'])
        self.assertIn('你还是想把手铃留在抽屉里',out['letter'])
        self.assertNotIn('「你',out['letter'])
        self.assertNotIn('杯子',out['letter'])

    def test_single_unquoted_pronoun(self):
        q=request('它一直在抽屉里。',corrections=[self.note])
        voice={'letter':'它一直在抽屉里。','next':'你想从哪里说起？'}
        result=g.resolve_corrected_reference(q,voice,safe)
        self.assertEqual(result,dict(voice,letter='手铃一直在抽屉里。'))
        self.assertEqual(g.resolve_corrected_reference(q,result,safe),result)

    def test_ambiguous_or_changed_subject(self):
        voice={'letter':'它一直在抽屉里。','next':''}
        for story,notes in [('它们还在。',[self.note]),('另一个盒子里放着它。',[self.note]),('它一直在。',[self.note,'这个不是猫，是小狗。']),('今天我又画了一朵花。',[self.note])]:
            self.assertEqual(g.resolve_corrected_reference(request(story,corrections=notes),voice,safe),voice)

    def test_stop_respected_even_during_recovery(self):
        for story in ('我很开心，不想再说了。','别分析我，我有点开心。'):
            self.assertIsNone(g.grounded_fallback(request(story),{},safe))

    def test_rejected_location_not_reinserted(self):
        q=request(StoryVisual.story,avoid=['我在右侧看到了你说的橙色。'])
        self.assertFalse(g.story_visual_anchor(q,StoryVisual.view))

    def test_flipped_picture_flips_anchor(self):
        q=request(StoryVisual.story)
        for zone in ('左侧','右侧','左上方','右下方'):
            view=dict(StoryVisual.view,pixelFacts=zone+'有橙色笔迹')
            out=g.attach_story_observation(q,view,g.grounded_fallback(q,view,safe),safe)
            self.assertEqual(out['letter'].count('橙色'),1)
            self.assertIn(zone,out['letter'])
            self.assertTrue(all(term in out['letter'] for term in out.get('replyFocus',[])))

    def test_blank_evidence_is_explicit(self):
        q=request('')
        view={'seen':'画里是一个圆环。','observationBasis':'model'}
        out=g.visual_observation_reply(q,view)
        self.assertTrue(out['noNewVisualEvidence'])
        self.assertNotIn('圆环',out['letter'])
        self.assertFalse(g.reply_quality_signals(q,out,view)['visualDetails'])

    def test_negative_visual_detail_is_literal(self):
        self.assertTrue(g._visual_detail_mentioned('左侧没有明显笔迹。','左侧没有明显笔迹'))
        self.assertFalse(g._visual_detail_mentioned('左侧有明显笔迹。','左侧没有明显笔迹'))

    def test_visual_fact_not_added_when_screen_rejects_it(self):
        voice={'letter':'画完后，有点轻松，也有点舍不得。','next':''}
        out=g.attach_story_observation(request(StoryVisual.story),StoryVisual.view,voice,lambda x:'右侧' in x['letter'])
        self.assertEqual(out,voice)

    def test_double_picture_is_not_a_request_to_compare(self):
        story='我终于搬出来独居，晚上不用再担心打扰室友了。'
        for context in (dict(first='jpeg'),dict(previous='jpeg'),dict(first='jpeg',focus=[.4,.5])):
            q=request(story,mode='ask',**context)
            view={'shift':'右侧新增了绿色笔迹。'}
            out=g.grounded_fallback(q,view,safe)
            self.assertIn('室友',out['letter'])
            self.assertNotRegex(out['letter']+out['next'],'绿色|笔迹|画面|两张画')
            self.assertTrue(out['next'])

    def test_compare_and_later_story_use_different_evidence(self):
        view={'shift':'右侧新增了绿色笔迹。'}
        for story in ('画面发生了什么变化？','这两张画有什么不同？','哪里变了？'):
            out=g.grounded_fallback(request(story,first='jpeg'),view,safe)
            self.assertIn('右侧新增了绿色笔迹',out['letter'])
        for story in ('我心情有变化，今天很开心。','不用比较两张画，我只想聊聊今天。','换个角度说说我的事。'):
            out=g.grounded_fallback(request(story,first='jpeg'),view,safe)
            self.assertNotIn('绿色笔迹',out['letter'])

    def test_measured_change_is_visible_on_first_read(self):
        view=dict(StoryVisual.view,shift='右侧新增了绿色笔迹。')
        out=g.visual_observation_reply(request('',first='jpeg'),view)
        self.assertIn('右侧新增了绿色笔迹',out['letter'])
        self.assertIn('墨绿',out['letter'])

    def test_cumulative_visual_history(self):
        view=dict(StoryVisual.view,composition='周围有明显留白。')
        q=request('',priorObservation='左侧有墨绿色笔迹。右侧有橙色笔迹。周围有明显留白。')
        self.assertTrue(g.visual_observation_reply(q,view)['noNewVisualEvidence'])

    def test_correction_does_not_replace_pronoun_inside_quote(self):
        q=request('它还在。',corrections=[self.note])
        out=g.resolve_corrected_reference(q,{'letter':'你说「它还在」。'},safe)
        self.assertIn('手铃',out['letter'])
        self.assertIn('「它还在」',out['letter'])

    def test_unstated_environment_and_action_are_rejected(self):
        story='门卡今天还回去了，终于没人再等我加班了，我挺轻松的。'
        self.assertTrue(g.unsupported_reason_issue(story,'这下不用再赶着走，连电梯都安静了。'))

    def test_unstated_scene_state_and_importance_are_rejected(self):
        story='门卡今天还回去了，有点失落，还是想回原来的工位看看。'
        self.assertTrue(g.unsupported_reason_issue(story,'原来的位置现在空着，没放东西，但你还是想坐一坐。'))
        q=request('右边这个小点才是主角。',mode='ask')
        self.assertTrue(g.follow_issues(q,'右边这个小点才是主角，你是在什么时候意识到它的位置如此关键的？',{},safe))

    def test_unsupported_emotional_labels_are_rejected(self):
        story='我终于搬出来独居，晚上不用再担心打扰室友了。'
        self.assertTrue(g.unsupported_reason_issue(story,'你终于搬出来了，这事儿挺有分量的。'))
        self.assertTrue(g.unsupported_reason_issue(story,'晚上不用再担心打扰室友了，这种自由感确实不一样。'))
        self.assertTrue(g.unsupported_reason_issue(story,'你终于搬出来独居了，这步走得很稳。'))
        self.assertTrue(g.unsupported_reason_issue(story,'晚上不用再担心打扰室友了，是种自由，也是种责任。'))
        self.assertTrue(g.unsupported_reason_issue(story,'你已经走出来了，这份选择很勇敢。'))
        self.assertFalse(g.unsupported_reason_issue('我搬出来后特别有安全感。','搬出来后特别有安全感。'))

    def test_no_unstated_exoneration_or_motive(self):
        q=request('我担心妈妈会误会，但同事的生气不是我的。')
        self.assertTrue(g.unsupported_reason_issue(q.story,'同事生气这事确实和你无关。'))
        self.assertTrue(g.unsupported_reason_issue('同事挺生气的，我反倒有一点庆幸今天说清楚了。','但同事生气的事你没责任。'))
        self.assertTrue(g.unsupported_reason_issue('同事挺生气的，我反倒有一点庆幸今天说清楚了。','有一点庆幸是真敢这么想，挺实在的。'))
        self.assertTrue(g.unsupported_reason_issue('门卡今天回去了，我有点失落，还惦记着原来的工位。','想回去看看，说明那地方对你来说还有份特别的熟悉感。'))
        self.assertTrue(g.follow_issues(request('同事挺生气的，我反倒有一点庆幸今天说清楚了。',mode='ask'),'你提到庆幸时，是哪一部分的澄清让你有这种感觉？',{},safe))
        self.assertTrue(g.follow_issues(request('同事挺生气的，我反倒有一点庆幸今天说清楚了。',mode='ask'),'你提到庆幸时，是哪种具体的说清楚让你感到安心？',{},safe))
        self.assertTrue(g.intensity_error('同事挺生气的。','同事气得不轻。'))
        self.assertTrue(g.unsupported_reason_issue('妈妈有点担心，我特别紧张。','妈妈有点担心，你却特别紧张，这反差真让人意外。'))
        self.assertTrue(g.follow_issues(request('右边那个小点才是主角。',mode='ask'),'这个小点才是主角，你是基于什么具体观察做出这个判断的？',{},safe))
        self.assertTrue(g.follow_issues(request('我有点舍不得。',mode='ask'),'是什么让你这么舍不得？',{},safe))

    def test_model_only_visual_is_not_verified_quality_evidence(self):
        q=request('')
        signals=g.reply_quality_signals(q,{'letter':'画里有一个圆环。'},{'seen':'画里有一个圆环。','observationBasis':'model'})
        self.assertFalse(signals['visualGrounded'])

    def test_story_reply_can_cite_one_pixel_fact_without_interpreting_it(self):
        q=request('我在画里画了线条，今天有点开心。')
        view={'observationBasis':'pixels','pixelFacts':'中央有蓝色线条','seen':'中央有蓝色线条'}
        voice={'letter':'你今天画了线条，也有点开心。','next':''}
        out=g.attach_story_observation(q,view,voice,safe)
        self.assertIn('核对到中央有蓝色线条',out['letter'])
        self.assertIn('开心',out['letter'])
        self.assertNotIn('代表',out['letter'])
        self.assertNotIn('象征',out['letter'])

    def test_story_personal_meaning_does_not_trigger_pixel_citation(self):
        q=request('画里的蓝色让我想起去年看到的海面，今天有点开心。')
        view={'observationBasis':'pixels','pixelFacts':'中央有蓝色笔迹','seen':'中央有蓝色笔迹'}
        voice={'letter':'你说蓝色让你想起去年的海面，也有点开心。','next':''}
        out=g.attach_story_observation(q,view,voice,safe)
        self.assertNotIn('核对到',out['letter'])

    def test_story_color_does_not_pull_in_an_unrelated_pixel_color(self):
        q=request('我在画里添了紫色，今天有点开心。')
        view={'observationBasis':'pixels','pixelFacts':'左侧有墨绿色笔迹','seen':'左侧有墨绿色笔迹'}
        voice={'letter':'你在画里添了紫色，今天有点开心。','next':''}
        out=g.attach_story_observation(q,view,voice,safe)
        self.assertNotIn('墨绿色',out['letter'])
        self.assertNotIn('左侧',out['letter'])

    def test_visual_metaphor_is_not_added_to_author_meaning(self):
        q=request('画里我添了橙色，画完有点轻松，也有点舍不得。')
        out={'letter':'我在右侧看到了你说的橙色。你画里添橙色后有点轻松，也有点舍不得。这颜色放得真巧，像把光塞进了角落。','next':''}
        self.assertTrue(any('隐喻' in issue for issue in g.faults(out,q,safe,{'seen':'右侧有橙色笔迹','pixelFacts':'右侧有橙色笔迹'})))

    def test_explicit_natural_language_correction_is_detected(self):
        self.assertTrue(g.correction_intent('蓝色的不是山，是妈妈给我织的围巾。'))
        self.assertTrue(g.correction_intent('我不是难过，是生气。'))
        self.assertTrue(g.correction_intent('蓝色是围巾，不是山。'))
        self.assertTrue(g.correction_intent('你把蓝色看成山了，其实是围巾。'))
        self.assertFalse(g.correction_intent('今天不是很忙，我画完了。'))
        self.assertFalse(g.correction_intent('我把蓝色画成了一条线。'))

    def test_natural_corrections_enter_history_without_api_normalization(self):
        q = request('蓝色是围巾，不是山。')
        self.assertIn('蓝色是围巾，不是山。', g.corrections(q))
        q = request('你把蓝色看成山了，其实是围巾。')
        self.assertIn('你把蓝色看成山了，其实是围巾。', g.corrections(q))
