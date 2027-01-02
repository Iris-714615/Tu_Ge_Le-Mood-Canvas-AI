"""Small, deterministic, opt-in psychology guidance. No embeddings or extra inference."""
import json,re
from pathlib import Path
from grounding import object_name,cite_visible_details,explicit_emotions,similar

DATA=json.loads(Path(__file__).with_name('psychology_cards.json').read_text(encoding='utf-8'))
CARDS=tuple(DATA['cards'])
SOURCES=DATA['sources']
STOP=re.compile(r'不想(?:继续|再说|多讲|回答|聊|分析|解释)|不要(?:分析|解读|提问|给建议)|别(?:再)?(?:问|分析|解读)|不用(?:分析|解释|问)')

def select_cards(q,view,palette,requested_id=None):
    """Choose evidence-backed exploration methods, not person-level interpretations."""
    story=q.story.strip()
    if STOP.search(story) or q.correction:return []
    pixel=view.get('pixelFacts',''); comp=view.get('composition',''); shift=view.get('shift','')
    facts=pixel+' '+comp
    empty='暂无可确认' in pixel or not pixel
    # Palette comes from pixels. Candidate guesses are deliberately ignored.
    name=object_name(q)
    colors=[c for c in palette if re.fullmatch(r'[\u4e00-\u9fff]{1,4}色',c)]
    matches={}
    def add(trigger,score,anchor):
        if anchor:matches[trigger]=(score,anchor)
    if story:
        emos=explicit_emotions(story)
        # These are lexical matches, not claims of who feels what. The prompts remain open.
        if emos:
            add('emotion',86,'作者主动谈到感受')
            if len(emos)>1 and re.search(r'又|却|但|同时|一方面',story):add('mixed',96,'作者谈到不止一种感受')
        for pattern,trigger,anchor in [
            (r'想要|希望|在意|需要','need_story','作者说起自己在意的事'),
            (r'以前|后来|刚开始|现在却|从前','time_story','作者谈到时间变化'),
            (r'心跳|胸口|手心|肩膀|胃里','body_story','作者说起身体体验'),
            (r'说不清|不知道是什么感觉|讲不出来','uncertain_story','作者说起难以描述的体验'),
            (r'想起|记得|回忆|纪念','memory_story','作者提到记忆'),
            (r'选色|用这个颜色|涂了|颜色是','color_choice','作者说起选色'),
            (r'颜色没|没有寓意|只是颜色|随手选','color_negation','作者说明颜色选择'),
            (r'画线|画这些线|线条是','line_story','作者说起线条'),
            (r'擦掉|擦去|擦除','erase_story','作者谈到擦除'),
            (r'标题|名字叫|起名','title_story','作者谈到命名'),
            (r'抽象|没画什么物件','abstract_story','作者提到抽象表达'),
            (r'画的时候|画这幅画时|画着画着|画的过程','process_story','作者谈到创作过程'),
            (r'画完|画好了|完成这幅','finish_story','作者说起画完的时刻'),
        ]:
            if re.search(pattern,story):add(trigger,88,anchor)
    if not story or (not matches and cite_visible_details(q)):
        if empty:add('empty',58,'暂无明显笔迹')
        else:
            add('ink',28,pixel)
            if colors:add('color',89,'、'.join(colors[:2])+'笔迹')
            if len(colors)>1:add('multi',91,'、'.join(colors[:2])+'笔迹')
            if '留白' in comp:add('blank',82,comp)
            if '区域分开' in comp:add('separate',86,next((part for part in comp.split('。') if '区域分开' in part),comp))
            if '占比较小' in comp:add('share',79,comp)
            if '集中在中央' in comp:add('central',79,comp)
            if '画面多处' in pixel:add('spread',75,pixel)
            if '横向展开' in comp:add('horizontal',83,'主要笔迹横向展开')
            if '纵向延伸' in comp:add('vertical',83,'主要笔迹纵向延伸')
            if q.focus and '没有明显笔迹' in view.get('seen',''):add('focus_blank',100,'作者标出的附近暂无明显笔迹')
            elif q.focus and '你标出的' in view.get('seen','') and '有' in view.get('seen',''):add('focus',100,'作者标出的笔迹区域')
        if shift and re.search(r'换了颜色|改变了颜色|颜色的占比|色笔迹的占比',shift):add('color_change',83,shift)
        if shift and re.search(r'新增了|擦去了|笔迹有变化',shift):add('ink_change',83,shift)
        if q.previous and shift and '相比' in shift:add('old_compare',81,shift)
        if name:add('named',97,'作者确认的名称：'+name)
    used=set(getattr(q,'priorPsychology',[]) or [])
    selected=[]; categories=set()
    ordered=sorted((c for c in CARDS if c['trigger'] in matches and c['id'] not in used and (requested_id is None or c['id']==requested_id)),key=lambda c:-matches[c['trigger']][0])
    for c in ordered:
        if c['category'] in categories:continue
        fmt={'color':colors[0] if colors else '', 'colors':'和'.join(colors[:2]),'name':name or ''}
        prompt=c['prompt'].format(**fmt)
        source=SOURCES[c['source']]
        selected.append({'id':c['id'],'category':c['category'],'title':c['title'],'anchor':matches[c['trigger']][1][:120],'principle':c['principle'],'prompt':prompt,'evidenceLevel':c['evidenceLevel'],'source':source['title'],'doi':source.get('doi',''),'scope':source['scope']})
        categories.add(c['category'])
        if len(selected)>=2:break
    return selected

