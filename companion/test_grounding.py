from unittest import TestCase,main
from types import SimpleNamespace as N
from io import BytesIO
import base64
from PIL import Image,ImageDraw
from grounding import explicit_emotions,explicit_emotion_terms,object_name,named_object,avoid,corrections,faults,confirmation,similar,effective_mode,validated_focus,role_claim_error,emotion_owner_error,visual_reply_issues,reply_integrity,intensity_error,repeated_opening,repeated_reply_shape,reply_coverage_issues,stale_correction_terms,correction_lock_issue,correction_history,repeated_correction_issue,negation_preservation_issue,subject_action_issue,time_order_issue,visual_author_split_issue,abstention_issue,change_scope_issue,emotion_pair_issue,reply_length_issue,template_surface_issue,angle_rotation_issue,semantic_overlap_issue,repeated_reply_shell_issue,overcomfort_issue,psychology_overreach_issue,concrete_ack_issue,reply_quality_signals,feedback_depth_hint,reply_depth_issues,visual_depth_issues,listening_shortcut,unsupported_emotion_claim,invented_detail,unsupported_reason_issue,follow_issues,focal_issue,trim_evaluative_tail,relation_issue,cite_visible_details,changed_palette_issue,unsupported_quote,choose_reply_angle,REPLY_ANGLE_LABELS,grounded_fallback,reply_angle_issues,visual_detail_inventory,_visual_detail_mentioned,continuity_emotion_terms,visual_rotation_details,correction_summary,_visual_detail_mentioned,other_reaction_issue,visual_observation_reply,needs_grounded_recovery,attach_story_observation
from evidence import visual_facts,measure,compare_works,composition_fact,visible_colors,unsupported_colors,geometry_fact,literal_shape_description
from grounding import _followup_anchor,_followup_kind,_specific_followups,_choose_followup,emotion_clause_map,emotion_clause_issue,hard_grounding_fault,needs_grounded_recovery,degree_preservation_error,temporal_emotion_inference_issue,author_wish_completion_issue

def request(**kwargs):
    return N(**dict({'story':'','earlier':[],'correction':False,'corrections':[],'avoid':[],'mode':'listen','feedback':'','first':'','focus':None,'image':''},**kwargs))

def picture(which=''):
    im=Image.new('RGB',(720,480),'white');d=ImageDraw.Draw(im)
    d.line([(50,100),(120,260),(60,400)],fill='#a384c9',width=11)
    if which=='added':d.ellipse((610,205,636,231),fill='#ee7049')
    buf=BytesIO();im.save(buf,'JPEG',quality=92)
    return 'data:image/jpeg;base64,'+base64.b64encode(buf.getvalue()).decode()

class ReplyIntegrityContracts(TestCase):
    def test_v32_no_fictional_physical_analogy(self):
        self.assertTrue(reply_integrity('我觉得特别疲惫。','我懂那种累，像刚跑完步又没喝够水。'))

    def test_v32_honor_not_wanting_to_talk(self):
        q=request(story='今天不想再讲其他事。',mode='ask')
        self.assertEqual(effective_mode(q),'listen')

    def test_v32_no_invented_duration_or_consequence(self):
        self.assertTrue(reply_integrity('我觉得特别疲惫。','那段时间确实挺累的吧。'))
        self.assertTrue(reply_integrity('同事挺生气的，我反倒有一点庆幸今天说清楚了。','同事气得够呛，你庆幸事情没拖成烂摊子。'))
        self.assertTrue(intensity_error('同事挺生气的。','同事气得够呛。'))

    def test_v32_emotional_degree_does_not_imply_physical_reaction(self):
        self.assertTrue(intensity_error('我不是难过，我就是很生气。','你已经气到说不出话了。'))
        self.assertFalse(intensity_error('我气到说不出话。','你气得说不出话。'))

    def test_v32_drawing_does_not_prove_object_has_never_moved(self):
        self.assertTrue(relation_issue('它一直在抽屉里，今天我把它画出来了。','它一直没动，你今天把它画下来了。'))
        self.assertFalse(relation_issue('我确认这个东西一直没动，今天画了下来。','你说它一直没动，今天你把它画了下来。'))

    def test_v32_delay_does_not_prove_delayed_start(self):
        self.assertTrue(relation_issue('今天把拖了很久的报告交了。','你拖了很久才动笔。'))
        self.assertFalse(relation_issue('拖了很久才动笔，今天交了报告。','你拖了很久才动笔，今天终于交了。'))

    def test_v32_measured_change_does_not_prove_other_pixels_stationary(self):
        q=request(story='我给窗外添了点东西。')
        view={'shift':'右侧新增了绿色笔迹。'}
        self.assertTrue(changed_palette_issue(q,'绿色是新增的，旧的橙色位置没动。',view))
        self.assertFalse(changed_palette_issue(q,'右侧新增了绿色笔迹。',view))

    def test_v32_desired_location_is_not_an_observed_past_action(self):
        self.assertTrue(relation_issue('我就想让它待在角落里。','那个扇子一直放在那儿。'))
        self.assertFalse(relation_issue('我就想让它待在角落里。','你想让扇子留在那里。'))

    def test_v32_preserves_silent_art_intent(self):
        story='说到这儿我不想再说了。我只是想把这一笔留着。'
        self.assertTrue(relation_issue(story,'我懂你不想再说的心情。'))
        self.assertFalse(relation_issue(story,'那就把这一笔留着，按你自己的意思保留它。'))

    def test_v32_rich_reply_length_has_upper_limit(self):
        text='你说得很具体。' * 21
        self.assertTrue(any('110' in issue for issue in reply_integrity('今天画了几笔。',text)))

    def test_single_focus_respects_priority_even_when_other_marks_are_visible(self):
        story='我画的那个小点才是主角。'
        self.assertTrue(focal_issue(story,'橙色小点和紫色笔迹像各自独立的主角。'))
        self.assertTrue(focal_issue(story,'小点在右，紫色在左。'))
        self.assertTrue(focal_issue(story,'你画的小点确实最抢眼。'))
        self.assertTrue(focal_issue(story,'你说小点是主角，它也最醒目。'))
        self.assertFalse(focal_issue(story,'原来这个不起眼的小点才是主角。'))
        self.assertTrue(focal_issue('这一点橙色才是我想画的。','右边的紫色才是重点。'))
        self.assertFalse(focal_issue('画里有小点和紫色。','小点在右，紫色在左。'))

    def test_author_focal_reply_does_not_require_unrelated_pixels(self):
        self.assertFalse(cite_visible_details(request(story='这点橙色才是我想画的。')))
        self.assertFalse(cite_visible_details(request(story='我想让它待在角落里。')))
        self.assertFalse(cite_visible_details(request(story='我只想把这点开心留在画里。')))
        self.assertTrue(cite_visible_details(request(story='这点橙色才是我想画的。',feedback='换一个可核实的画面细节')))
        self.assertTrue(cite_visible_details(request(story='窗外又添了一笔。')))

    def test_waiting_role_and_action_are_preserved(self):
        story='以后没人再等我交班了，我挺自在。'
        self.assertTrue(relation_issue(story,'以后你不用等人交班了。'))
        self.assertTrue(relation_issue(story,'这下没人催你交班了。'))
        self.assertFalse(relation_issue(story,'再没人等你交班，能自在一点。'))

    def test_questions_cannot_turn_occurrence_into_timing_choice(self):
        self.assertTrue(relation_issue('我今天办完了手续。','你为什么选在今天办手续？'))
        self.assertFalse(relation_issue('我特意今天办完手续。','你为什么选在今天办手续？'))

    def test_drawing_does_not_imply_handling_the_object(self):
        self.assertTrue(relation_issue('我把抽屉里的手铃画下来了。','你把手铃从抽屉里拿出来了。'))
        self.assertFalse(relation_issue('我拿出了抽屉里的手铃，把它画了下来。','你把手铃从抽屉里拿出来了。'))

    def test_change_color_uses_the_before_after_measurement(self):
        q=request(story='我给窗外添了点东西。')
        view={'shift':'右侧新增了绿色笔迹。'}
        self.assertTrue(changed_palette_issue(q,'你给窗外添了橙蓝两色笔迹，绿笔在右。',view))
        self.assertTrue(changed_palette_issue(q,'你给窗外添了橙蓝两笔，绿笔在右。',view))
        self.assertFalse(changed_palette_issue(q,'你给窗外添了绿色笔迹，原先的蓝线还在。',view))

    def test_no_longer_hearing_is_not_the_sound_stopping(self):
        story='钥匙还回去了，不用再听那阵敲门声。'
        self.assertTrue(relation_issue(story,'钥匙还回去了，那阵敲门声没了。'))
        self.assertFalse(relation_issue(story,'还了钥匙，你也不用再听那阵敲门声了。'))

    def test_cannot_invent_verbatim_speech(self):
        q=request(story='刚把考试结果告诉家里。')
        self.assertTrue(unsupported_quote(q,'他们没多问，只说‘行了’。'))
        self.assertTrue(relation_issue(q.story,'他们听完没多问，就安静听着。'))
        self.assertFalse(unsupported_quote(q,'你把考试结果告诉家里了。'))
        q.story='刚把考试结果告诉家里。他们只说「知道了」。'
        self.assertFalse(unsupported_quote(q,'他们只说“知道了”。'))

    def test_subjects_and_adjacent_positive_feelings_remain_distinct(self):
        self.assertEqual(explicit_emotions('同事很生气，我反而有一点庆幸。'),['庆幸'])
        self.assertEqual(explicit_emotions('我觉得挺痛快，又怕妈妈嫌太空。'),['痛快','害怕'])

    def test_only_trim_separable_generic_verdict(self):
        self.assertEqual(trim_evaluative_tail('舍不得这个地方，又期待新工作，这种矛盾感挺真实。'),'舍不得这个地方，又期待新工作。')
        self.assertEqual(trim_evaluative_tail('你说那天画里的光看起来很真实。'),'你说那天画里的光看起来很真实。')


    def test_rejects_mixed_roles_and_advice(self):
        story='屋里只剩我一个人了，今晚有点孤单。'
        self.assertTrue(reply_integrity(story,story+'有空的话，可以给自己泡杯热的喝。但我不需要建议。'))
        self.assertTrue(reply_integrity('我不是难过，我就是很生气。','我听见了。我就是很生气。'))
        self.assertFalse(reply_integrity(story,'今晚一个人待在屋里，你心里有些孤单。'))
    def test_rejects_visual_mind_reading(self):
        self.assertTrue(reply_integrity('我只想把开心留在画里。','那片紫色笔迹像是想让这份开心更沉得住。'))

    def test_repeated_opening_even_with_different_tail(self):
        self.assertTrue(repeated_opening('明天就要搬走了，确实舍不得。',['明天就要搬走了，今天可以多看会儿窗外。']))
        self.assertTrue(repeated_opening('明天搬走，确实舍不得这里。你留下的画还在。',['明天搬走，确实舍不得这里。连空气都轻了。']))
        self.assertFalse(repeated_opening('难得你把舍不得说出来。',['明天就要搬走了，确实舍不得。']))

    def test_rejects_new_emotion_attributed_to_author(self):
        story='我刚把考试结果告诉家里。'
        self.assertTrue(unsupported_emotion_claim(story,'那一刻肯定挺紧张的，但说出来后心里反而轻松了些。'))
        self.assertFalse(unsupported_emotion_claim(story,'你刚把考试结果告诉家里，今天已经谈过这件事了。'))
        self.assertFalse(unsupported_emotion_claim('我也是真心替她开心。','你真心为她开心。'))
        self.assertFalse(unsupported_emotion_claim('妈妈很担心，我反倒很轻松。','妈妈担心，你倒觉得轻松。'))
        self.assertFalse(unsupported_emotion_claim('半年欠的钱终于还完了。','真替你开心，这笔钱今天还完了。'))

    def test_rejects_same_sentence_emotion_expansion(self):
        story='门卡今天还回去了，终于没人再等我加班了，我挺轻松的。'
        self.assertTrue(unsupported_emotion_claim(story,'门卡今天还回去了，我挺轻松的，这感觉真踏实。'))
        self.assertTrue(unsupported_emotion_claim(story,'门卡还回去了，这下可以安心了。'))
        self.assertFalse(unsupported_emotion_claim(story,'你说自己挺轻松的。'))

