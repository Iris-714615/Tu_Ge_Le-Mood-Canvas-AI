"""Small deterministic grounding benchmark for known product failure modes."""
from types import SimpleNamespace as N

from grounding import faults


def turn(reply='', answer='', question='', corrected=False, angle=''):
    return N(reply=reply, answer=answer or reply, question=question, corrected=corrected, angle=angle)


def request(**kwargs):
    base={
        "story":"", "earlier":[], "correction":False, "corrections":[], "avoid":[],
        "mode":"listen", "feedback":"", "first":"", "focus":None, "image":"",
        "replyDepth":"brief", "mood":"", "wish":"",
    }
    base.update(kwargs)
    return N(**base)


def run_case(case):
    issues=faults(case["out"], case["q"], lambda _: False, case.get("view", {}))
    expected=case.get("mustContain", ())
    passed=all(any(fragment in issue for issue in issues) for fragment in expected)
    if case.get("mustBeClean"):
        passed=not issues
    return passed, issues


CASES=(
    {
        "name":"correction-keeps-new-object",
        "q":request(story="左边是爷爷以前用的拐杖。", correction=True, corrections=["我刚才把左边看成树了，实际是爷爷的拐杖。"]),
        "out":{"letter":"按你的说法，左边是爷爷以前用的拐杖。", "next":""},
        "mustBeClean":True,
    },
    {
        "name":"author-focus-cannot-be-dropped",
        "q":request(story="橙色小点才是这张画的主角，今天终于画完了。"),
        "out":{"letter":"今天终于画完了。", "next":""},
        "view":{"seen":"黑色曲线在中央，右侧有橙色小点。"},
        "mustContain":("主角",),
    },
    {
        "name":"visual-reply-covers-two-independent-details",
        "q":request(),
        "out":{"letter":"中央有黑色曲线。", "next":""},
        "view":{"seen":"黑色曲线在中央。右侧有橙色小点。", "pixelFacts":"中央有黑线，右侧有橙色小点。"},
        "mustContain":("两处",),
    },
    {
        "name":"visual-only-response-does-not-diagnose",
        "q":request(),
        "out":{"letter":"这说明你内心很焦虑。", "next":""},
        "view":{"seen":"黑色曲线在中央。"},
        "mustContain":("心理",),
    },
    {
        "name":"repeated-shell-is-rejected",
        "q":request(earlier=[turn(reply="你说的轻松我听到了。"), turn(reply="你提到的期待我听到了。")]),
        "out":{"letter":"你说的舍不得我听到了。", "next":""},
        "mustContain":("固定回应短语",),
    },
    {
        "name":"coexisting-feelings-are-both-kept",
        "q":request(story="我替朋友开心，也有点失落。"),
        "out":{"letter":"你替朋友开心。", "next":""},
        "mustContain":("并存",),
    },
)


def main():
    failures=[]
    for case in CASES:
        passed,issues=run_case(case)
        print(f"{"PASS" if passed else "FAIL"} {case["name"]} :: {"；".join(issues) if issues else "clean"}")
        if not passed:
            failures.append(case["name"])
    print(f"grounding benchmark: {len(CASES)-len(failures)}/{len(CASES)} passed")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
