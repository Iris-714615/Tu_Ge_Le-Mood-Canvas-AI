"""English surface for the same measured marks. Do not translate guessed objects."""

import re

from grounding import END_TURN, NO_READING, similar, wants_observation
from reflection import EN_LOOK, EN_STOP, reflect
from short_story import edit_story, english_perspective

COLORS = dict(
    zip(
        ("墨绿", "橙", "黄", "绿", "蓝", "紫", "黑", "红", "棕", "灰"),
        ("dark green", "orange", "yellow", "green", "blue", "purple", "black", "red", "brown", "gray"),
    )
)
PLACES = {
    "左右两侧": "on both the left and right",
    "上下两侧": "near both the top and bottom",
    "左上方": "at the top left",
    "上方": "near the top",
    "右上方": "at the top right",
    "左侧": "on the left",
    "中央": "near the center",
    "右侧": "on the right",
    "左下方": "at the bottom left",
    "下方": "near the bottom",
    "右下方": "at the bottom right",
    "画面多处": "in several areas",
    "多处": "in several areas",
}


def marked_fact(fact):
    location = next((v for k, v in sorted(PLACES.items(), key=lambda pair: -len(pair[0])) if k in fact), "")
    pigment = next((v for k, v in COLORS.items() if k + "色" in fact), "")
    prefix = "Near your mark" if fact.startswith("你标出") else "In the drawing"
    if "没有明显" in fact:
        return f"{prefix}, I can’t make out a distinct stroke."
    if not pigment:
        return ""
    shape = (
        "dot"
        if "圆点" in fact
        else "solid circle with short lines radiating around it"
        if "向外放射" in fact
        else ""
    )
    article = "an" if pigment[0] in "aeiou" else "a"
    mark = f"{article} {pigment} {shape}" if shape else f"{pigment} marks"
    return f"{prefix}, I see {mark} {location}." if fact.startswith("你标出") else f"I see {mark} {location}."


def english_change(change):
    pigment = next((v for k, v in COLORS.items() if k + "色" in change), "")
    if "旧画" in change:
        if not pigment:
            return "The main colors take up similar proportions in both drawings."
        return f"{pigment.capitalize()} accounts for a {'larger' if '更多' in change else 'smaller'} share of the marks than in the earlier drawing."
    if "没有可确认" in change:
        return "I can’t confirm a visible change between the drawings."
    place = next((v for k, v in PLACES.items() if change.startswith(k)), "")
    if not place:
        return ""
    if "新增" in change:
        return f"There are new {pigment} marks {place}.".replace("  ", " ")
    if "擦去" in change:
        return f"Some marks {place} have been erased."
    return f"The marks {place} have changed."


# A short recollection has very little context. Keep its action and participants
# intact even when the model's own audit accepts a more picturesque version.
_EVENT = re.compile(
    r"\b(?:kept|saved|took|brought|packed|lost|found|read|sang|played|wrote|made|finished|walked|rode|laughed|smiled|cried|gave|received|visited|arrived|left|returned|opened|closed|sent|ran|won|learned|called|met)\b",
    re.IGNORECASE,
)
_FUNCTION_WORDS = """a an the you your yours i my our we us they their he her she his them it this that these those
is are am was were be been have has had got of at in for from with to into about as and or but then when so
on what how here there one both can could just really like seems feels sounds feel moment detail part little
way story sharing shared told me stayed stands out words drawing picture notice noticed together still
s t re ve do does did don doesn didn not no there room make space hold sit beside
alongside too thank thanks telling share hear listening here enough comes through means mean less more
another same time take matter matters let stay brings back makes together"""


_CONNECTORS = set(_FUNCTION_WORDS.split())
_QUESTION_WORDS = "which where when would most want say tell comes mind now today choose describe keep name reflect pause think about"