class ShapeVocabularyContracts(TestCase):
    def test_no_object_names_in_factual_observation(self):
        self.assertTrue(literal_shape_description('橙色矩形框内有蓝色折线。'))
        self.assertTrue(literal_shape_description('绿色三角形在绿色长方形上方，蓝色波浪线在绿色长方形下方。'))
        self.assertTrue(literal_shape_description('蓝色弧形在上，墨绿色L形在下。'))
        self.assertFalse(literal_shape_description('墨绿色直线在左，橙色云朵在右。'))
        self.assertFalse(literal_shape_description('右边有一颗蓝色松果。'))
        self.assertFalse(literal_shape_description('画面表示很伤心。'))

class PigmentContracts(TestCase):
    def test_neutral_linework_never_invents_green(self):
        im=Image.new('RGB',(720,480),'white');d=ImageDraw.Draw(im)
        d.ellipse((260,120,450,350),outline='#181818',width=8)
        b=BytesIO();im.save(b,'JPEG',quality=90)
        q=request(image='data:image/jpeg;base64,'+base64.b64encode(b.getvalue()).decode())
        self.assertEqual(visible_colors(q),['黑色'])
        self.assertNotIn('墨绿',visual_facts(q)[0]);self.assertNotIn('墨绿',composition_fact(q))
        self.assertEqual(unsupported_colors('中央是墨绿色笔迹，还有红点。',visible_colors(q)),['墨绿','红'])
        self.assertFalse(unsupported_colors('我想到了那条红色的围巾。',visible_colors(q),'红色围巾'))
        self.assertFalse(unsupported_colors('黑线在中央。',visible_colors(q)))

class VisualReplyContracts(TestCase):
    def test_no_story_requires_visual_substance(self):
        view={'seen':'黑色曲线在画面中央。','shift':'','composition':'主要笔迹周围都有明显留白。','pixelFacts':'中央有黑色笔迹','palette':['黑色']}
        self.assertTrue(visual_reply_issues({'letter':'我盯着看了，没漏掉。'},view))
        self.assertTrue(visual_reply_issues({'letter':'黑线有三段转折，最粗的在右下角。'},view))
        self.assertFalse(visual_reply_issues({'letter':'黑色曲线集中在中央，周围留有空白。'},view))
    def test_geometry_about_ink_not_psychology(self):
        im=Image.new('RGB',(720,480),'white');ImageDraw.Draw(im).line([(270,220),(450,245)],fill='black',width=12)
        b=BytesIO();im.save(b,'JPEG',quality=94);q=request(image='data:image/jpeg;base64,'+base64.b64encode(b.getvalue()).decode())
        self.assertIn('留白',geometry_fact(q))

class GroundingContracts(TestCase):
    def test_corrected_name_carries_through(self):
        q=request(story='它陪我散了好多次步。',corrections=['那不是树，是奶奶留下的木拐杖。'])
        self.assertEqual(object_name(q),'木拐杖')
        self.assertEqual(avoid(q),['树'])
        self.assertTrue(faults({'letter':'好看的树给你留下很多记忆。','next':''},q,lambda _:False))
        self.assertFalse(faults({'letter':'木拐杖陪着你走过了那些散步的日子。','next':''},q,lambda _:False))
    def test_emotion_negation(self):
        self.assertEqual(explicit_emotions('我不是难过，就是生气。'),['生气'])
        self.assertEqual(explicit_emotions('现在不用再担心了，我很自在。'),['自在'])
        self.assertEqual(explicit_emotions('不想搬走，但真的很期待新工作。'),['不舍','期待'])
    def test_third_person_emotions_are_not_the_authors(self):
        self.assertEqual(explicit_emotions('我的妈妈很生气，我只觉得疲惫。'),['疲惫'])
        q=request(story='我的妈妈很生气，我只觉得疲惫。')
        self.assertTrue(emotion_owner_error(q,'你真的很生气，也累了。'))
        self.assertFalse(emotion_owner_error(q,'妈妈生气的时候，你感到疲惫。'))
        self.assertEqual(explicit_emotions('同桌说她很难过，我替她开心。'),['开心'])
        self.assertEqual(explicit_emotions('她很担心，我不害怕，只是期待。'),['期待'])
        self.assertEqual(explicit_emotions('我一点都不开心，只是终于松了一口气。'),['自在'])
        self.assertEqual(explicit_emotions('嫉妒同学考得好，又真的替她开心。'),['开心','嫉妒'])
    def test_emotion_not_minimized_or_replaced(self):
        q=request(story='我不是难过，我就是很生气。')
        self.assertTrue(faults({'letter':'这点小事让你生气了。','next':''},q,lambda _:False))
        q=request(story='嫉妒同学考得好，又真的替她开心。')
        self.assertTrue(faults({'letter':'你羡慕同学的成绩，也替她高兴。','next':''},q,lambda _:False))
        self.assertEqual(explicit_emotions('我只是羡慕她，谈不上嫉妒。'),['羡慕'])
        self.assertEqual(explicit_emotions('我很期待独自旅行。'),['期待'])
        self.assertEqual(explicit_emotions('上午面试失败了，特别委屈。'),['委屈'])
        q=request(story='左边不是树，是爷爷以前用的拐杖。',correction=True)
        self.assertTrue(faults({'letter':'你画的拐杖，我记得它木纹的样子。','next':''},q,lambda _:False))
    def test_emotion_correction_not_object(self):
        q=request(story='我不是难过，我是生气。',correction=True)
        self.assertEqual(object_name(q),'')
        self.assertEqual(avoid(q),[])
    def test_listen_and_open_question(self):
        q=request(story='我今天好累。')
        self.assertTrue(faults({'letter':'你今天很累，建议你先去睡一觉。','next':''},q,lambda _:False))
        q.mode='ask'
        self.assertTrue(faults({'letter':'你今天很累。','next':'是吗？'},q,lambda _:False))
    def test_compare_fallback_surfaces_measured_change(self):
        q=request(story='换个角度看看，告诉我画面发生了什么变化。',first='data:image/jpeg;base64,x')
        out=grounded_fallback(q,{'replyAngle':'event','shift':'左侧的笔迹有变化。'},lambda _:False)
        self.assertIsNotNone(out)
        self.assertIn('左侧的笔迹有变化',out['letter'])

    def test_other_person_worry_does_not_become_a_fact(self):
        story='头一回画这么简单，觉得挺痛快，又怕妈妈会嫌太空。'
        self.assertTrue(other_reaction_issue(story,'你又怕妈妈觉得太空，仿佛已经看见她皱眉。'))
        self.assertFalse(faults({'letter':'你头一回画这么简单，真挺痛快的；又怕妈妈觉得太空，这担心也在。','next':'哪一部分让你觉得痛快？'},request(story=story,mode='ask'),lambda _:False))

    def test_end_turn_with_following_art_intent_stops_the_conversation(self):
        q=request(story='说到这儿我不想再说了。我只是想把这一笔留着。')
        value=listening_shortcut(q,lambda _:False)
        self.assertIsNotNone(value)
        self.assertTrue(value.get('paused'))
        self.assertEqual(value.get('next'),'')

    def test_event_fallback_keeps_explicit_feeling(self):
        q=request(story='门卡今天还回去了，终于没人再等我加班了，我挺轻松的。')
        q.replyDepth='full'
        value=grounded_fallback(q,{'replyAngle':'event'},lambda _:False)
        self.assertIsNotNone(value)
        self.assertIn('门卡今天还回去了',value['letter'])
        self.assertIn('轻松',value['letter'])

    def test_fallback_uses_feeling_angle_without_the_event_shell(self):
        q=request(story='今天终于忙完了，我很轻松，但也有点舍不得这一天结束。')
        value=grounded_fallback(q,{'replyAngle':'feeling'},lambda _:False)
        self.assertIsNotNone(value)
        self.assertIn('轻松',value['letter'])
        self.assertIn('舍不得',value['letter'])
        self.assertNotIn('我也想把这句和你的',value['letter'])

    def test_fallback_uses_choice_angle_when_author_named_a_choice(self):
        q=request(story='我想把这一笔留在画里。')
        value=grounded_fallback(q,{'replyAngle':'choice'},lambda _:False)
        self.assertIsNotNone(value)
        self.assertIn('这一笔',value['letter'])
        self.assertNotIn('我听到了',value['letter'])

    def test_event_fallback_varies_by_coexisting_feeling(self):
        first=request(story='门卡今天还回去了，有点失落，还是想回原来的工位看看。')
        first.replyDepth='full'
        incomplete={'letter':'门卡今天回去了，有点失落。'}
        self.assertAlmostEqual(reply_quality_signals(first,incomplete,{})['factCoverage'],1/3)
        self.assertTrue(needs_grounded_recovery(first,incomplete,{}))
        value=grounded_fallback(first,{'replyAngle':'event'},lambda _:False)
        self.assertEqual(reply_quality_signals(first,value,{})['factCoverage'],1.0)
        self.assertIsNotNone(value)
        self.assertIn('失落',value['letter'])

    def test_shift_fallback_keeps_visual_and_explicit_emotion_as_separate_layers(self):
        q=request(story='我一直很舍不得用它。画面发生了什么变化？',mode='ask',first='data:image/jpeg;base64,x')
        value=grounded_fallback(q,{'replyAngle':'event','shift':'右侧新增了绿色笔迹。'},lambda _:False)
        self.assertIsNotNone(value)
        self.assertIn('右侧新增了绿色笔迹',value['letter'])
        self.assertIn('舍不得',value['letter'])
        self.assertIn('原因',value['letter'])

    def test_ask_fallback_keeps_a_grounded_question(self):
        q=request(story='我终于搬出来独居，晚上不用再担心打扰室友了。',mode='ask')
        value=grounded_fallback(q,{'replyAngle':'event','seen':'中央有蓝色笔迹。'},lambda _:False)
        self.assertIsNotNone(value)
        self.assertTrue(value.get('next'))
        self.assertIn('室友',value['next'])

    def test_full_story_reply_requires_depth(self):
        q=request(story='今天终于忙完了，橙色是我给自己留的一点轻松，但我也有一点舍不得这一天结束。')
        q.replyDepth='full'
        shallow={'letter':'橙色是你的轻松，可你还是舍不得这一天结束。'}
        rich={'letter':'你说今天终于忙完了，橙色是你给自己留的一点轻松。可你又舍不得这一天结束，这两层感受我都先按你的话记住。'}
        self.assertTrue(reply_depth_issues(q,shallow))
        self.assertFalse(reply_depth_issues(q,rich))

    def test_repeated_reply(self):
        self.assertTrue(similar('你现在需要的是自己的时间。','你现在需要的是自己的时间，可以慢慢来。'))
        self.assertFalse(similar('橙色在右侧，紫色在左侧。','你画的两块颜色之间隔了很大的留白。'))


    def test_repeated_reply_shape_catches_template_with_new_words(self):
        earlier=['你说起今天交完报告，我听见了那份轻松。我先把它留在这里，不替你补原因。']
        current='你提到明天的反馈，我听到了你的担心。我先按你的话记着，不把它改成别的故事。'
        self.assertTrue(repeated_reply_shape(current, earlier))

    def test_repeated_reply_shape_allows_plain_specific_reply(self):
        earlier=['你说起今天交完报告，我听见了那份轻松。我先把它留在这里，不替你补原因。']
        current='你今天交完报告，松了一口气，也担心明天的反馈。'
        self.assertFalse(repeated_reply_shape(current, earlier))
    def test_pixel_location_and_delta(self):
        q=request(image=picture('added'),first=picture(),focus=(.865,.455))
        basic,focus=visual_facts(q)
        self.assertIn('橙色',focus);self.assertIn('右侧',focus);self.assertIn('紫色',basic)
        hints,shift,region=measure(q)
        self.assertIn('新增了橙色',shift);self.assertEqual(region,[.865,.455]);self.assertTrue(hints)
    def test_cross_work_comparison(self):
        shift=compare_works(picture('added'),picture())
        self.assertTrue('橙色' in shift or '紫色' in shift);self.assertIn('占比',shift)
    def test_composition_distinguishes_two_artworks(self):
        together=composition_fact(request(image=picture('added')))
        self.assertIn('紫色',together);self.assertIn('橙色',together)
        self.assertIn('左侧',together);self.assertIn('右侧',together)
        self.assertNotEqual(together,composition_fact(request(image=picture())))
    def test_object_ownership_also_checks_questions(self):
        q=request(story='没有它我还真不知道怎么记起那些散步的日子。',mode='ask',corrections=['左边那块不是树，是爷爷以前用的拐杖。'])
        self.assertTrue(role_claim_error(q,'你最喜欢在哪个季节用它去散步？'))
        self.assertTrue(role_claim_error(q,'你靠着拐杖走过的日子。'))
        self.assertFalse(role_claim_error(q,'这根拐杖让你记起那些散步的日子。'))
        q.story='我也用过这根拐杖。'
        self.assertFalse(role_claim_error(q,'你用这根拐杖走过的日子。'))
    def test_listen_does_not_promise_or_advise(self):
        q=request(story='明天要搬走了，舍不得这个地方。')
        self.assertTrue(faults({'letter':'这里确实让人舍不得。你慢慢整理，不用着急，我陪你一起把东西留下。','next':''},q,lambda _:False))
    def test_semantic_focus_must_quote_actual_story(self):
        q=request(story='今天把他的杯子收起来了。我不想听建议。')
        self.assertIsNotNone(validated_focus(q,{'anchor':'把他的杯子收起来了','lens':'event'}))
        self.assertIsNone(validated_focus(q,{'anchor':'他再也不会回来','lens':'event'}))
        self.assertIsNone(validated_focus(q,{'anchor':'不想听建议','lens':'feeling'}))
    def test_response_honors_event_not_only_preference(self):
        q=request(story='今天把他的杯子收起来了。我不想听建议。')
        self.assertTrue(faults({'letter':'不听建议是你的选择，我尊重你。','next':''},q,lambda _:False))
        self.assertFalse(faults({'letter':'今天你收起了他的杯子，这件事由你自己决定。','next':''},q,lambda _:False))
    def test_explicit_no_advice_overrides_act_mode(self):
        q=request(story='今天只想说说，不想听建议。',mode='act')
        self.assertEqual(effective_mode(q),'listen')
        self.assertEqual(effective_mode(request(story='我今晚好累。',mode='act')),'act')
    def test_question_with_advice_is_rejected(self):
        q=request(story='今晚有点孤单。',mode='ask')
        self.assertTrue(faults({'letter':'今晚的孤单确实不好受。','next':'要不要开台灯？'},q,lambda _:False))
    def test_blank_focus(self):
        q=request(image=picture(),focus=(.9,.9))
        _,focus=visual_facts(q)
        self.assertIn('没有明显笔迹',focus)
    def test_confirmation_transparent_and_no_advice(self):
        q=request(story='今天没去看他，我想安静一会。')
        out=confirmation(q,{'seen':'有绿色笔迹'},lambda _:False)
        self.assertTrue(out['confirmation']);self.assertIn('我想安静一会',out['letter']);self.assertEqual(out['next'],'')
        q.avoid=[out['letter']]
        self.assertIsNone(confirmation(q,{'seen':'有绿色笔迹'},lambda _:False))