def selected_exploration(q,view,palette):
    # Re-derive the chosen question from this image and verified author facts.
    # Browser never supplies free-text instructions or an unverified answer anchor.
    chosen=getattr(q,'explorationId','')
    if not chosen or not q.story or q.correction or STOP.search(q.story):return None
    from copy import copy
    visual=copy(q);visual.story='';visual.priorPsychology=[]
    cards=select_cards(visual,view,palette,chosen)
    return cards[0] if cards else None

def guidance(cards):
    return '\n'.join(c['title']+'：'+c['principle'] for c in cards)[:520]


def continuity_acknowledgment(q,view,voice,screen):
    """Use a narrowly scoped factual acknowledgment if the model abstained or gave a short reply lacking continuity.

    Both clauses come directly from this author. The old meaning is quoted as
    history, and only a current explicit first-person association is included.
    No interpretation, inferred mood, or additional model call is needed.
    """
    memory=view.get('personalMeaning')
    if not voice or not memory or not view.get('meaningRelated') or q.mode!='listen':return voice
    letter=voice.get('letter','')
    if not voice.get('confirmation') and (len(letter)>=30 or re.search(r'之前|上次|从前|过去|那年|以前',letter) or memory['meaning'] in letter):return voice
    subject=memory['subject'].strip();meaning=memory['meaning'].strip()
    if not subject or not meaning or len(subject)+len(meaning)>70:return voice
    if re.search(r'[\n\r“”「」！？?!]',subject+meaning):return voice
    # Deliberately narrow; do not rewrite complex or multi-person stories.
    current=re.fullmatch(re.escape(subject)+r'让(?:我)(很|有点|特别|觉得|感到)?(安心|平静|轻松|开心|高兴|难过|失落|紧张|担心|害怕|温暖|自在|舒服|烦躁|委屈)[。！.]?',q.story.strip())
    if current:
        feeling=(current.group(1) or '')+current.group(2)
        text=f'你之前为「{subject}」写下的含义是「{meaning}」。这一次，你说它让你{feeling}。'
    else:
        association=re.fullmatch(r'(?:今天|现在|这次|这回)(?:我画的|的)?'+re.escape(subject)+r'(?:代表|指的是|是)([^，。！？；,!?你我他她「」“”]{1,26})[。！.]?',q.story.strip())
        if not association or re.search('不|没|可能|也许|好像|应该|大概|似乎',q.story):return voice
        today=association.group(1)
        text=(f'上次你给「{subject}」写下的是「{meaning}」。这次，{subject}是「{today}」。' if today!=meaning else f'上次画里的{subject}是「{meaning}」。这一次，你给它的含义也一样。')
    if screen({'letter':text}) or any(similar(text,x) for x in [*q.avoid,*[t.reply for t in q.earlier]]):return voice
    return {**voice,'letter':text,'confirmation':True,'contextualAcknowledgment':True}