def event_mismatch(story, text):
    if len(story) > 140:
        return False

    def words(s):
        return set(re.findall(r"[a-z0-9]+", s.lower()))

    original, draft = words(story), words(text)
    polarity = {"never", "not", "no", "don", "doesn", "didn", "couldn", "won", "wouldn"}
    if original - _CONNECTORS and not (original - _CONNECTORS) & draft:
        return True
    if any(
        word in original and word not in draft
        for word in (
            "until",
            "because",
            "before",
            "after",
            "yet",
            "still",
            "already",
            "without",
            "almost",
            "maybe",
            "might",
            "now",
            "different",
        )
    ):
        return True
    if (original & polarity) != (draft & polarity):
        return True
    if re.search(r"\bthat['’]s (?:how it was|what happened|real)\b", text, re.IGNORECASE):
        return True
    # Preserve the actual verbs, including the outcome in the second clause.
    return bool(set(_EVENT.findall(story.lower())) - draft or draft - original - _CONNECTORS)


def event_anchor(story):
    # Quote the artist without converting a group action into an individual one.
    if (
        len(story) > 120
        or not _EVENT.search(story)
        or re.search(
            r"[?;:“”\n]|\b(?:if|wish|hope|could|maybe|please|would|might|never|not|no)\b",
            story,
            re.IGNORECASE,
        )
    ):
        return ""
    parts = re.split(r"[.!] +", story.rstrip(".!"))
    if (
        len(parts) == 2
        and re.match(r"(?:We|I|The) ", parts[0])
        and re.match(r"I ", parts[1])
        and all(_EVENT.search(part) for part in parts)
    ):
        kept = re.fullmatch(r"I (kept|saved|took) (?:the |a |an )?([a-z ]{2,32})", parts[1], re.IGNORECASE)
        if kept and not re.search(
            r"\b(my|me|us|our|you|I|and|to|from|for|at|in|on)\b", kept[2], re.IGNORECASE
        ):
            if kept[2].lower().startswith("last "):
                return f"“{parts[0]}.” The word “last” stays with me in what you wrote next. “{parts[1]}.”"
            return f"“{parts[0]}.” Of all the things you could have mentioned, you singled out what you {kept[1]} — the {kept[2]}."
        return f"“{parts[0]}.” And then, “{parts[1]}.” It’s that second detail that stays with me."
    if len(parts) == 1 and re.match(
        r"My (?:daughter|son|sister|brother|father|mother|friend|dad|mom) ", parts[0], re.IGNORECASE
    ):
        note = "Your " + parts[0][3:]
        if not re.search(r"\b(?:my|our|I|we|us|me|you|your)\b", note[5:], re.IGNORECASE):
            if re.search(r"\bfirst\b", note, re.IGNORECASE):
                return f"{note}. I paused at “first”. That’s a moment you only get to call a first once."
            whole = re.search(r"\b(a whole [a-z]+)\b", note, re.IGNORECASE)
            if whole:
                return f"{note}. I keep coming back to those three words, “{whole[1]}”."
            return f"{note}. Thank you for sharing that moment with me."
    return ""


def english_claim_error(story, text):
    # A model cannot have visited a place with the artist. Reject recollections,
    # sensory details and confident emotional inferences absent from the input.
    if re.search(
        r"\b(?:I (?:remember|recall|can feel|can smell|can hear|miss|want|wish|am|have|feel|felt|fear|hope)|my|got you buzzing|I[’']m (?:sad|excited|tired|angry))\b",
        text,
        re.IGNORECASE,
    ):
        return True
    unsupported = r"\b(?:brush|paintbrush|table|chair|canvas|window|pencil|paper|ink|dry|bright|quiet|loud|smell|scent|warm\w*|cold|touch|taste|sound|hands?|eyes|voice|sand|sunlight|wind|rain|footsteps|underfoot|tears|heartbreak|lonely|loneliness|fear|grief|trauma|healing|always|never)\b"
    words = set(re.findall(unsupported, text.lower())) - set(re.findall(unsupported, story.lower()))
    if words:
        return True
    for term in (
        "sister",
        "brother",
        "mother",
        "father",
        "grandmother",
        "grandfather",
        "daughter",
        "son",
        "friend",
        "mom",
        "dad",
    ):
        if re.search(r"\b" + term + r"\b", story, re.IGNORECASE) and not re.search(
            r"\b" + term + r"\b", text, re.IGNORECASE
        ):
            return True
    return False


