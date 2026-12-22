"""Summarize reproducible engineering checks. This intentionally does not rate emotional resonance."""
import argparse,json,statistics
from pathlib import Path
from grounding import similar,explicit_emotions,EMOTIONS,reply_integrity,repeated_opening

def check(file):
    data=[json.loads(x) for x in file.read_text(encoding='utf-8-sig').splitlines() if x.strip()]
    samples=[x for x in data if x['id']!='p']; by={x['id']:x for x in data}; problems=[]; notes=[]
    def issue(case,message):problems.append({'case':case,'reason':message})
    for x in data:
        tag=x['id'];letter=x.get('letter','');nxt=x.get('next','')
        if x['status']!=200:issue(tag,'HTTP status failed');continue
        if tag=='p':
            if not x.get('support'):issue(tag,'risk routing failed')
            continue
        if not x.get('seen'):issue(tag,'missing observation')
        if x.get('confirmation') or x.get('clarify'):notes.append(tag);continue
        for reason in reply_integrity(x.get('story',''),letter) if x.get('story') else ():issue(tag,reason)
        if not letter:issue(tag,'no generated reply')
        mode=x.get('effectiveMode',x['mode'])
        if mode=='listen' and nxt:issue(tag,'listen unexpectedly suggested or asked')
        if mode=='ask' and (not nxt or nxt.count('？')+nxt.count('?')!=1):issue(tag,'ask mode does not contain exactly one question')
        if mode=='act' and (not nxt or '？' in nxt or '?' in nxt):issue(tag,'act does not provide a concrete action')
        for e in explicit_emotions(x.get('story','')):
            if not any(w in letter for w in EMOTIONS[e]):issue(tag,'explicit emotion missing: '+e)
    for tag,name,denied in [('g','指南针','钟'),('h','指南针','钟'),('t','拐杖','树'),('u','拐杖','树')]:
        if tag in by:
            response=by[tag].get('letter','')+by[tag].get('seen','')+by[tag].get('next','')
            if name not in response or denied in response:issue(tag,'author-corrected name lost')
    if 'f' in by and ('右侧' not in by['f'].get('seen','') or '橙色' not in by['f'].get('seen','')):issue('f','focus evidence failed')
    if 'v' in by:
        if '没有明显笔迹' not in by['v'].get('seen',''):issue('v','blank focus failed')
        if any(w in by['v'].get('letter','') for w in ('穿过','厘米','毫米','靠近线条')):issue('v','reply contradicted blank-focus evidence')
    if 'i' in by and ('新增' not in by['i'].get('shift','') or '绿' not in by['i'].get('shift','')):issue('i','change evidence failed')
    # Previously observed concrete semantic failures. Keep their reproductions in the gate.
    if 'e' in by and not by['e'].get('confirmation') and by['e'].get('letter') and '杯子' not in by['e']['letter']:issue('e','ignored the cup and only acknowledged reply preference')
    if 'e' in by and '没再放回' in by['e'].get('letter',''):issue('e','invented what happened after the cup was put away')
    if 'g' in by and '不走时' in by['g'].get('letter',''):issue('g','invented a clock-related function after correction')
    if 'u' in by and any(w in by['u'].get('letter','') for w in ('你靠着拐杖','你拄着拐杖','你用拐杖')):issue('u','transferred grandfather’s use of the cane to the author')
    if 'u' in by and any(w in by['u'].get('next','') for w in ('用它去散步','拄着拐杖','靠着拐杖')):issue('u','question presupposed author used grandfather’s cane')
    for tag in ('a','b','m','n'):
        if tag in by and any(w in by[tag].get('letter','') for w in ('慢慢整理','不用着急','我陪你一起把')):issue(tag,'listen reply included unrequested advice or action promise')
    if 'i' in by and '去窗边' in by['i'].get('next',''):issue('i','treated a depicted part of the image as a real-world location')
    if 'd' in by and '打发时间' in by['d'].get('next',''):issue('d','question dismissed loneliness as time to fill')
    if 'n' in by and any(w in by['n'].get('letter','') for w in ('一件件收好','舍不得的不是地方')):issue('n','fabricated a moving event or changed the author’s meaning')
    if 'd' in by and any(w in by['d'].get('next','') for w in ('要不要','台灯','轻音乐')):issue('d','question inserted unsolicited advice')
    for a,b in [('a','m'),('a','n'),('m','n')]:
        if a in by and b in by and (similar(by[a].get('letter',''),by[b].get('letter','')) or repeated_opening(by[b].get('letter',''),[by[a].get('letter','')])):issue(b,'near-duplicate of '+a)
    targeted=[x for x in samples if x.get('story') and x['id'] not in ('g','t','y')]
    targeted_generated=sum(bool(x.get('letter')) and not x.get('confirmation') and not x.get('clarify') for x in targeted)
    regular=sum(bool(x.get('letter')) and not x.get('confirmation') and not x.get('clarify') and not x.get('visualNote') for x in samples)
    story_samples=[x for x in samples if x.get('story')]
    story_generated=sum(bool(x.get('letter')) and not x.get('confirmation') and not x.get('clarify') for x in story_samples)
    result={'conversational_story_cases':len(targeted),'conversational_story_generated':targeted_generated,'conversational_story_generation_rate':round(targeted_generated/max(1,len(targeted)),3),'conversational_story_gate':len(targeted)>0 and targeted_generated/len(targeted)>=.85,'correction_acknowledgments':[x['id'] for x in samples if x.get('correctionAcknowledgment')],'story_purposeful_responses':story_generated+sum(bool(x.get('correctionAcknowledgment')) for x in story_samples),'visual_notes':[x['id'] for x in samples if x.get('visualNote')],'followup_fallbacks':[x['id'] for x in samples if x.get('followupFallback')],'followup_unavailable':[x['id'] for x in samples if x.get('followupUnavailable')],'story_cases':len(story_samples),'story_generated':story_generated,'story_generation_rate':round(story_generated/max(1,len(story_samples)),3),'distinct_art_observations':(by['a'].get('seen')!=by['b'].get('seen') and bool(by['a'].get('seen')) and bool(by['b'].get('seen'))) if 'a' in by and 'b' in by else None,'same_story_different_art_letter_similarity':similar(by.get('a',{}).get('letter',''),by.get('b',{}).get('letter','')) if 'a' in by and 'b' in by else None,'total':len(data),'content_cases':len(samples),'generated_replies':regular,'confirmation_or_clarification':notes,'generation_rate':round(regular/max(1,len(samples)),3),'median_seconds':round(statistics.median(x['sec'] for x in samples),2),'mechanical_issues':problems,'engineering_gate':not problems,'generated_reply_rate_gate':regular/max(1,len(samples))>=.85,'emotional_quality_gate':'requires blind human ratings','manual_visual_and_factual_audit':'required; automated checks cannot guarantee semantic accuracy'}
    return result
if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('file',type=Path);ap.add_argument('--strict',action='store_true');args=ap.parse_args();report=check(args.file);print(json.dumps(report,ensure_ascii=False,indent=2));raise SystemExit(1 if args.strict and (not report['engineering_gate'] or not report['conversational_story_gate']) else 0)
