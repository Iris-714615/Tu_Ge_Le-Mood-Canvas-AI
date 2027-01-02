"""Regression contracts for the local reader, independent of live sampling."""

import base64
import io
import unittest
from types import SimpleNamespace as N

from english_reading import (
    english_anchor,
    english_change,
    english_claim_error,
    english_read,
    event_anchor,
    event_mismatch,
    marked_fact,
    safe_english,
)
from evidence import composition_fact, visual_facts
from grounding import (
    END_TURN,
    compose_conversation,
    effective_mode,
    explicit_emotion_terms,
    grounded_fallback,
    hard_grounding_fault,
)
from nuance_replay import issues
from PIL import Image, ImageDraw
from reflection import EN_RISK, repeated_question, wish_error
from server import Read, modes, screen


def drawing(kind):
    image = Image.new("RGB", (720, 480), "white")
    d = ImageDraw.Draw(image)
    if kind == "dot":
        d.ellipse((610, 102, 617, 109), fill="#222222")
    if kind == "two":
        for x in (50, 610):
            d.line([(x, 230), (x + 45, 245), (x + 14, 251)], fill="#548cd8", width=7)
    if kind == "vertical":
        for y in (30, 415):
            d.rectangle((336, y, 358, y + 20), fill="#36956b")
    if kind == "bridge":
        d.line([(48, 227), (340, 238), (551, 251), (655, 235)], fill="#548cd8", width=4)
    if kind == "scribble":
        for i in range(14):
            d.line(
                [(46 + i, 160 + i * 4), (202 - i * 3, 281), (115 + i * 4, 90 + i * 2), (72, 260 + i)],
                fill="#1a1a1a",
                width=3,
            )
        d.ellipse((564, 170, 588, 194), fill="#ee7049")
    buf = io.BytesIO()
    image.save(buf, "JPEG", quality=91)
    return Read(image="data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode())


class ReadingChecks(unittest.IsolatedAsyncioTestCase):
    def test_separated_clusters_and_negative_controls(self):
        for kind, place in [("two", "左右两侧"), ("vertical", "上下两侧")]:
            q = drawing(kind)
            self.assertIn(place, visual_facts(q)[0])
            self.assertNotIn("集中在中央", composition_fact(q))
        self.assertNotIn("左右两侧", visual_facts(drawing("bridge"))[0])
        self.assertIn("右上方", visual_facts(drawing("dot"))[0])
        self.assertIn("暂无可确认", visual_facts(drawing("empty"))[0])
        q = drawing("scribble")
        q.focus = (0.8, 0.38)
        self.assertIn("黑色", visual_facts(q)[0])
        self.assertIn("橙色", visual_facts(q)[1])

    def test_stop_is_not_a_life_choice(self):
        self.assertTrue(END_TURN.search("我今天就说到这里。"))
        self.assertFalse(END_TURN.search("我不想继续工作了。"))
        for text in [
            "我只想画画，不必再追问。",
            "也不用问我。",
            "Just listen, please.",
            "No more questions.",
        ]:
            self.assertEqual(effective_mode(N(story=text, mode="ask")), "listen")
        self.assertEqual(effective_mode(N(story="我不用问我妈就能决定。", mode="ask")), "ask")

    def test_ownership_wish_and_unfinished_choice(self):
        self.assertEqual(explicit_emotion_terms("哥哥说他很失落，我替他有些着急。"), ["着急"])
        self.assertEqual(explicit_emotion_terms("我一点都不遗憾。"), [])
        self.assertTrue(wish_error("如果还能去海边就好了。", "你已经去过海边了。"))
        for text, word in [
            ("要是下周能再见面就好了。", "盼"),
            ("妈妈说她很难过，我替她有点着急。", "替她有点着急"),
            ("我遗憾的是，昨天没能跟他告别。", "没能"),
            ("右边的圈是湖，我还没决定要不要上色。", "没决定"),
        ]:
            q = Read(image="", story=text, mode="ask")
            reply = grounded_fallback(q, {}, screen)
            self.assertIn(word, reply["letter"])
            self.assertFalse(hard_grounding_fault(q, reply))

    def test_repeated_question_scaffold(self):
        prior = [N(question="你说「海边」，最想让我先听哪一部分？")]
        self.assertTrue(repeated_question("说起「家门口」，最想让我先听哪一部分？", prior))
        self.assertFalse(repeated_question("你想给这盏灯起什么名字？", prior))

    def test_english_anchors_keep_speaker_and_omit_rejected_name(self):
        note = english_anchor("The circle is my dog, not the moon.", True)
        self.assertIn("dog", note)
        self.assertNotIn("moon", note)
        self.assertIn("her garden", english_anchor("I painted this for my mother. I miss her garden."))
        self.assertTrue(english_claim_error("I feel tired.", "Your brush rests on the table."))
        self.assertFalse(english_anchor("I do not feel tired."))

    def test_english_evidence_and_safety(self):
        self.assertIn("top right", marked_fact("右上方有黑色圆点"))
        self.assertTrue(english_claim_error("I miss the beach.", "I remember the sand underfoot."))
        self.assertTrue(english_claim_error("I miss my grandmother.", "Her kitchen is still warm."))
        self.assertFalse(english_claim_error("I miss my grandmother.", "You miss your grandmother."))
        self.assertIn("on both the left and right", marked_fact("左右两侧有绿色笔迹"))
        self.assertIn("bottom right", english_change("右下方新增了紫色笔迹。"))
        self.assertFalse(safe_english("You must be lonely."))
        self.assertFalse(safe_english("I see 蓝色."))
        self.assertTrue(EN_RISK.search("I want to hurt myself."))
        self.assertFalse(issues(8, {"letter": "You miss your sister and feel excited about the move."}))
        self.assertIn(
            "wrong speaker", issues(8, {"letter": "I miss my sister and feel excited about the move."})
        )

    async def test_short_recollections_survive_invented_details_and_audit_errors(self):
        async def generate(*args):
            return {"letter": "You left the open sign up. It’s catching dust.", "next": ""}

        q = Read(
            image="",
            locale="en",
            mode="listen",
            story="We packed up the bookshop today. I kept the open sign.",
        )
        result = await english_read(q, "中央有蓝色笔迹", "", "", None, generate, screen)
        self.assertIn("kept", result["letter"])
        self.assertIn("open sign", result["letter"])
        self.assertNotIn("dust", result["letter"])
        self.assertIn(
            "Your daughter read a whole page", event_anchor("My daughter read a whole page out loud tonight.")
        )
        self.assertFalse(event_anchor("My daughter called me."))
        self.assertFalse(event_anchor("I wish we had packed. I kept a ticket."))
        self.assertTrue(
            event_mismatch(
                "We packed the boxes. I kept a ticket.", "You packed the boxes and kept a ticket under glass."
            )
        )
        self.assertFalse(event_mismatch("My son sang today.", "Your son sang today."))
        self.assertTrue(event_mismatch("I never sang.", "You sang."))

    def test_emotion_does_not_authorize_a_scene(self):
        story = "I feel hopeful about moving to another city."
        self.assertTrue(event_mismatch(story, "You feel hopeful, but the suitcase is untouched."))
        self.assertTrue(event_mismatch(story, "You feel hopeful and uncertain."))
        self.assertFalse(event_mismatch(story, "You feel hopeful about moving to another city."))
        self.assertIn("hopeful", english_anchor(story))
        self.assertFalse(english_anchor("I feel hopeful about moving but not yet."))
        self.assertIn("first", event_anchor("My sister played her first show."))

    async def test_english_opening_preserves_radial_shape_and_second_color(self):
        q = Read(image="", locale="en", story="")
        result = await english_read(
            q, "中央有紫色实心圆，圆的四周有向外放射的短线，左侧有橙色圆点", "", "", None, None, screen
        )
        self.assertIn("short lines radiating", result["seen"])
        self.assertIn("orange dot", result["seen"])
        self.assertNotIn("sun", result["seen"])

    async def test_feeling_pair_timeline_and_modes(self):
        for story, required in [
            ("I felt nervous before drawing and calm afterwards.", "By the time"),
            ("I feel both nervous and calm.", "same time"),
            ("I felt calm before drawing and calm afterwards.", "both before and after"),
        ]:
            for mode in ["listen", "ask", "act"]:
                q = Read(image="", locale="en", story=story, mode=mode)
                reply = await english_read(q, "中央有绿色笔迹", "", "", None, None, screen)
                self.assertIn(required, reply["letter"])
                self.assertIn("calm", reply["letter"])
                self.assertEqual(reply["next"].count("?"), int(mode == "ask"))
                self.assertEqual(bool(reply["next"]), mode != "listen")

    async def test_english_letter_and_question_checked_independently(self):
        async def generate(prompt, data, fields, temp):
            if "Review the draft" in prompt:
                return {"letter": "pass", "next": "fail"}
            return {
                "letter": "You were excited to show your brother the new sketch.",
                "next": "What did he say?",
            }

        q = Read(image="", locale="en", mode="ask", story="I was excited to show my brother the new sketch.")
        result = await english_read(q, "中央有蓝色笔迹", "", "", None, generate, screen)
        self.assertIn("brother", result["letter"])
        self.assertFalse(result["next"])
        self.assertTrue(result["followupUnavailable"])

    async def test_no_free_draft_for_stop_or_closed_meaning(self):
        async def fail(*args):
            raise AssertionError("No free-form scene needed")

        q = Read(image="", story="我松了口气，但又有点空落落的。", mode="listen")
        result = await compose_conversation(q, {}, fail, screen, modes)
        self.assertIn("空落落", result["letter"])
        self.assertNotIn("也但", result["letter"])
        q.story = "Let's stop here."
        q.locale = "en"
        self.assertTrue((await english_read(q, "", "", "", None, fail, screen))["paused"])
