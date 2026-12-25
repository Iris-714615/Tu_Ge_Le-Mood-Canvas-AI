"""Synthetic boundary, attribution and latency regressions."""
import unittest
from server import Read,screen,modes
from grounding import story_anchors,grounded_reflection,faults,invented_detail,effective_mode,listening_shortcut,compose_conversation


def quick(story,**kwargs):
    q=Read(image='',story=story,**kwargs)
    q.mode=effective_mode(q)
    return listening_shortcut(q,screen)


class Listening(unittest.IsolatedAsyncioTestCase):
    async def test_explicit_stop_skips_generation_and_optional_question(self):
        async def fail(*args):raise AssertionError('unexpected inference')
        for mode in ('act','ask','listen'):
            q=Read(image='',story='今天有点累，不想再说。',mode=mode)
            q.mode=effective_mode(q)
            self.assertEqual(q.mode,'listen')
            result=await compose_conversation(q,{},fail,screen,modes)
            self.assertTrue(result['paused']);self.assertEqual(result['next'],'')

    def test_second_sentence_cannot_invent_an_event(self):
        for text in ('像刚做完一件耗尽力气的事。','你忙了一天。','你昨晚没睡好。','你心跳加速。','你一直在忍。'):
            self.assertTrue(invented_detail('我有点累。',text))
        self.assertFalse(invented_detail('我昨晚没睡好。','昨晚没睡好，今天你有点累。'))

    def test_not_a_stop(self):
        for story in ('同事不想继续工作。','他说不想再说。','我不想再说谎了。','我不想再说，但想听你问一个问题。','我不想再说这件事以外的事情。'):
            self.assertIsNone(quick(story))

    def test_six_feelings_and_repeat(self):
        for word in ('轻松','开心','疲惫','失落','生气','说不清'):
            story=f'我此刻的感受是{word}。'
            first=quick(story)['letter'];second=quick(story,avoid=[first])['letter']
            self.assertNotEqual(first,second);self.assertIn(word,first+second)
            self.assertIsNone(quick(story,avoid=[first,second]))

    def test_change_and_mixed_feelings(self):
        self.assertIn('有点紧张',quick('我一开始有点紧张，画完后我很轻松。')['letter'])
        self.assertIn('很轻松',quick('我一开始有点紧张，画完后我很轻松。')['letter'])
        self.assertIn('有点失落',quick('我既开心又有点失落。')['letter'])
        self.assertIn('随手',quick('这次橙色只是随手选的。')['letter'])

    def test_never_guess_or_discard_details(self):
        for story in ('我不是很紧张，我是有点累。','她既开心又失落。','如果我既开心又失落。','我刚开始平静，现在不平静。','我此刻的感受是生气。因为我被误会了。','我想问，蓝色只是随手选的吗？','我既开心又开心。'):
            self.assertIsNone(quick(story))
        for kw in [dict(mode='ask'),dict(mode='act'),dict(feedback='换个说法'),dict(correction=True),dict(personalMeaning={'subject':'蓝色','meaning':'海'})]:
            self.assertIsNone(quick('我此刻的感受是疲惫。',**kw))

    def test_all_pair_choices_preserve_both_words(self):
        words=('轻松','开心','疲惫','失落','生气','说不清','平静','紧张')
        for a in words:
            for b in words:
                examples=[f'画之前我{a}，画完后我{b}。']
                if a!=b:examples.append(f'我既{a}又{b}。')
                for text in examples:
                    with self.subTest(text=text):
                        result=quick(text)
                        self.assertTrue(result and result.get('authorOnly'))
                        self.assertIn(a,result['letter']);self.assertIn(b,result['letter'])
                        self.assertFalse(result['next'])

    def test_qualified_stories_do_not_drop_context(self):
        for text in ('绿色让我想起爸爸那件毛衣。下雪时我有点想他。','画里的圆圈是我家的小狗，不是月亮。','红色过去让我平静，如今有点不安。'):
            self.assertTrue(quick(text),text)
            self.assertIsNone(quick(text+'不过我还想说说昨天的事。'))
            self.assertIsNone(quick('如果'+text))
            self.assertIsNone(quick(text,mode='ask'))
        self.assertIsNone(quick('绿色让我想起爸爸那件毛衣。下雪时我有点想她。'))
        self.assertIsNone(quick('画里的圆圈是我家的小狗，不是我害怕。'))
        self.assertIsNone(quick('她画之前我紧张，画完后我平静。'))

    def test_reflection_requires_explicit_drawing_and_feeling(self):
        story='旅行之后我把车票画在画布上，心里有些失落。'
        q=Read(image='',story=story)
        reply=grounded_reflection(q,screen)
        self.assertTrue(reply['authorOnly'])
        for word in ('车票','有些失落','旅行之后'):self.assertIn(word,reply['letter'])
        for text in ('如果'+story,'她说'+story,story+'其实是开玩笑的。',story.replace('有些失落','不太失落')):
            self.assertIsNone(grounded_reflection(Read(image='',story=text),screen))
        self.assertIsNone(grounded_reflection(q,lambda out:True))

    def test_unsaid_motives_are_rejected(self):
        q=Read(image='',story='邻居要搬走了，我有点难过。')
        for ending in ('毕竟你也想离开。','你大概也想搬家。','这很有仪式感。'):
            self.assertTrue(any('缘由' in issue for issue in faults({'letter':'邻居要搬走了，你有点难过。'+ending,'next':''},q,screen) if issue))

    def test_different_people_and_contrasts_after_audit_failure(self):
        for story,words in [
            ('朋友演出结束，她很轻松，我只希望早点回家。',('朋友','很轻松','早点回家')),
            ('我把车站画成一个点，心里有些不安。',('车站','一个点','有些不安')),
            ('昨天我交了作业，松了一口气，但又有点担心老师的评价。',('交了作业','松了一口气','有点担心','老师的评价')),
        ]:
            q=Read(image='',story=story)
            reply=grounded_reflection(q,screen)
            self.assertTrue(reply and reply['authorOnly'],story)
            for word in words:self.assertIn(word,reply['letter'])
            self.assertIsNone(grounded_reflection(Read(image='',story=story,mode='ask'),screen))
            self.assertIsNone(grounded_reflection(Read(image='',story=story,feedback='换个角度'),screen))
            self.assertIsNone(grounded_reflection(Read(image='',story='如果'+story),screen))

    def test_drawing_is_not_an_inferred_symbol(self):
        q=Read(image='',story='我把日记画成一条线，有点失落。')
        out={'letter':'你画的线也是这段感情的结局。','next':''}
        self.assertTrue(any('象征' in issue for issue in faults(out,q,screen)))

    def test_full_reply_keeps_the_other_person_and_the_artist_wish(self):
        story='哥哥回来了，他很高兴，我只想出去走走。'
        self.assertEqual(story_anchors(story),['哥哥','高兴','出去走走'])
        self.assertEqual(story_anchors('假如'+story),[])
        q=Read(image='',story=story,replyDepth='full')
        for reply in ('哥哥高兴得跳了起来。','哥哥回家很高兴。','你想出去走走。'):
            self.assertTrue(faults({'letter':reply,'next':''},q,screen))
        self.assertIn('有些失落',story_anchors('我有些失落。'))

    def test_shared_emotion_does_not_assume_a_cause(self):
        q=Read(image='',story='同学换了工作，我为他高兴，却也有些失落。')
        out=grounded_reflection(q,screen)
        self.assertTrue(out and out['authorOnly'])
        for word in ('同学','高兴','有些失落'):self.assertIn(word,out['letter'])
        self.assertIsNone(grounded_reflection(Read(image='',story='假如'+q.story),screen))
        self.assertIsNone(grounded_reflection(Read(image='',story=q.story+'但这不是原因。'),screen))
        for tail in ('所以你失落。','你一定心疼他。','你高兴得跳起来。'):
            self.assertTrue(faults({'letter':'你为同学高兴，却也有些失落。'+tail,'next':''},q,screen))

    def test_visit_and_preference_do_not_switch_speakers(self):
        q=Read(image='',story='昨天我见了爷爷，他很高兴，我有点累。')
        out=grounded_reflection(q,screen)
        self.assertTrue(out and '爷爷' in out['letter'] and '有点累' in out['letter'])
        self.assertIsNone(grounded_reflection(Read(image='',story=q.story+'我说错了。'),screen))
        q=Read(image='',story='哥哥放假了，他很开心，我只想看书。')
        for text in ('哥哥很开心，我只想看书。','哥哥很开心，你看书没打扰他。'):
            self.assertTrue(faults({'letter':text,'next':''},q,screen))

if __name__=='__main__':unittest.main()