class CorrectionLockContracts(TestCase):
    def test_stale_label_from_looked_like_correction_is_locked(self):
        q=request(story='左边是爷爷以前用的拐杖。', correction=True, corrections=['我刚才把左边看成树了，实际是爷爷的拐杖。'])
        self.assertIn('树', stale_correction_terms(q))
        self.assertTrue(correction_lock_issue(q, '左边的树又回到了画里。'))
        self.assertFalse(correction_lock_issue(q, '按你的说法，左边是爷爷以前用的拐杖。'))

    def test_emotion_word_is_not_locked_as_an_old_object(self):
        q=request(story='我不是难过，我是生气。', correction=True)
        self.assertFalse(correction_lock_issue(q, '你说的是生气，不是难过。'))


class ReplyCoverageContracts(TestCase):
    def test_full_reply_must_cover_two_independent_signals(self):
        q=request(replyDepth='full', story='朋友拿到录取通知，我替她开心，也有点失落。')
        self.assertTrue(reply_coverage_issues(q, {'letter':'朋友拿到录取通知。','next':''}))
        self.assertFalse(reply_coverage_issues(q, {'letter':'朋友拿到录取通知，你替她开心，也有点失落。','next':''}))

    def test_short_single_feeling_is_not_forced_to_expand(self):
        q=request(replyDepth='full', story='我今天有点累。')
        self.assertFalse(reply_coverage_issues(q, {'letter':'你今天有点累，我听见了。','next':''}))

    def test_preference_clause_does_not_count_as_story_fact(self):
        q=request(replyDepth='full', story='今天把他的杯子收起来了，也不想听建议。')
        self.assertFalse(reply_coverage_issues(q, {'letter':'你今天把他的杯子收起来了。','next':''}))

    def test_faults_includes_coverage_issue_for_full_reply(self):
        q=request(replyDepth='full', story='今天加班，晚上又和朋友吵架。')
        self.assertTrue(any('两处独立' in issue for issue in faults({'letter':'你今天加班了。','next':''}, q, lambda _:False)))


class ReplyAngleContracts(TestCase):
    def test_angle_starts_with_the_most_specific_current_signal(self):
        q=request(story='今天交完报告，松了一口气，也担心明天的反馈。')
        angle=choose_reply_angle(q)
        self.assertIn(angle, {'event','feeling','future'})
        self.assertIn(angle, REPLY_ANGLE_LABELS)

    def test_angle_rotates_after_a_previous_angle(self):
        q=request(story='朋友拿到录取通知，我替她开心，也有点失落。', earlier=[N(angle='feeling', reply='', corrected=False, question='', answer='')])
        angle=choose_reply_angle(q)
        self.assertNotEqual(angle, 'feeling')
        self.assertIn(angle, {'relation','event','choice','future'})

    def test_correction_gets_a_distinct_explainable_angle(self):
        q=request(story='我不是难过，我是生气。', correction=True)
        self.assertEqual(choose_reply_angle(q), 'correction')

    def test_marked_visual_focus_can_take_the_art_lane(self):
        q=request(story='我想让你看看右边这一笔。', focus=(.8,.5))
        self.assertEqual(choose_reply_angle(q, {'seen':'橙色笔迹在右侧'}), 'art')

    def test_grounded_fallback_keeps_an_explicit_feeling_without_guessing(self):
        q=request(story='今天交完报告，我松了一口气，也担心明天的反馈。')
        out=grounded_fallback(q, {'seen':'橙色笔迹'}, lambda _:False)
        self.assertTrue(out['fallbackReply'])

    def test_fallback_keeps_event_consequence_and_explicit_feeling(self):
        q=request(story='门卡今天还回去了，终于没人再等我加班了，我挺轻松的。')
        out=grounded_fallback(q, {'replyAngle':'feeling','seen':'右侧有一个橙色小点。'}, lambda _: False)
        self.assertIsNotNone(out)
        self.assertIn('门卡今天还回去了', out['letter'])
        self.assertIn('没人再等我加班了', out['letter'])
        self.assertIn('轻松', out['letter'])

    def test_invented_staying_phrase_is_rejected(self):
        self.assertTrue(invented_detail('忙完了，终于有自己的时间，很轻松，也有一点舍不得这一天结束。', '忙完终于有空，轻松得想赖着不走，但又真舍不得这会儿结束。'))
        self.assertTrue(invented_detail('忙完了，终于有自己的时间，很轻松，也有一点舍不得这一天结束。', '忙完终于有空，轻松得想躺平，但又舍不得这会儿结束。'))
        self.assertFalse(invented_detail('我想留下来多坐一会。', '你说想留下来多坐一会。'))
        self.assertIn('自在', out['letter'])
        self.assertNotIn('你一定', out['letter'])

    def test_angle_audit_rejects_event_label_with_generic_comfort(self):
        q=request(story='今天把他的杯子收起来了。')
        issues=reply_angle_issues(q, {'seen':'橙色笔迹'}, {'letter':'这会儿我先陪你把这份心情放在这里。','next':''}, 'event')
        self.assertTrue(issues)

    def test_angle_audit_keeps_both_explicit_feelings(self):
        q=request(story='今天交完报告，我松了一口气，也担心明天的反馈。')
        issues=reply_angle_issues(q, {'seen':'橙色笔迹'}, {'letter':'你今天交完报告，松了一口气，也担心明天的反馈。','next':''}, 'feeling')
        self.assertFalse(issues)
        issues=reply_angle_issues(q, {'seen':'橙色笔迹'}, {'letter':'你今天交完报告，松了一口气。','next':''}, 'feeling')
        self.assertTrue(issues)

    def test_angle_audit_keeps_relation_owner(self):
        q=request(story='朋友拿到录取通知，我替她开心，也有点失落。')
        issues=reply_angle_issues(q, {'seen':'橙色笔迹'}, {'letter':'你和朋友的这件事里，她拿到录取通知，你替她开心，也有点失落。','next':''}, 'relation')
        self.assertFalse(issues)

    def test_angle_audit_requires_correction_acknowledgement(self):
        q=request(story='左边不是树，是爷爷以前用的拐杖。', correction=True)
        issues=reply_angle_issues(q, {'seen':'紫色笔迹在左侧'}, {'letter':'左边的东西让人想起很多过去。','next':''}, 'correction')
        self.assertTrue(issues)
        issues=reply_angle_issues(q, {'seen':'紫色笔迹在左侧'}, {'letter':'按你更正的说法，左边是爷爷以前用的拐杖。','next':''}, 'correction')
        self.assertFalse(issues)

    def test_angle_audit_requires_confirmed_art_detail(self):
        q=request(story='我想让你看看右边这一笔。', focus=(.8,.5))
        issues=reply_angle_issues(q, {'seen':'橙色笔迹在右侧'}, {'letter':'你现在一定很需要被理解。','next':''}, 'art')
        self.assertTrue(issues)
        issues=reply_angle_issues(q, {'seen':'橙色笔迹在右侧'}, {'letter':'你点名让我看的右边，有一笔橙色笔迹。','next':''}, 'art')
        self.assertFalse(issues)


    def test_grounded_fallback_uses_the_selected_event_angle(self):
        q=request(story='今天把他的杯子收起来了，也不想听建议。')
        out=grounded_fallback(q, {'replyAngle':'event','seen':'橙色笔迹'}, lambda _:False)
        self.assertTrue(out['fallbackReply'])

        self.assertIn('杯子', out['letter'])
        self.assertNotIn('你一定', out['letter'])

    def test_grounded_fallback_acknowledges_correction(self):
        q=request(story='左边不是树，是爷爷以前用的拐杖。', correction=True)
        out=grounded_fallback(q, {'replyAngle':'correction','seen':'紫色笔迹在左侧'}, lambda _:False)
        self.assertTrue(out['fallbackReply'])

        self.assertIn('拐杖', out['letter'])
        self.assertIn('更正', out['letter'])

    def test_invented_staying_phrase_is_rejected(self):
        self.assertTrue(invented_detail('忙完了，终于有自己的时间，很轻松，也有一点舍不得这一天结束。', '忙完终于有空，轻松得想赖着不走，但又真舍不得这会儿结束。'))
        self.assertTrue(invented_detail('忙完了，终于有自己的时间，很轻松，也有一点舍不得这一天结束。', '忙完终于有空，轻松得想躺平，但又舍不得这会儿结束。'))
        self.assertFalse(invented_detail('我想留下来多坐一会。', '你说想留下来多坐一会。'))




