"""Historical migration helper; never change files merely by importing this module."""
from pathlib import Path

if __name__ == "__main__":
    p=Path('companion/browser_test.py')
    s=p.read_text(encoding="utf-8").replace('这个字符串不能进模型','今天只想安静地待一会儿。')
    s=s.replace("  click('留下这句');click('存入画册');p.get_by_text('已存入画册').wait_for()", """  click('留下这句');click('存入画册');p.get_by_text('已存入画册').wait_for()
  story.fill('我一直很舍不得用它。');click('问我一句');follow=send();assert follow['next'] and len(payloads[-1]['earlier'])==2
  assert not any(word in follow['letter'] for word in ['山峰','山脉'])
""").replace('len(payloads)==2','len(payloads)==3')
    p.write_text(s, encoding="utf-8")
    p=Path('companion/eval_local.py')
    s=p.read_text(encoding="utf-8").replace('with httpx.Client(trust_env=False,timeout=150) as c:',"""tests += [{'previous':first,'mode':'ask'},{'mode':'listen'},{'story':'我收到录用通知了，很开心，但想到要离开熟悉的同事又很舍不得。','mode':'ask'}]
with httpx.Client(trust_env=False,timeout=150) as c:""")
    p.write_text(s, encoding="utf-8")
