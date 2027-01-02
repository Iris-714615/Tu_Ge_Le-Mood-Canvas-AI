"""Tests for constrained editing and abstention on conversational edge cases."""

import asyncio
import json
import tempfile
import unittest
from pathlib import Path

from dialogue_pair_review import compare_stories
from english_reading import english_read, event_mismatch
from grounding import refine_plain_recap, unsupported_named_scene
from server import Read, screen
from short_story import edit_story, english_perspective, zh_perspective, zh_supported
from story_replay import STORIES


class ShortStoryTests(unittest.IsolatedAsyncioTestCase):
    async def test_reject_made_up_focus_and_editor_failures(self):
        async def invalid(*args):
            return {"focus": "the waves", "letter": "You saw the waves."}

        async def broken(*args):
            raise ValueError("Malformed response")

        for generate in [invalid, broken]:
            self.assertIsNone(
                await edit_story("I sat on a rock.", "en", generate, lambda _: True)
            )

    async def test_edit_requires_review_and_local_checks(self):
        for verdict in ["pass", "fail"]:

            async def generate(prompt, content, fields, temp, verdict=verdict):
                if "verdict" in fields:
                    return {"verdict": verdict}
                return {
                    "focus": "花盆",
                    "letter": "门外刚好有人说话。那时候你在画花盆。",
                }

            result = await edit_story(
                "你在画花盆的时候，门外刚好有人说话。", "zh", generate, lambda _: True
            )
            self.assertEqual(bool(result), verdict == "pass")
        self.assertFalse(
            zh_supported("我画了一只鸟，明天才想涂色。", "你画了一只鸟，今天已经涂色。")
        )
        self.assertFalse(
            zh_supported(
                "地上有一只鸟，明天才想涂色。",
                "地上有一只鸟，屋顶还有只猫。明天才想涂色。",
            )
        )

    async def test_initial_image_note_is_not_an_earlier_story(self):
        async def empty(*args):
            return {"focus": "", "letter": ""}

        q = Read(
            image="",
            story="画这个点的时候，窗外刚好有人在练琴。",
            earlier=[{"question": "", "answer": "", "reply": "右上方有黑色圆点。"}],
        )
        original = {
            "letter": "你说起「画这个点的时候」。接着是「窗外刚好有人在练琴」。",
            "fallbackReply": True,
            "next": "",
        }
        reply = await refine_plain_recap(q, {}, original, empty, screen)
        self.assertIn("练琴", reply["letter"])
        self.assertIn("这个点", reply["letter"])
        self.assertNotIn("接着是", reply["letter"])
        q.earlier[0].answer = "那是前几天的画。"
        self.assertEqual(
            await refine_plain_recap(q, {}, original, empty, screen), original
        )
        q.earlier = []
        q.correction = True
        self.assertEqual(
            await refine_plain_recap(q, {}, original, empty, screen), original
        )

    def test_literal_does_not_replace_other_speakers_or_add_visual_facts(self):
        self.assertFalse(zh_perspective("如果那是我的家，我也想回去。", ""))
        self.assertFalse(zh_perspective("这是你喜欢的歌，我也很喜欢。", ""))
        reply = zh_perspective("这条蓝色的线是老街，我们路过那里。", "右边有黄色圆点")
        self.assertIn("你们", reply)
        self.assertNotIn("黄色", reply)
        self.assertFalse(english_perspective("She said I was late, but I was there."))
        self.assertFalse(english_perspective("We packed a bag, but I stayed."))
        self.assertFalse(english_perspective("I wish I could fly, but I cannot."))
        self.assertIn(
            "you’re not sure",
            english_perspective("I like this, but I’m not sure about it."),
        )
        self.assertTrue(event_mismatch("I waited until Sunday.", "You waited Sunday."))

    async def test_english_multiple_marks_and_visible_names(self):
        async def fail_review(*args):
            return {"focus": "irrelevant", "letter": "I remember the rain.", "next": ""}

        q = Read(
            image="",
            locale="en",
            story="The two blue marks are my parents. They live in different cities.",
        )
        result = await english_read(
            q, "左右两侧有蓝色笔迹", "", "", None, fail_review, screen
        )
        self.assertIn("your parents", result["letter"])
        self.assertIn("different cities", result["letter"])
        self.assertNotIn("rain", result["letter"])
        self.assertTrue(result["fallbackReply"])

    def test_measured_position_only_for_matching_marks(self):
        story = "The two blue marks are my parents. They live in different cities."
        self.assertIn(
            "left and right",
            english_perspective(story, "I see blue marks on both the left and right."),
        )
        self.assertNotIn(
            "left",
            english_perspective(story, "I see red marks on both the left and right."),
        )
        self.assertFalse(english_perspective("I didn't stay because it was late."))
        self.assertFalse(english_perspective("This is not my story."))
        self.assertFalse(zh_perspective("画这个点的时候，我国刚好在举办比赛。", ""))
        self.assertIn(
            "左边",
            zh_perspective("这两边是两个村子，我还没决定去哪。", "左右两侧有蓝色笔迹"),
        )
        self.assertNotIn(
            "左边",
            zh_perspective("这两边是两个村子，我还没决定去哪。", "上下两侧有蓝色笔迹"),
        )

    async def test_editor_timeout_preserves_the_callers_fallback(self):
        async def stalled(*args):
            await asyncio.sleep(5)

        self.assertIsNone(
            await edit_story(
                "I stayed home.", "en", stalled, lambda _: True, timeout=0.01
            )
        )

    def test_pairs_allow_clarification_but_reject_unmatched_inputs(self):
        with tempfile.TemporaryDirectory() as folder:
            report = Path(folder) / "run.json"
            rows = [
                {
                    "story": story,
                    "kind": kind,
                    "status": 200,
                    "letter": "",
                    "source": "clarify",
                }
                for kind, story, _ in STORIES
            ]
            report.write_text(json.dumps(rows), encoding="utf8")
            pairs = compare_stories(report, report)
            self.assertIn("请作者补充", pairs[0][1])
            self.assertTrue(pairs[0][3].startswith("data:image/jpeg;base64,"))
            for changes in [
                {"story": "different"},
                {"kind": "other"},
                {"status": 503},
                {"source": "draft"},
            ]:
                report.write_text(
                    json.dumps([{**rows[0], **changes}, *rows[1:]]), encoding="utf8"
                )
                with self.assertRaises(ValueError):
                    compare_stories(report, report)

    def test_artist_can_name_a_person_without_changing_a_group_action(self):
        self.assertIn(
            "“We still walk together.”",
            english_perspective("My sister moved away. We still walk together."),
        )
        self.assertFalse(
            english_perspective("My friend told me a secret. We still walk together.")
        )
        self.assertIn(
            "your cousin", english_perspective("I painted a lake for my cousin.")
        )
        self.assertIn(
            "Because your son",
            english_perspective("I kept that bit because my son made it."),
        )
        self.assertFalse(
            english_perspective("I kept that bit because my son made it and left.")
        )
        self.assertIn(
            "就在你收笔的时候", zh_perspective("收笔的时候，屋里刚好亮了灯。", "")
        )
        self.assertIn(
            "名字，你写在纸的背面",
            zh_perspective("我把名字写在纸的背面，正面是我们的合照。", ""),
        )
        self.assertFalse(zh_perspective("我把花都画在路边，草地那段还空着。", ""))

    def test_named_place_does_not_establish_other_features(self):
        q = Read(image="", story="绿色那块是我小时候的操场，现在改成停车场了。")
        view = {"pixelFacts": "上下两侧有绿色笔迹", "seen": "跑道边的树影"}
        for extra in ["你没画人，但能认出跑道边的树影", "有两扇铁门", "停着许多车"]:
            self.assertTrue(
                unsupported_named_scene(
                    q,
                    view,
                    {
                        "letter": "绿色那块是你小时候的操场，现在改成停车场了。"
                        + extra
                        + "。"
                    },
                )
            )
        self.assertFalse(
            unsupported_named_scene(
                q,
                view,
                {
                    "letter": "上下两侧有绿色笔迹。绿色那块是你小时候的操场，现在改成停车场了。"
                },
            )
        )
        q.correction = True
        self.assertFalse(unsupported_named_scene(q, view, {"letter": "谢谢你更正。"}))
        self.assertIn(
            "you lived in", english_perspective("These are the flats I lived in.")
        )
        self.assertIn(
            "「清晨」", zh_perspective("我给它取名叫清晨，那天我第一次自己出门。", "")
        )