class V307V320Contracts(TestCase):
    def test_v307_correction_history_is_newest_first(self):
        q=request(story='这不是树，是拐杖。', corrections=['之前不是花，是窗台。'], correction=True)
        self.assertEqual(correction_history(q)[0], q.story)

    def test_v308_rejected_label_never_revives(self):
        q=request(story='这不是树，是拐杖。', correction=True)
        self.assertIn('旧称呼', repeated_correction_issue(q, '那棵树还在你的画里。'))

    def test_v309_negation_is_not_confirmation(self):
        self.assertIn('否定', negation_preservation_issue('这不是树，是拐杖。', '你画的树很高。'))

    def test_v310_action_keeps_original_owner(self):
        self.assertIn('归属', subject_action_issue('奶奶以前用过这根拐杖。', '你用它走过很多路。'))

    def test_v311_future_is_not_past(self):
        self.assertIn('愿望', time_order_issue('我以后想把它留在角落。', '你已经把它留在那里了。'))

    def test_v312_visual_without_story_cannot_diagnose(self):
        self.assertIn('心理', visual_author_split_issue(request(story=''), '这说明你潜意识里很孤独。'))

    def test_v313_empty_evidence_abstains(self):
        self.assertIn('证据不足', abstention_issue({}, '这一定是一个人。'))

    def test_v315_coexisting_feelings_are_both_kept(self):
        self.assertIn('并存', emotion_pair_issue('我舍不得，但也很期待。', '你很期待。'))

    def test_v319_long_reply_is_trimmed(self):
        self.assertIn('过长', reply_length_issue('你说得很具体。' * 30))

    def test_v320_template_surface_is_checked(self):
        self.assertIn('骨架', template_surface_issue('你说到这里，我先记住。', ['你说到这里，我听见了。']))

    def test_v322_semantic_overlap(self):
        self.assertIn('相似', semantic_overlap_issue('你今天很累。', ['你今天很累。']))

    def test_v323_overcomfort_is_removed(self):
        self.assertIn('夸奖', overcomfort_issue('你已经做得很好了。'))

    def test_v324_psychology_is_optional(self):
        self.assertIn('诊断', psychology_overreach_issue('这说明你的人格就是回避型。'))

    def test_v325_concrete_ack_is_required(self):
        self.assertIn('具体', concrete_ack_issue('我今天画了一只小船。', '听起来你需要被理解。'))


class V390DepthAndValueContracts(TestCase):
    def test_full_fallback_keeps_two_explicit_facts_when_no_feeling_word_exists(self):
        q=request(story='今天把画挂到新房间，晚上第一次一个人吃饭。', replyDepth='full')
        value=grounded_fallback(q, {'replyAngle':'event'}, lambda _:False)
        self.assertIsNotNone(value)
        self.assertIn('今天把画挂到新房间', value['letter'])
        self.assertIn('晚上第一次一个人吃饭', value['letter'])

    def test_full_fallback_does_not_invent_relation_between_two_facts(self):
        q=request(story='今天把画挂到新房间，晚上第一次一个人吃饭。', replyDepth='full')
        value=grounded_fallback(q, {'replyAngle':'event'}, lambda _:False)
        self.assertIsNotNone(value)
        self.assertNotIn('因为', value['letter'])
        self.assertNotIn('所以', value['letter'])

    def test_feedback_depth_promotes_short_multi_clause_feelings(self):
        self.assertEqual(feedback_depth_hint(request(story='我很开心，也有点担心。')), 'full')


class QualitySignalContracts(TestCase):
    def test_v311_quality_signals_are_bounded(self):
        q=request(story='今天画了小船，也有点期待。', replyDepth='full')
        result=reply_quality_signals(q, {'letter':'今天画的小船接住了你的期待。','replyAngle':'feeling'}, {'seen':'黑线'})
        self.assertGreaterEqual(result['factCoverage'], 0)
        self.assertLessEqual(result['factCoverage'], 1)
        self.assertEqual(result['angle'], 'feeling')
        self.assertIn('visualDetailCount', result)


class FeedbackDepthContracts(TestCase):
    def test_v315_depth_uses_author_content(self):
        self.assertEqual(feedback_depth_hint(request(story='今天画了小船，也想说说期待。')), 'full')
        self.assertEqual(feedback_depth_hint(request(story='有点累。')), 'focused')


class VisualDepthContracts(TestCase):

    def test_v339_faults_runs_visual_depth_contract(self):
        q=request(story='')
        out={'letter':'中央有黑色曲线。','next':'','seen':'黑色曲线在中央。右侧有橙色小点。','composition':'周围留白明显。','pixelFacts':'中央黑线','shift':''}
        self.assertTrue(any('两处' in issue for issue in faults(out,q,lambda _:False)))

    def test_v337_requires_two_observations_when_available(self):
        view={'seen':'黑色曲线在中央。右侧有橙色小点。','composition':'周围留白明显。','pixelFacts':'中央黑线'}
        issues=visual_depth_issues({'letter':'中央有黑色曲线。','clarify':False},view)
        self.assertTrue(any('两处' in issue for issue in issues))
        self.assertEqual(visual_depth_issues({'letter':'中央有黑色曲线，右侧还有橙色小点。'},view),[])

    def test_v342_visual_inventory_dedupes_pixel_and_model_overlap(self):
        view={'seen':'黑色曲线在中央。右侧有橙色小点。','pixelFacts':'中央有黑线，右侧有橙色小点。','composition':'周围留白明显。'}
        details=visual_detail_inventory(view)
        self.assertEqual(len(details),3)
        self.assertTrue(any('seen' in item['source'] and 'pixelFacts' in item['source'] for item in details))

    def test_v343_quality_signals_map_details_into_reply(self):
        q=request(story='')
        view={'seen':'黑色曲线在中央。右侧有橙色小点。','pixelFacts':'中央有黑线，右侧有橙色小点。','composition':'周围留白明显。'}
        result=reply_quality_signals(q, {'letter':'中央有黑色弧线，右侧还有橙色小点。'}, view)
        self.assertEqual(result['visualDetailsTotal'],3)
        self.assertEqual(result['visualDetailCount'],2)
        self.assertEqual([item['mentioned'] for item in result['visualDetails'][:2]],[True,True])

    def test_v344_quality_signals_expose_explicit_emotion_echo(self):
        q=request(story='我有点舍不得，也很期待。')
        result=reply_quality_signals(q, {'letter':'你舍不得这段时间，也已经在期待下一步。'}, {})
        self.assertEqual(result['emotionCoverage'],1)
        self.assertEqual([item['mentioned'] for item in result['emotionEcho']],[True,True])

    def test_v343_faults_uses_view_evidence_when_out_has_no_visual_fields(self):
        q=request(story='')
        view={'seen':'黑色曲线在中央。右侧有橙色小点。','pixelFacts':'中央有黑线，右侧有橙色小点。','composition':'周围留白明显。'}
        issues=faults({'letter':'中央有黑色曲线。','next':''}, q, lambda _:False, view)
        self.assertTrue(any('两处' in issue for issue in issues))

    def test_v346_rotation_finds_detail_absent_from_prior_observation(self):
        view={'seen':'黑色曲线在中央。右侧有橙色小点。','pixelFacts':'中央有黑线，右侧有橙色小点。'}
        fresh=visual_rotation_details(view,'黑色曲线在中央。')
        self.assertEqual(len(fresh),1)
        self.assertIn('橙色',fresh[0]['text'])

    def test_v347_rotation_quality_signal_counts_new_details(self):
        q=request(story='',priorObservation='黑色曲线在中央。')
        view={'seen':'黑色曲线在中央。右侧有橙色小点。','pixelFacts':'中央有黑线，右侧有橙色小点。'}
        result=reply_quality_signals(q, {'letter':'右侧有橙色小点。'}, view)
        self.assertTrue(result['visualRotationRequested'])
        self.assertEqual(result['visualRotationCount'],1)
        self.assertTrue(any(item['new'] and item['mentioned'] for item in result['visualDetails']))

    def test_v348_rotation_rejects_reply_that_reuses_old_detail(self):
        q=request(story='',priorObservation='黑色曲线在中央。')
        view={'seen':'黑色曲线在中央。右侧有橙色小点。','pixelFacts':'中央有黑线，右侧有橙色小点。'}
        issues=reply_angle_issues(q,view,{'letter':'中央有黑色曲线。'},'art')
        self.assertTrue(any('新核实' in issue for issue in issues))

    def test_v349_correction_summary_is_short_and_newest(self):
        q=request(story='这是橙色小点，不是太阳。',correction=True)
        summary=correction_summary(q)
        self.assertTrue(summary.startswith('这是橙色小点'))
        self.assertLessEqual(len(summary),37)

    def test_v350_quality_signal_separates_visual_and_author_layers(self):
        q=request(story='我有点轻松。')
        result=reply_quality_signals(q, {'letter':'你说的轻松我听到了。'}, {'seen':'黑色曲线在中央。'})
        self.assertEqual(result['evidenceMode'],'visual+author')

    def test_v351_angle_rotation_is_reported_in_quality_signal(self):
        q=request(story='我有点轻松。',earlier=[N(angle='feeling',reply='之前')])
        result=reply_quality_signals(q, {'letter':'你说的轻松我听到了。','replyAngle':'event'}, {'seen':'黑色曲线在中央。'})
        self.assertTrue(result['angleChanged'])

    def test_v374_quality_signal_reads_reply_angle_from_view(self):
        q=request(story='我有点轻松。',earlier=[N(angle='feeling',reply='之前')])
        result=reply_quality_signals(q, {'letter':'你说的轻松我听到了。'}, {'seen':'黑色曲线在中央。','replyAngle':'event'})
        self.assertEqual(result['angle'],'event')
        self.assertTrue(result['angleChanged'])

    def test_v352_repeated_angle_is_not_forced_when_event_is_the_only_evidence(self):
        q=request(story='今天画完了。',earlier=[N(angle='event',reply='一'),N(angle='event',reply='二'),N(angle='event',reply='三')])
        self.assertEqual(angle_rotation_issue(q,'event'),'')
        self.assertEqual(choose_reply_angle(q,{}),'event')

    def test_v353_repeated_angle_is_rejected_when_a_grounded_alternative_exists(self):
        q=request(story='今天画完了，也有点期待。',earlier=[N(angle='event',reply='一'),N(angle='event',reply='二'),N(angle='event',reply='三')])
        self.assertIn('连续多轮', angle_rotation_issue(q,'event',{}))
        self.assertEqual(choose_reply_angle(q,{}),'feeling')

    def test_v354_visual_detail_match_keeps_attributes_in_one_clause(self):
        view={'seen':'黑色曲线在中央。右侧有橙色小点。'}
        details=visual_detail_inventory(view)
        self.assertEqual(len(details),2)
        self.assertTrue(_visual_detail_mentioned('中央有黑色弧线，右侧还有橙色小点。',details[0]['text']))
        self.assertTrue(_visual_detail_mentioned('中央有黑色弧线，右侧还有橙色小点。',details[1]['text']))
        self.assertFalse(_visual_detail_mentioned('中央有橙色内容，右侧出现黑色形状。',details[0]['text']))

    def test_v355_author_priority_selects_art_lane_before_generic_event(self):
        q=request(story='橙色小点才是这张画的主角，今天终于画完了。')
        self.assertEqual(choose_reply_angle(q, {'seen':'黑色曲线在中央，右侧有橙色小点。'}), 'art')

    def test_v355_non_art_lane_still_has_to_acknowledge_author_priority(self):
        q=request(story='橙色小点才是这张画的主角，今天终于画完了。')
        issues=reply_angle_issues(q, {'seen':'黑色曲线在中央，右侧有橙色小点。'}, {'letter':'今天终于画完了。'}, 'event')
        self.assertTrue(any('主角' in issue for issue in issues))

    def test_v356_repeated_ack_shell_is_rejected_after_two_uses(self):
        q=request(earlier=[N(reply='你说的轻松我听到了。'), N(reply='你提到的期待我听到了。')])
        issue=repeated_reply_shell_issue(q, '你说的舍不得我听到了。')
        self.assertIn('固定回应短语', issue)

    def test_v356_correction_ack_shell_remains_available_when_needed(self):
        q=request(correction=True, corrections=['这是拐杖，不是树。'], earlier=[N(reply='按你的话记着。'), N(reply='按你的说法来。')])
        self.assertEqual(repeated_reply_shell_issue(q, '按你的更正，现在是拐杖。'), '')