def safe_english(text):
    return bool(re.search("[a-zA-Z]", text)) and not re.search(
        r"[\u3400-\u9fff]|\b(?:diagnos\w*|subconscious|trauma|depression|disorder|you (?:must|should|clearly|obviously|definitely)|proves|reveals your|symbolizes|only I understand)\b",
        text,
        re.IGNORECASE,
    )


_MOOD = r"(relieved|happy|tired|disappointed|angry|unsure|calm|nervous)"


def feeling_pair(story):
    """Distinguish the two explicit relationships the drawing UI can send."""
    change = re.fullmatch(rf"I felt {_MOOD} before drawing and {_MOOD} afterwards[.!]?", story, re.IGNORECASE)
    mixed = re.fullmatch(rf"I feel both {_MOOD} and {_MOOD}[.!]?", story, re.IGNORECASE)
    if not change and not mixed:
        return None
    first, second = (change or mixed).groups()
    if first.lower() == second.lower():
        return (
            f"You felt {first} both before and after drawing. Your drawing doesn’t need to change how you feel to be worth making.",
            f"What would you like me to know about feeling {first}?",
            f"If you like, give this {first} moment a title, just for yourself.",
        )
    if change:
        return (
            f"You felt {first} before you started. By the time you finished, you felt {second}. I’m glad you told me how it felt at both ends.",
            f"What do you notice about feeling {second} now?",
            "If you like, think of a title for the beginning and another for the end.",
        )
    return (
        f"You feel {first} and {second} at the same time. There’s room for both in this picture, even if one is harder to put into words.",
        "Which of those feelings would you like to spend a little more time with?",
        f"If you like, imagine one color for feeling {first} and one for feeling {second}.",
    )


def english_anchor(story, correction=False):
    """Reflect a named subject or feeling without adding the model's own scenery."""
    if correction:
        named = re.fullmatch(
            r"(?:that|this|the) ([a-z ]{2,24}) is (?:my |a |the )?([a-z ]{2,24}),? not (?:the |a )?[a-z ]{2,28}[.!]?",
            story,
            re.IGNORECASE,
        )
        if named:
            mark, subject = named.groups()
            return f"Thanks for correcting me. I’ll follow your lead and read that {mark} as “{subject}”."
        return ""
    dedication = re.fullmatch(
        r"I (?:drew|made|painted) this for my ([a-z ]{2,20})[,.] I miss (his|her|their) ([a-z ]{2,36})[.!]?",
        story,
        re.IGNORECASE,
    )
    if dedication:
        who, whose, detail = dedication.groups()
        return f"You made this for your {who}. Of all the details you could have shared, it’s {whose} {detail} you told me you miss."
    about = re.fullmatch(
        r"I feel (hopeful|nervous|excited|sad|uncertain|happy|anxious|relieved|scared) about ([a-z -]{3,72})[.!]?",
        story,
        re.IGNORECASE,
    )
    if about and not re.search(
        r"\b(?:my|I|you|your|me|our|we|us|but|although|and|not|yet)\b", about[2], re.IGNORECASE
    ):
        return f"When you think about {about[2]}, “{about[1]}” is the word you chose. I’d like to leave room for that feeling here."
    feeling = re.fullmatch(
        r"(?:(.{3,84})[.!] )?I feel (relieved|happy|angry|tired|disappointed|unsure)[.!]?",
        story,
        re.IGNORECASE,
    )
    if feeling:
        event, word = feeling.groups()
        responses = {
            "tired": "You’re tired. A few words can be enough for today.",
            "relieved": "You feel relieved. We can take a moment with that feeling before moving on.",
            "happy": "You feel happy. I’m glad you shared a little of that here.",
            "angry": "You feel angry. You don’t have to soften that to talk about it here.",
            "disappointed": "You feel disappointed. You don’t have to put a positive spin on it here.",
            "unsure": "You feel unsure. There’s room to leave the answer open.",
        }
        if not event:
            return responses[word.lower()]
        if re.search(
            r"\bI (?:finally )?(?:finished|completed|passed|returned|left|started|made|sent|wrote|met|found|paid|arrived|got)\b",
            event,
        ) and not re.search(r"\b(?:you|your|we|our|me|us|not|never)\b", event, re.IGNORECASE):
            event = re.sub(r"\bmy\b", "your", re.sub(r"\bI\b", "you", event), flags=re.IGNORECASE)
            if event.startswith("you "):
                event = "Y" + event[1:]
            return event + ". " + responses[word.lower()]
    return ""


