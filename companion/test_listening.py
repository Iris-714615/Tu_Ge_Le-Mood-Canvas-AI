"""Synthetic boundary, attribution and latency regressions."""
import unittest
from server import Read,screen,modes
from grounding import invented_detail,effective_mode,listening_shortcut,compose_conversation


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

if __name__=='__main__':unittest.main()
