"""Offline quality report for replaying grounded conversation fixtures."""
import json,sys
from pathlib import Path

def summarize(rows):
    total=len(rows); passed=sum(bool(row.get("passed")) for row in rows)
    coverage=sum(float(row.get("factCoverage",0) or 0) for row in rows)/total if total else 0
    emotion=sum(float(row.get("emotionCoverage",0) or 0) for row in rows)/total if total else 0
    return {"total":total,"passed":passed,"passRate":round(passed/total,3) if total else 0,"factCoverage":round(coverage,3),"emotionCoverage":round(emotion,3)}

def main(argv=None):
    path=Path((argv or sys.argv)[1])
    rows=[json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
    print(json.dumps(summarize(rows),ensure_ascii=False,indent=2))

if __name__=="__main__": main()