class V359FallbackContracts(TestCase):
    def test_rich_fallback_keeps_event_and_coexisting_feelings(self):
        q=request(story='忙完了，终于有自己的时间，很轻松，也有一点舍不得这一天结束。')
        out=grounded_fallback(q, {'replyAngle':'feeling','seen':'中央有橙色和墨绿色笔迹。'}, lambda _: False)
        self.assertIsNotNone(out)
        self.assertIn('忙完了', out['letter'])
        self.assertIn('轻松', out['letter'])
        self.assertIn('舍不得', out['letter'])
        self.assertTrue(out['fallbackReply'])

    def test_invented_staying_phrase_is_rejected(self):
        self.assertTrue(invented_detail('忙完了，终于有自己的时间，很轻松，也有一点舍不得这一天结束。', '忙完终于有空，轻松得想赖着不走，但又真舍不得这会儿结束。'))
        self.assertTrue(invented_detail('忙完了，终于有自己的时间，很轻松，也有一点舍不得这一天结束。', '忙完终于有空，轻松得想躺平，但又舍不得这会儿结束。'))
        self.assertFalse(invented_detail('我想留下来多坐一会。', '你说想留下来多坐一会。'))


class V376NoNewVisualEvidenceContracts(TestCase):
    def test_visual_observation_declares_no_new_evidence(self):
        q=request(story='', priorObservation='中央有黑色笔迹。')
        out=visual_observation_reply(q, {'seen':'中央有黑色笔迹。','pixelFacts':'中央有黑色笔迹','composition':'','shift':''})
        self.assertTrue(out['noNewVisualEvidence'])
        self.assertIn('没有比上一轮更可靠的新细节', out['letter'])

class V375FallbackRotationContracts(TestCase):
    def test_fallback_rotates_safe_phrasings_after_previous_reply(self):
        story='门卡今天还回去了，终于没人再等我加班了，我挺轻松的。'
        first=request(story=story, earlier=[])
        second=request(story=story, earlier=[N(reply='你说「门卡今天还回去了」，也明确说到「轻松」。这两层信息我一起按你的话记住，不替你补原因。', answer='', question='', corrected=False)])
        first_out=grounded_fallback(first, {'replyAngle':'event'}, lambda _: False)
        second_out=grounded_fallback(second, {'replyAngle':'event'}, lambda _: False)
        self.assertIsNotNone(first_out)
        self.assertIsNotNone(second_out)
        self.assertNotEqual(first_out['letter'], second_out['letter'])
        self.assertIn('轻松', second_out['letter'])


class V377LongCorrectionLedgerContracts(TestCase):
    def test_eight_corrections_keep_old_labels_locked_and_latest_name_available(self):
        notes=[
            '这个不是杯子，是外婆拿过的手铃。',
            '左边不是树，是爷爷以前用的拐杖。',
            '小点不是太阳，是我留的标记。',
            '中间不是门，是窗框。',
            '右边不是路，是桌上的裂纹。',
        ]
        q=request(story='我还是想把手铃留在画里。', corrections=notes, correction=False)
        self.assertIn('裂纹', object_name(q))
        self.assertIn('杯子', stale_correction_terms(q))
        self.assertIn('树', stale_correction_terms(q))
        self.assertIn('杯子', ' '.join(corrections(q)))
        self.assertEqual(len(corrections(q)), 5)

    def test_correction_history_survives_five_turn_payload(self):
        correction='这个不是杯子，是外婆拿过的手铃。'
        earlier=[]
        for index in range(5):
            current=request(
                story=('我继续说说它。' if index else '这不是杯子，是外婆拿过的手铃。'),
                corrections=[correction],
                correction=index == 0,
                earlier=earlier,
            )
            self.assertIn(correction, correction_history(current))
            earlier.append(N(answer=current.story, question='已更正' if index == 0 else '', corrected=index == 0, reply=''))
        self.assertIn('手铃', object_name(current))
        self.assertIn('杯子', stale_correction_terms(current))


class V378VisualObservationDepthContracts(TestCase):
    def test_visual_first_read_surfaces_two_independent_details(self):
        q=request(story='', mode='listen')
        view={
            'seen':'中央有黑色弧线，右侧有橙色小点。',
            'pixelFacts':'中央有黑色笔迹，右侧有橙色标记。',
            'composition':'主要笔迹周围有明显留白。',
            'shift':'',
            'palette':['黑色','橙色'],
        }
        out=visual_observation_reply(q,view)
        self.assertIsNotNone(out)
        self.assertIn('中央',out['letter'])
        self.assertIn('右侧',out['letter'])
        self.assertGreaterEqual(out.get('visualDetailCount',0),2)
        self.assertFalse(visual_reply_issues(out,view))

    def test_visual_first_read_uses_two_verified_details_even_when_each_source_is_short(self):
        q=request(story='', mode='listen')
        view={
            'seen':'中央有蓝色弧线，右上方有黄色小点。',
            'pixelFacts':'中央有蓝色笔迹，右上方有黄色标记。',
            'composition':'',
            'shift':'',
            'observationBasis':'pixels',
        }
        out=visual_observation_reply(q,view)
        self.assertIsNotNone(out)
        self.assertIn('中央',out['letter'])
        self.assertIn('右上方',out['letter'])
        self.assertGreaterEqual(out.get('visualDetailCount',0),2)

    def test_visual_only_uncertainty_is_admitted_without_raw_placeholder(self):
        q=request(story='', mode='listen')
        out=visual_observation_reply(q, {'pixelFacts':'暂时无法确认画面的细节。','observationBasis':'pixels'})
        self.assertTrue(out['noNewVisualEvidence'])
        self.assertEqual(out['visualConfidence'],'low')
        self.assertIn('看不清',out['letter'])
        self.assertNotIn('暂时无法确认画面的细节',out['letter'])

    def test_visual_only_repeated_details_return_honest_no_new_reply(self):
        q=request(story='', mode='listen', earlier=[N(reply='中央有蓝色线条。', answer='')])
        out=visual_observation_reply(q, {'pixelFacts':'中央有蓝色线条。','observationBasis':'pixels'})
        self.assertTrue(out['noNewVisualEvidence'])
        self.assertEqual(out['visualConfidence'],'stable')
        self.assertTrue('没有比刚才更可靠的新细节' in out['letter'] or '重复内容' in out['letter'])

    def test_visual_rotation_still_prefers_new_details(self):
        q=request(story='', mode='listen', priorObservation='中央有黑色弧线。')
        view={
            'seen':'中央有黑色弧线，右侧有橙色小点。',
            'pixelFacts':'中央有黑色笔迹，右侧有橙色标记。',
            'composition':'主要笔迹周围有明显留白。',
            'shift':'',
            'palette':['黑色','橙色'],
        }
        out=visual_observation_reply(q,view)
        self.assertIsNotNone(out)
        self.assertIn('右侧',out['letter'])
        self.assertNotIn('没有比上一轮更可靠的新细节',out['letter'])


    def test_followup_rejects_unstated_scene_conditions(self):
        q=request(story='手铃一直在抽屉里，今天我把它画出来了。',mode='ask')
        self.assertTrue(follow_issues(q,'你画它时，抽屉里的光线是什么样的？',{'shift':''},lambda _:False))


class V379EmotionRecoveryContracts(TestCase):
    def test_incomplete_explicit_feelings_require_recovery(self):
        q=request(story='我觉得挺痛快，又怕妈妈嫌太空。', mode='ask')
        out={'letter':'你说这次画得挺痛快。','next':'你愿意继续说说吗？'}
        self.assertTrue(needs_grounded_recovery(q,out,{'seen':'中央有笔迹。'}))

    def test_complete_explicit_feelings_do_not_require_recovery(self):
        q=request(story='我觉得挺痛快，又怕妈妈嫌太空。', mode='ask')
        out={'letter':'你说这次画得挺痛快，也提到怕妈妈嫌太空。','next':'哪一部分最想留下？'}
        self.assertFalse(needs_grounded_recovery(q,out,{'seen':'中央有笔迹。'}))

    def test_brief_multi_clause_reply_recovers_a_dropped_relationship_fact(self):
        q=request(story='同事挺生气的，我反倒有一点庆幸今天说清楚了。', mode='ask')
        out={'letter':'今天这事没拖成模糊状态，确实有点小庆幸。','next':'这份庆幸，最想从哪一个具体瞬间说起？'}
        self.assertTrue(needs_grounded_recovery(q,out,{'seen':'中央有笔迹。'}))

    def test_full_story_with_only_last_clause_requires_recovery(self):
        q=request(story='手铃一直安静地放在抽屉里，今天我终于把它认真画出来了。', mode='ask', replyDepth='full')
        out={'letter':'你今天把它画出来了。','next':'你最想记住什么？'}
        self.assertTrue(needs_grounded_recovery(q,out,{'seen':'中央有笔迹。'}))

    def test_full_story_covering_both_clauses_can_pass(self):
        q=request(story='手铃一直安静地放在抽屉里，今天我终于把它认真画出来了。', mode='ask', replyDepth='full')
        out={'letter':'手铃一直安静地放在抽屉里。你今天终于把它认真画出来了。','next':'你最想记住什么？'}
        self.assertFalse(needs_grounded_recovery(q,out,{'seen':'中央有笔迹。'}))