async def english_read(q, basic, focus, change, region, generate, screen):
    # One radial shape contains its own comma. Keep its rays with the disc.
    measurements = re.split(r"，(?!圆的四周)", basic)
    facts = list(dict.fromkeys(filter(None, map(marked_fact, [focus, *measurements]))))
    seen = (
        " ".join(facts[:2]).replace(". I see ", " and ")
        or "I can’t confirm distinct marks in this drawing yet."
    )
    shift = english_change(change)
    view = {
        "seen": seen,
        "pixelFacts": seen,
        "region": region,
        "observationBasis": "pixels",
        "shift": shift,
        "effectiveMode": q.mode,
        "next": "",
        "psychology": [],
        "replyAngle": "story" if q.story else "art",
    }
    if END_TURN.search(q.story) or EN_STOP.search(q.story):
        return {**view, "paused": True, "effectiveMode": "listen", "letter": "Of course. We can stop here."}
    if not q.story or EN_LOOK.search(q.story) or wants_observation(q):
        return {
            **view,
            "visualNote": not q.story,
            "observationOnly": bool(q.story),
            "effectiveMode": "listen",
            "letter": seen,
            "noNewVisualEvidence": bool(q.priorObservation and seen in q.priorObservation),
        }
    if NO_READING.search(q.story) or re.fullmatch(
        r"(?:please )?(?:just listen|no (?:more )?questions|no advice|don['’]t (?:ask|analy[sz]e|interpret)(?: me)?)(?:,? no questions)?[.!]?",
        q.story.strip(),
        re.IGNORECASE,
    ):
        return {**view, "effectiveMode": "listen", "letter": "I’m here with you. We can leave it at that."}
    evidence = {
        "authorCorrections": q.corrections,
        "correcting": q.correction,
        "earlierMessages": [t.answer for t in q.earlier[-2:]],
    }
    if (
        q.focus
        or q.previous
        or re.search(
            r"\b(draw\w*|pictures?|colou?rs?|lines?|shapes?|dots?|marks?|sketch|see|change|blue|purple|red|orange|green|yellow|brown|black|white|gr[ae]y)\b|画|笔迹",
            q.story,
            re.IGNORECASE,
        )
    ):
        evidence.update(visible=seen, measuredChange=shift)
    if q.personalMeaning:
        evidence["earlierMeaningOnly"] = q.personalMeaning.model_dump()

    def accurate(text, *, draft=True):
        if draft and event_mismatch(q.story, text):
            return False
        if english_claim_error(q.story, text):
            return False
        feelings = re.findall(
            r"\b(?:relieved|happy|angry|tired|disappointed|unsure|excited|nervous|sad|afraid|scared|anxious|hopeful|uncertain|calm)\b",
            q.story.lower(),
        )
        if any(word not in text.lower() for word in feelings):
            return False
        if "visible" not in evidence and re.search(
            r"\b(purple|red|blue|orange|green|yellow|black|white|brown|grey|gray|marks|canvas|lines|strokes)\b",
            text,
            re.IGNORECASE,
        ):
            return False
        if not safe_english(text) or any(
            similar(text, old) for old in [*q.avoid, *(t.reply for t in q.earlier)] if old
        ):
            return False
        return not (
            re.search(r"\b(?:i wish|if only|i hope)\b", q.story, re.IGNORECASE)
            and not re.search(r"\b(?:wish\w*|hope\w*|hoping|if|would|could|longing)\b", text, re.IGNORECASE)
        )

    def suitable(text):
        if len(q.story) <= 140:
            new_words = set(re.findall(r"[a-z0-9]+", text.lower())) - set(
                re.findall(r"[a-z0-9]+", q.story.lower())
            )
            if new_words - _CONNECTORS - set(_QUESTION_WORDS.split()):
                return False
        if q.mode == "ask" and re.search(
            r"\b(?:why|bringing|packing|take with you|left behind)\b", text, re.IGNORECASE
        ):
            return False
        if (
            not safe_english(text)
            or len(text) > 115
            or any(similar(text, t.question) for t in q.earlier if t.question)
        ):
            return False
        if q.mode == "ask":
            return (
                text.count("?") == 1
                and text.endswith("?")
                and bool(re.match("(what|which|how|where|when)\\b", text, re.IGNORECASE))
            )
        return "?" not in text and not re.search(
            r"\b(?:erase|delete|destroy|tear|send|call)\b", text, re.IGNORECASE
        )

    if q.correction:
        evidence["instruction"] = "Acknowledge the new name only, do not claim the old object is absent."
    pair = None if q.correction else feeling_pair(q.story.strip())
    if pair and not q.feedback and accurate(pair[0], draft=False):
        note, question, action = pair
        follow = {"ask": question, "act": action}.get(q.mode, "")
        if any(similar(follow, turn.question) for turn in q.earlier if turn.question):
            follow = ""
        if not screen({"letter": note, "next": follow}):
            return {
                **view,
                "letter": note,
                "next": follow,
                "fallbackReply": True,
                "followupUnavailable": q.mode != "listen" and not follow,
            }
    anchor = english_anchor(q.story.strip(), q.correction)
    voice = None
    if (
        anchor
        and (q.correction or q.mode == "listen")
        and accurate(anchor, draft=False)
        and not screen({"letter": anchor})
    ):
        voice = {"letter": anchor, "next": "", "fallbackReply": True}
    if not voice:
        voice = await reflect(q, evidence, generate, screen, accurate, suitable)
    if not voice:
        paired = re.fullmatch(
            r"I miss my (sister|brother|mother|father|friend|mom|dad),? but I(?: am|[’\x27]m) (excited|happy|nervous) about (?:the |my )?([a-z ]{2,30})[.!]?",
            q.story.strip(),
            re.IGNORECASE,
        )
        if paired:
            relative, feeling, event = paired.groups()
            note = f"You miss your {relative}. Being {feeling} about the {event} doesn’t mean you have to miss your {relative} any less."
            prompt = f"What part of the {event} is on your mind today?"
            if accurate(note, draft=False) and not screen({"letter": note}):
                voice = {
                    "letter": note,
                    "next": prompt if q.mode == "ask" and suitable(prompt) else "",
                    "fallbackReply": True,
                }
    if not voice:
        wish = re.fullmatch(r"I wish I could ([a-z ,’\x27-]{3,92})[.!]?", q.story.strip(), re.IGNORECASE)
        if wish and not re.search(r"\b(?:you|your|I|me|we|our)\b", wish[1], re.IGNORECASE):
            hope = re.sub(r"\bmy\b", "your", wish[1], flags=re.IGNORECASE)
            note = (
                f"You wish you could {hope}. That wish can stay here beside the drawing, even without a plan."
            )
            if accurate(note, draft=False) and not screen({"letter": note}):
                voice = {"letter": note, "next": "", "fallbackReply": True}
    if not voice and anchor and accurate(anchor, draft=False) and not screen({"letter": anchor}):
        voice = {"letter": anchor, "next": "", "fallbackReply": True}
    if not voice and not q.correction:
        detail = event_anchor(q.story.strip())
        if detail and accurate(detail, draft=False) and not screen({"letter": detail}):
            voice = {"letter": detail, "next": "", "fallbackReply": True}
    if (
        not voice
        and not (
            q.correction
            or q.previous
            or q.personalMeaning
            or q.focus
            or q.corrections
            or q.feedback
            or q.explorationId
        )
        and not any(t.answer.strip() for t in q.earlier)
        and len(q.story) <= 140
    ):
        note = await edit_story(
            q.story,
            "en",
            generate,
            lambda text: accurate(text) and not screen({"letter": text}),
        )
        if note:
            voice = {"letter": note, "next": "", "sourceEdited": True}
        else:
            note = english_perspective(q.story.strip(), seen)
            if note and accurate(note, draft=False) and not screen({"letter": note}):
                voice = {"letter": note, "next": "", "fallbackReply": True}
    if not voice:
        return {**view, "letter": "", "clarify": True, "effectiveMode": "listen"}
    return {
        **view,
        **voice,
        "followupUnavailable": q.mode != "listen" and not voice["next"],
        "correctionAcknowledgment": q.correction,
    }