class V381EmotionLayerContracts(TestCase):
    def test_explicit_emotion_terms_keep_three_layers_in_author_order(self):
        story='我很开心，又有点担心，还舍不得把它收起来。'
        self.assertEqual(explicit_emotion_terms(story), ['开心', '担心', '舍不得'])
        self.assertEqual(explicit_emotion_terms('妈妈很担心，我自己很轻松。'), ['轻松'])

    def test_fallback_echoes_three_author_feelings_without_flattening(self):
        q=request(story='我很开心，又有点担心，还舍不得把它收起来。', mode='ask')
        out=grounded_fallback(q, {'replyAngle':'event'}, lambda _: False)
        self.assertIsNotNone(out)
        for term in ('开心','担心','舍不得'):
            self.assertIn(term, out['letter'])


class V382EmotionOrderContracts(TestCase):
    def test_quality_signal_emotions_follow_author_word_order(self):
        q=request(story='我很开心，又有点担心，还舍不得把它收起来。', mode='ask')
        result=reply_quality_signals(q, {'letter':'你说到开心，也提到担心和舍不得。'}, {})
        self.assertEqual([item['text'] for item in result['emotionEcho']], ['开心','担心','舍不得'])
        self.assertEqual(result['emotionCoverage'], 1)


    def test_quality_signal_requires_author_word_not_internal_synonym(self):
        q=request(story='我今天终于轻松了。')
        result=reply_quality_signals(q, {'letter':'你现在感到自在。'}, {})
        self.assertEqual(result['emotionEcho'][0]['text'], '轻松')
        self.assertFalse(result['emotionEcho'][0]['mentioned'])
        self.assertEqual(result['emotionCoverage'], 0)


    def test_fallback_shift_keeps_all_author_feelings(self):
        q=request(story='我很开心，也有点担心，还很舍不得用它。', mode='ask')
        out=grounded_fallback(q, {'replyAngle':'event','shift':'右侧新增了绿色笔迹。'}, lambda _: False)
        self.assertIsNotNone(out)
        for term in ('开心','担心','舍不得'):
            self.assertIn(term, out['letter'])


class V385UnsupportedReasonContracts(TestCase):
    def test_rejects_unspoken_reason_for_reluctance(self):
        self.assertTrue(unsupported_reason_issue('我一直很舍不得用它。','你一直舍不得用它，怕它旧了。'))
        self.assertTrue(unsupported_reason_issue('我一直很舍不得用它。','你舍不得用它，总怕动了它就变了。'))
        self.assertFalse(unsupported_reason_issue('我一直很舍不得用它，因为怕它旧了。','你一直舍不得用它，因为怕它旧了。'))

    def test_rejects_plausible_but_unspoken_life_consequences(self):
        story='我终于搬出来独居，晚上不用再担心打扰室友了。'
        for phrase in ('按自己的节奏睡','总惦记室友会不会被吵醒','不用再顾虑室友','终于能安心睡了'):
            self.assertTrue(unsupported_reason_issue(story, phrase), phrase)
        self.assertFalse(unsupported_reason_issue(story, '晚上不用再担心打扰室友了。'))

    def test_rejects_soft_value_judgment_added_to_an_event(self):
        story='它一直在抽屉里，今天我把它画出来了。'
        self.assertTrue(unsupported_reason_issue(story, '你今天画了它，这动作本身挺郑重的。'))
        self.assertFalse(unsupported_reason_issue(story, '你今天把它画出来了。'))


class V389FallbackAndStartupContracts(TestCase):
    def test_event_fallback_does_not_add_a_vague_second_story(self):
        q=request(story='我终于搬出来独居，晚上不用再担心打扰室友了。')
        out=grounded_fallback(q, {'replyAngle':'event'}, lambda _:False)
        self.assertIsNotNone(out)
        self.assertNotIn('也许还牵着发生了', out['letter'])
        self.assertIn('终于搬出来独居',out['letter'])
        self.assertIn('不用再担心打扰室友',out['letter'])
        self.assertNotIn('我先把这件事情本身记住',out['letter'])

class V388MeaningOverreachContracts(TestCase):
    def test_rejects_unstated_life_meaning_shell(self):
        story='我终于搬出来独居，晚上不用再担心打扰室友了。'
        reply='你终于搬出来独居了，晚上不用再担心打扰室友了。这感觉像是把生活节奏重新调回自己手里。'
        self.assertTrue(any('生活意义' in issue for issue in reply_integrity(story,reply)))

    def test_allows_authors_own_meaning_phrase(self):
        story='我终于搬出来独居，这感觉像是把生活节奏重新调回自己手里。'
        reply='你说这感觉像是把生活节奏重新调回自己手里。'
        self.assertFalse(any('生活意义' in issue for issue in reply_integrity(story,reply)))

class V387FollowupAssumptionContracts(TestCase):
    def test_rejects_reason_and_special_moment_presupposition(self):
        q=request(story='我一直很舍不得用它。',mode='ask')
        issue=follow_issues(q,'你舍不得用它，是因为它承载了什么样的特别时刻？',{},lambda _:False)
        self.assertTrue(issue)

    def test_confirmation_with_corrections_echoes_emotion_terms_without_full_quote(self):
        q=request(
            story='我很开心，也有点担心，还很舍不得用它。',
            corrections=['蓝色的不是山，是妈妈给我织的围巾。'],
            mode='ask',
        )
        out=confirmation(q,{},lambda _:False)
        self.assertIsNotNone(out)
        self.assertTrue(all(term in out['letter'] for term in ('开心','担心','舍不得')))
        self.assertNotIn('我很开心，也有点担心，还很舍不得用它',out['letter'])
        self.assertNotIn('承载',out.get('next',''))

class V386EmotionClauseGroundingContracts(TestCase):
    def test_emotion_clause_map_keeps_source_clause_and_order(self):
        story='我很开心，也有点担心，还很舍不得用它。'
        mapping=emotion_clause_map(story)
        self.assertEqual([item['term'] for item in mapping], ['开心','担心','舍不得'])
        self.assertEqual([item['clause'] for item in mapping], ['我很开心','也有点担心','还很舍不得用它'])

    def test_rejects_moving_later_worry_onto_reluctance_clause(self):
        story='我很开心，也有点担心，还很舍不得用它。'
        reply='「我很开心」带着你说的开心，而「还很舍不得用它」又留下了担心。'
        self.assertTrue(emotion_clause_issue(story, reply))

    def test_rejects_emotion_order_inversion(self):
        story='我很开心，也有点担心，还很舍不得用它。'
        self.assertTrue(emotion_clause_issue(story, '你提到开心，也说舍不得用它，最后才说担心。'))

    def test_allows_neutral_ordered_echo_without_causal_link(self):
        story='我很开心，也有点担心，还很舍不得用它。'
        self.assertFalse(emotion_clause_issue(story, '你说到开心，也提到担心和舍不得用它。'))

class V385FollowupSpecificityContracts(TestCase):
    def test_followup_uses_latest_clause_and_rotates_question_lane(self):
        q=request(
            story='我终于交完了拖了很久的报告，松了一口气，也担心明天的反馈。',
            mode='ask',
            earlier=[N(question='你希望我再留意画里的哪一处？',answer='上一轮',reply='',corrected=False)],
        )
        latest,terms=_followup_anchor(q.story)
        self.assertIn('担心明天的反馈',latest)
        self.assertIn('担心',terms)
        question=_choose_followup(q,q.story,{'replyAngle':'feeling'},lambda _:False)
        self.assertTrue(question.endswith('？'))
        self.assertIn('担心',question)
        self.assertNotEqual(_followup_kind(question),'detail')
        self.assertNotIn('你希望我再留意画里的哪一处',question)

    def test_followup_does_not_reuse_same_shell_when_new_fact_arrives(self):
        first=request(story='这不是杯子，是外婆拿过的手铃。',mode='ask')
        first_question=_choose_followup(first,first.story,{'replyAngle':'correction'},lambda _:False)
        second=request(
            story='它一直让我想起外婆，我还有点舍不得。',
            mode='ask',
            earlier=[N(question=first_question,answer=first.story,reply=first_question,corrected=False)],
            corrections=['这不是杯子，是外婆拿过的手铃。'],
        )
        second_question=_choose_followup(second,second.story,{'replyAngle':'feeling'},lambda _:False)
        self.assertTrue(second_question)
        self.assertNotEqual(_followup_kind(first_question),_followup_kind(second_question))
        self.assertIn('舍不得',second_question)
        self.assertNotIn('杯子',second_question)
        self.assertFalse(any(similar(second_question,old) for old in (first_question,)))



    def test_followup_does_not_reduce_a_two_feeling_story_to_a_person(self):
        q=request(story='头一回画这么简单，觉得挺痛快，又怕妈妈会嫌太空。',mode='ask')
        question=_choose_followup(q,q.story,{'replyAngle':'feeling'},lambda _:False)
        self.assertIn('怕',question)
        self.assertNotIn('你提到「妈妈」',question)

    def test_specific_candidates_keep_newest_author_words(self):
        candidates=_specific_followups(request(story='妈妈送我的围巾让我安心。').story,'妈妈送我的围巾让我安心。')
        self.assertTrue(candidates)
        self.assertTrue(any('围巾' in text or '安心' in text for text,_ in candidates))
        self.assertTrue(all(text.endswith('？') for text,_ in candidates))

    def test_distinct_feelings_get_a_concrete_followup_surface(self):
        q=request(story='同事挺生气的，我反倒有一点庆幸今天说清楚了。',mode='ask')
        question=_choose_followup(q,q.story,{},lambda _:False)
        self.assertEqual(question,'今天说清楚的事里，你最庆幸说出了什么？')
        q=request(story='头一回画这么简单，觉得挺痛快。',mode='ask')
        question=_choose_followup(q,q.story,{},lambda _:False)
        self.assertEqual(question,'画得挺痛快时，你是怎么下笔的？')
        q=request(story='头一回画这么简单，觉得挺痛快，又怕妈妈会嫌太空。',mode='ask')
        question=_choose_followup(q,q.story,{},lambda _:False)
        self.assertEqual(question,'你怕妈妈会嫌太空，你自己怎么看这幅画？')

    def test_independence_followup_names_the_stated_change(self):
        q=request(story='我终于搬出来独居，晚上不用再担心打扰室友了。',mode='ask')
        question=_choose_followup(q,q.story,{},lambda _:False)
        self.assertEqual(question,'晚上不用再担心打扰室友，和以前有什么不同？')

    def test_visual_anchor_keeps_the_full_noun(self):
        latest,terms=_followup_anchor('我画的那个小点才是主角。')
        self.assertIn('小点',terms)
        question=_choose_followup(request(story='我画的那个小点才是主角。',mode='ask'),'我画的那个小点才是主角。',{'replyAngle':'art'},lambda _:False)
        self.assertIn('小点',question)

    def test_focal_question_does_not_require_art_criticism(self):
        q=request(story='右边这个很小的点才是主角，别被旁边的线带走。',mode='ask')
        self.assertTrue(follow_issues(q,'你提到右边那个小点是主角，它在画面里具体承担了什么样的角色或功能？',{},lambda _:False))
        self.assertIn('点',_choose_followup(q,q.story,{},lambda _:False))
        self.assertTrue(follow_issues(q,'你是在什么时候决定让它成为焦点的？',{},lambda _:False))
        q.story='右边这个小点才是主角，我想聊聊它的功能。'
        self.assertFalse(follow_issues(q,'这个小点有什么功能？',{},lambda _:False))

    def test_rejects_mechanical_focal_praise(self):
        q=request(story='右边这个小点才是主角。')
        self.assertTrue(focal_issue(q.story,'右边这个小点才是主角，你确定它在画面里最该被看见的位置。'))
        self.assertTrue(any('机械评价' in issue for issue in reply_angle_issues(q,{}, {'letter':'右边那个小点，你真把主角位置给它了。','next':''}, 'art')))
        self.assertTrue(any('机械评价' in issue for issue in reply_angle_issues(q,{}, {'letter':'右边这个小点才是主角，你真把注意力放这儿了。','next':''}, 'art')))
        self.assertTrue(any('机械评价' in issue for issue in reply_angle_issues(q,{}, {'letter':'右边那个小点，你真把主角位置让它占了。','next':''}, 'art')))

    def test_followup_keeps_confirmed_object_name_when_story_uses_pronoun(self):
        q=request(
            story='它一直在抽屉里，今天我把它画出来了。',
            mode='ask',
            corrections=['这个不是杯子，是外婆拿过的手铃。'],
        )
        question=_choose_followup(q,q.story,{'replyAngle':'feeling'},lambda _:False)
        self.assertIn('手铃',question)
        self.assertNotIn('杯子',question)

    def test_followup_does_not_invent_a_time_span_for_independence(self):
        q=request(story='我终于搬出来独居，晚上不用再担心打扰室友了。',mode='ask')
        question=_choose_followup(q,q.story,{},lambda _:False)
        self.assertNotIn('这段时间',question)
        self.assertTrue(any(term in question for term in ('打扰室友','接着聊')))
        self.assertTrue(follow_issues(q,'你说「晚上不用再担心打扰室友了」，现在最想怎么过这段时间？',{},lambda _:False))

    def test_followup_uses_a_fresh_surface_for_story_and_correction_anchors(self):
        q=request(story='我终于搬出来独居，晚上不用再担心打扰室友了。',mode='ask')
        question=_choose_followup(q,q.story,{},lambda _:False)
        self.assertIn('打扰室友',question)
        self.assertNotIn('说到「晚上不用再担心打扰室友了」',question)
        q=request(story='它一直在抽屉里，今天我把它画出来了。',mode='ask',corrections=['这个不是杯子，是外婆拿过的手铃。'])
        question=_choose_followup(q,q.story,{},lambda _:False)
        self.assertEqual(question,'你画手铃时，先画的是哪儿？')


class V419FallbackShellContracts(TestCase):
    def test_fallback_avoids_a_shell_used_twice_before(self):
        q=request(
            story='今天终于忙完了，我很轻松。',
            earlier=[
                N(reply='你说的轻松我听到了。', answer='上一轮', question='', corrected=False),
                N(reply='你提到的期待我听到了。', answer='再上一轮', question='', corrected=False),
            ],
        )
        value=grounded_fallback(q, {'replyAngle':'feeling'}, lambda _:False)
        self.assertIsNotNone(value)
        self.assertNotIn('我听到了', value['letter'])


class V420NaturalFallbackContracts(TestCase):
    def test_fallback_uses_a_natural_feeling_sentence_after_shell_repetition(self):
        q=request(
            story='今天终于忙完了，我很轻松。',
            earlier=[
                N(reply='你说的轻松我听到了。', answer='上一轮', question='', corrected=False),
                N(reply='你提到的期待我听到了。', answer='再上一轮', question='', corrected=False),
            ],
        )
        value=grounded_fallback(q, {'replyAngle':'feeling'}, lambda _:False)
        self.assertIsNotNone(value)
        self.assertIn('轻松', value['letter'])
        self.assertNotIn('我听到了', value['letter'])
        self.assertNotIn('我先把这份感受按你的原话记着', value['letter'])

    def test_continuity_drop_is_reflected_in_emotion_coverage(self):
        q=request(
            story='但我也有点舍不得离开同事。',
            earlier=[N(answer='我很开心，终于收到录用通知。', reply='', question='', corrected=False)],
        )
        signals=reply_quality_signals(q, {'letter':'你有点舍不得离开同事。'}, {})
        self.assertEqual(signals['emotionContinuity'], [{'text':'开心','mentioned':False}])
        self.assertEqual(signals['emotionCoverage'], 0.5)


class V418VisualEvidenceMatchContracts(TestCase):
    def test_color_only_author_reference_counts_without_inheriting_position(self):
        detail={'text':'右侧有紫色笔迹','source':'pixelFacts','attributes':{'color':'紫色','position':'右侧'}}
        self.assertTrue(_visual_detail_mentioned('你在画里添了紫色。', detail['text']))
        self.assertFalse(_visual_detail_mentioned('你在画里添了橙色。', detail['text']))
        self.assertFalse(_visual_detail_mentioned('你在画里添了紫色，放在左侧。', detail['text']))


class V417EmotionContinuityContracts(TestCase):
    def test_continuity_terms_only_carry_when_latest_turn_is_a_continuation(self):
        q=request(story='但我也有点舍不得离开同事。', earlier=[N(answer='我很开心，终于收到录用通知。', reply='', question='', corrected=False)])
        self.assertEqual(continuity_emotion_terms(q), ['开心'])
        q=request(story='我今天想说说房租。', earlier=[N(answer='我很开心，终于收到录用通知。', reply='', question='', corrected=False)])
        self.assertEqual(continuity_emotion_terms(q), [])

    def test_quality_signals_report_carried_emotion_separately(self):
        q=request(story='但我也有点舍不得离开同事。', earlier=[N(answer='我很开心，终于收到录用通知。', reply='', question='', corrected=False)])
        signals=reply_quality_signals(q, {'letter':'你很开心，也有点舍不得离开同事。'}, {})
        self.assertEqual(signals['emotionContinuity'], [{'text':'开心','mentioned':True}])
        self.assertEqual(signals['emotionCoverage'], 1.0)
        self.assertTrue(needs_grounded_recovery(q, {'letter':'你有点舍不得离开同事。'}, {}))

    def test_fallback_keeps_previous_and_current_feelings_in_a_continuation(self):
        q=request(story='但我也有点舍不得离开同事。', earlier=[N(answer='我很开心，终于收到录用通知。', reply='', question='', corrected=False)])
        value=grounded_fallback(q, {'replyAngle':'feeling'}, lambda _:False)
        self.assertIsNotNone(value)
        self.assertIn('开心', value['letter'])
        self.assertIn('舍不得', value['letter'])


class V422NaturalEmotionAndVisualContracts(TestCase):
    def test_two_feelings_use_plain_sentence_before_quote_shell(self):
        q=request(story='今天终于忙完了，橙色是我给自己留的一点轻松，但我也有一点舍不得这一天结束。')
        value=grounded_fallback(q, {'replyAngle':'feeling'}, lambda _:False)
        self.assertIsNotNone(value)
        self.assertIn('轻松', value['letter'])
        self.assertIn('舍不得', value['letter'])
        self.assertNotIn('你把「', value['letter'])
        self.assertNotIn('我不急着替你分出先后', value['letter'])

    def test_continuation_keeps_both_feelings_without_system_receipt(self):
        q=request(story='但我也有点舍不得离开同事。', earlier=[N(answer='我很开心，终于收到录用通知。', reply='', question='', corrected=False)])
        value=grounded_fallback(q, {'replyAngle':'feeling'}, lambda _:False)
        self.assertIsNotNone(value)
        self.assertIn('开心', value['letter'])
        self.assertIn('舍不得', value['letter'])
        self.assertNotIn('按你的话接住', value['letter'])
        self.assertNotIn('我听到了', value['letter'])

    def test_visual_location_is_joined_as_author_facing_sentence(self):
        q=request(story='画里我添了橙色，画完有点轻松，也有点舍不得。')
        voice={'letter':'画里我添了橙色，画完有点轻松，也有点舍不得。','fallbackReply':True}
        value=attach_story_observation(q, {'pixelFacts':'右侧有橙色笔迹。','seen':'右侧有橙色笔迹。'}, voice, lambda _:False)
        self.assertIsNotNone(value)
        self.assertIn('橙色在画面右侧', value['letter'])
        self.assertNotIn('我在右侧看到了', value['letter'])
        self.assertNotIn('这处颜色', value['letter'])


    def test_visual_coverage_only_marks_turns_that_request_visual_reading(self):
        visual=request(story='我在画里添了橙色，今天有点轻松。')
        event=request(story='我今天搬出来独居了。')
        visual_signals=reply_quality_signals(visual, {'letter':'橙色在画面右侧。'}, {'pixelFacts':'右侧有橙色笔迹。'})
        event_signals=reply_quality_signals(event, {'letter':'你今天搬出来独居了。'}, {'pixelFacts':'右侧有橙色笔迹。'})
        self.assertTrue(visual_signals['visualRequested'])
        self.assertFalse(event_signals['visualRequested'])

    def test_pixel_fact_can_ground_author_color_even_when_model_seen_is_untrusted(self):
        q=request(story='我在画里添了橙色，画完有点轻松。')
        voice={'letter':'你在画里添了橙色，画完有点轻松。','fallbackReply':True}
        value=attach_story_observation(q, {
            'observationBasis':'model',
            'pixelFacts':'左侧有橙色笔迹。',
            'seen':'橙色圆环在右侧。',
        }, voice, lambda _:False)
        self.assertIsNotNone(value)
        self.assertIn('橙色在画面左侧', value['letter'])
        self.assertNotIn('右侧', value['letter'])

    def test_generic_visual_phrase_does_not_block_measured_location(self):
        q=request(story='画里我添了橙色，画完有点轻松。')
        voice={'letter':'画里我添了橙色，画完有点轻松。','fallbackReply':False}
        value=attach_story_observation(q, {
            'observationBasis':'pixels',
            'pixelFacts':'右侧有橙色笔迹。',
        }, voice, lambda _:False)
        self.assertIsNotNone(value)
        self.assertIn('橙色在画面右侧', value['letter'])

    def test_unmatched_author_color_does_not_import_model_location(self):
        q=request(story='我在画里添了紫色，今天有点开心。')
        voice={'letter':'你在画里添了紫色，今天有点开心。','fallbackReply':False}
        value=attach_story_observation(q, {
            'observationBasis':'model',
            'pixelFacts':'右侧有橙色笔迹。',
            'seen':'紫色圆点在左侧。',
        }, voice, lambda _:False)
        self.assertEqual(value, voice)


class V431HardGroundingRecoveryContracts(TestCase):
    def test_wrong_owner_triggers_recovery_even_with_full_word_coverage(self):
        q=request(story='妈妈有点担心，我却特别紧张。', replyDepth='full')
        out={'letter':'你有点担心，也特别紧张。','next':''}
        self.assertTrue(hard_grounding_fault(q, out))
        self.assertTrue(needs_grounded_recovery(q, out, {}))

    def test_emotion_order_fault_triggers_recovery(self):
        q=request(story='我今天有点轻松，也有点舍不得。', replyDepth='full')
        out={'letter':'你有点舍不得，也有点轻松。','next':''}
        self.assertTrue(hard_grounding_fault(q, out))
        self.assertTrue(needs_grounded_recovery(q, out, {}))


    def test_unique_answer_shell_triggers_recovery(self):
        q=request(story='我今天有点轻松，也有点舍不得。', replyDepth='full')
        out={'letter':'有点轻松和有点舍不得都在，你不用挑一个当作唯一的答案。','next':''}
        self.assertTrue(hard_grounding_fault(q, out))
        self.assertTrue(needs_grounded_recovery(q, out, {}))

    def test_fine_grained_degree_is_not_widened(self):
        q=request(story='我有一点点紧张，也有一点点期待。', replyDepth='full')
        out={'letter':'你有点紧张，也有一点点期待。','next':''}
        self.assertTrue(degree_preservation_error(q.story, out['letter']))
        self.assertTrue(hard_grounding_fault(q, out))

    def test_time_change_is_not_rewritten_as_state_transition(self):
        q=request(story='昨天我有点难过，今天只是有点轻松。', replyDepth='full')
        out={'letter':'你从难过的状态过渡到轻松，是真实发生的事。','next':''}
        self.assertTrue(hard_grounding_fault(q, out))
        self.assertTrue(needs_grounded_recovery(q, out, {}))

    def test_temporal_author_clause_uses_second_person(self):
        q=request(story='昨天我有点难过，今天只是有点轻松。', replyDepth='full')
        value=grounded_fallback(q, {'replyAngle':'feeling'}, lambda _:False)
        self.assertNotIn('昨天我', value['letter'])
        self.assertIn('昨天你', value['letter'])

    def test_other_person_fallback_drops_mechanical_self_report(self):
        q=request(story='妈妈有些担心，我只是有点不安。', replyDepth='full')
        value=grounded_fallback(q, {'replyAngle':'feeling'}, lambda _:False)
        self.assertNotIn('你说自己', value['letter'])
        self.assertIn('而你只是有点不安', value['letter'])

    def test_temporal_feelings_are_joined_without_mechanical_conjunction(self):
        q=request(story='昨天我有点难过，今天只是有点轻松。', replyDepth='full')
        value=grounded_fallback(q, {'replyAngle':'feeling'}, lambda _:False)
        self.assertNotIn('同时也今天', value['letter'])
        self.assertNotIn('你说昨天你', value['letter'])
        self.assertIn('昨天你有点难过，今天只是有点轻松', value['letter'])

    def test_temporal_metaphor_triggers_recovery(self):
        story='昨天我有点难过，今天只是有点轻松。'
        text='这变化像从压着的石头松开了一点，但没全放下来。'
        self.assertTrue(temporal_emotion_inference_issue(story, text))
        self.assertTrue(hard_grounding_fault(request(story=story), {'letter':text,'next':''}))

    def test_wish_is_not_rewritten_as_completed_visual_result(self):
        story='我今天画了一个角落，蓝色是我想留下的安静，但我也有点怕明天又乱起来。'
        text='你今天画的那个角落，蓝色确实留住了安静。但怕明天又乱起来。'
        self.assertTrue(author_wish_completion_issue(story, text))
        self.assertTrue(hard_grounding_fault(request(story=story), {'letter':text,'next':''}))

    def test_author_marked_focus_is_a_hard_priority_fault(self):
        story='右边这个小点才是主角。'
        text='右侧的橙色笔迹最显眼。'
        self.assertTrue(hard_grounding_fault(request(story=story), {'letter':text,'next':''}))
        value=grounded_fallback(request(story=story,mode='ask'), {'replyAngle':'art'}, lambda _:False)
        self.assertIn('小点才是主角', value['letter'])
class V430MultiPersonNaturalnessContracts(TestCase):
    def test_model_style_you_said_yourself_but_is_rejected(self):
        q=request(story='妈妈有点担心，我却特别紧张。')
        out={'letter':'妈妈有点担心。你说自己却特别紧张。','next':''}
        self.assertTrue(any('生硬' in issue for issue in faults(out, q, lambda _:False, {})))

    def test_feeling_fallback_separates_other_person_and_author_naturally(self):
        q=request(story='妈妈有点担心，我却特别紧张。')
        value=grounded_fallback(q, {'replyAngle':'feeling'}, lambda _:False)
        self.assertIsNotNone(value)
        self.assertIn('妈妈有点担心', value['letter'])
        self.assertIn('特别紧张', value['letter'])
        self.assertNotIn('各自留在原来的位置', value['letter'])
        self.assertIn('你特别紧张', value['letter'])
        self.assertNotIn('你说自己却', value['letter'])


class V429ContinuityNaturalnessContracts(TestCase):
    def test_continuity_fallback_does_not_sound_like_emotion_state_tracking(self):
        q=request(story='但我也有点舍不得离开同事。', earlier=[N(answer='我很开心，终于收到录用通知。', reply='', question='', corrected=False)])
        value=grounded_fallback(q, {'replyAngle':'feeling'}, lambda _:False)
        self.assertIsNotNone(value)
        self.assertIn('开心', value['letter'])
        self.assertIn('舍不得', value['letter'])
        self.assertNotIn('开心还在', value['letter'])
        self.assertNotIn('前后两句放在一起', value['letter'])


class V428InterpretationBoundaryContracts(TestCase):
    def test_rejects_unspoken_contrast_label_after_two_explicit_feelings(self):
        q=request(story='同事挺生气的，我反倒有一点庆幸今天说清楚了。')
        out={'letter':'同事生气，你倒有点庆幸今天说清楚了，这事儿确实挺有反差。','next':''}
        self.assertTrue(any('价值判断' in issue for issue in faults(out, q, lambda _:False, {})))

    def test_keeps_author_word_when_contrast_is_explicit(self):
        q=request(story='同事挺生气的，我反倒有一点庆幸，反差很明显。')
        self.assertFalse(unsupported_reason_issue(q.story, '同事挺生气，你有一点庆幸，反差很明显。'))


class V427RoleAndDetailContracts(TestCase):
    def test_added_face_to_face_detail_is_rejected_when_author_only_said_cleared_up(self):
        q=request(story='同事挺生气的，我反倒有一点庆幸今天说清楚了。')
        out={'letter':'同事挺生气的，你今天当面说清楚，还有一点庆幸。','next':''}
        self.assertTrue(any('当面' in issue for issue in faults(out, q, lambda _:False, {})))

    def test_other_person_feeling_and_author_feeling_keep_separate_owners(self):
        q=request(story='妈妈有点担心，我却特别紧张。')
        out={'letter':'你有点担心，也特别紧张。','next':''}
        self.assertTrue(any('其他人物' in issue or '其他人的情绪' in issue for issue in faults(out, q, lambda _:False, {})))


class V426NaturalMultiFactContracts(TestCase):
    def test_event_color_meaning_and_worry_are_joined_without_quote_listing(self):
        q=request(story='我今天画了一个角落，蓝色是我想留下的安静，但我也有点怕明天又乱起来。')
        value=grounded_fallback(q, {'replyAngle':'art'}, lambda _:False)
        self.assertIsNotNone(value)
        self.assertIn('角落', value['letter'])
        self.assertIn('蓝色', value['letter'])
        self.assertIn('安静', value['letter'])
        self.assertIn('怕', value['letter'])
        self.assertNotIn('你先说「', value['letter'])
        self.assertNotIn('最后落在', value['letter'])
        self.assertFalse(faults(value, q, lambda _:False, {}))

    def test_mild_worry_stays_mild_in_natural_multi_fact_fallback(self):
        q=request(story='我画了一个角落，蓝色是我想留下的安静，但我也有点怕明天又乱起来。')
        value=grounded_fallback(q, {'replyAngle':'art'}, lambda _:False)
        self.assertNotIn('害怕', value['letter'])
        self.assertIn('有点怕', value['letter'])
        self.assertLessEqual(value['letter'].count('有点怕'), 1)


class V425RelationEmotionContracts(TestCase):
    def test_relation_clause_does_not_steal_author_feelings_from_heart_continuation(self):
        story='我把外婆拿过的手铃画进去了，心里有点开心，也有点舍不得。'
        self.assertEqual(explicit_emotion_terms(story, 9), ['开心', '舍不得'])
        self.assertEqual(set(explicit_emotions(story)), {'开心', '不舍'})

    def test_relation_fallback_keeps_relationship_and_all_author_feelings(self):
        q=request(story='我把外婆拿过的手铃画进去了，心里有点开心，也有点舍不得。')
        value=grounded_fallback(q, {'replyAngle':'relation'}, lambda _:False)
        self.assertIsNotNone(value)
        self.assertIn('外婆', value['letter'])
        self.assertIn('手铃', value['letter'])
        self.assertIn('开心', value['letter'])
        self.assertIn('舍不得', value['letter'])
        self.assertNotIn('我先按你说的人和关系记着', value['letter'])
        self.assertFalse(faults(value, q, lambda _:False, {}))

    def test_relation_fallback_keeps_author_worry_separate_from_mothers_worry(self):
        q=request(story='我把妈妈担心的事情画下来了，我有点紧张。')
        value=grounded_fallback(q, {'replyAngle':'relation'}, lambda _:False)
        self.assertIsNotNone(value)
        self.assertIn('妈妈', value['letter'])
        self.assertIn('紧张', value['letter'])

    def test_relation_reply_quality_counts_quoted_author_phrase_and_following_feelings(self):
        q=request(story='我把外婆拿过的手铃画进去了，心里有点开心，也有点舍不得。', replyDepth='full')
        value=grounded_fallback(q, {'replyAngle':'relation'}, lambda _:False)
        signals=reply_quality_signals(q, value, {})
        self.assertEqual(signals['emotionCoverage'], 1.0)
        self.assertEqual([item['text'] for item in signals['emotionEcho']], ['开心', '舍不得'])


class V424CorrectionMemoryContracts(TestCase):
    def test_explicit_not_but_is_correction_locks_old_label_across_turns(self):
        q=request(
            story='它还在桌边。',
            corrections=['这个不是杯子，是外婆拿过的手铃。'],
            earlier=[N(answer='我想把它画下来。', reply='说到手铃，我跟着你的叫法。', question='', corrected=False)],
        )
        self.assertIn('杯子', stale_correction_terms(q))
        self.assertIn('手铃', named_object('这个不是杯子，是外婆拿过的手铃。'))
        self.assertTrue(correction_lock_issue(q, '你又看见了那个杯子。'))
        self.assertEqual(correction_lock_issue(q, '你还在画那只手铃。'), '')

    def test_correction_lock_survives_three_turn_pronoun_continuation(self):
        q=request(
            story='后来我把它放回抽屉了。',
            corrections=['这不是山，是我画的折起来的扇子。'],
            earlier=[
                N(answer='我想把它画下来。', reply='你说的是扇子。', question='', corrected=False),
                N(answer='它一直在桌边。', reply='扇子还在画里。', question='', corrected=False),
            ],
        )
        self.assertTrue(correction_lock_issue(q, '你把山放回抽屉了。'))
        self.assertFalse(correction_lock_issue(q, '你把扇子放回抽屉了。'))

if __name__=='__main__':main(verbosity=2)
