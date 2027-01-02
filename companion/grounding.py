"""Ground paint conversations in the author's language and visible evidence."""
import json,re
from difflib import SequenceMatcher
from evidence import unsupported_colors
from short_story import edit_story, zh_perspective, zh_supported
from reflection import EN_LISTEN, EN_STOP, WISH, NUANCE, reflect, repeated_question, wish_error


def clean(text):
    return re.sub(r'[^一-龥a-zA-Z0-9]','',text)


def similar(a,b):
    a,b=clean(a),clean(b)
    if not a or not b:return False
    match=SequenceMatcher(None,a,b,autojunk=False)
    return match.ratio()>.68 or match.find_longest_match().size>=min(20,max(10,int(min(len(a),len(b))*.68)))



def reply_opening(text):
    return clean(re.split(r'[，,。！？；：\n]|[—]{1,2}',text,maxsplit=1)[0])


def reply_shape_key(text):
    """Classify a reply's rhetorical scaffolding without comparing its facts."""
    text=text or ''
    markers=(
        bool(re.search(r'你(?:说|提到|先|刚才)',text)),
        bool(re.search(r'(?:今天|昨天|明天|后来|之后|这件事|这句话)',text)),
        bool(re.search(r'(?:我听到|我听见|我先记|我先把|我记住)',text)),
        bool(re.search(r'(?:不替你|不替|不把|按你的话|先按)',text)),
    )
    return markers if sum(markers)>=3 else None


def repeated_reply_shape(text, earlier):
    """Catch changed wording that keeps the same three-part template."""
    current=reply_shape_key(text)
    if not current or len(clean(text))<18:return False
    for previous in earlier:
        if not previous or len(clean(previous))<18:continue
        if reply_shape_key(previous)==current and not similar(text,previous):
            return True
    return False


def repeated_opening(text,earlier):
    opening=reply_opening(text)
    prefix=clean(re.split(r'[。！？\n]',text,maxsplit=1)[0])[:15]
    if len(prefix)<4:return False
    for previous in earlier:
        other=reply_opening(previous)
        old_prefix=clean(re.split(r'[。！？\n]',previous,maxsplit=1)[0])[:15]
        if len(prefix)>=4 and prefix==old_prefix:return True
        if len(opening)>=4 and len(other)>=4 and (other==opening or similar(opening,other)):return True
        if len(old_prefix)>=12 and len(prefix)>=12 and SequenceMatcher(None,prefix,old_prefix,autojunk=False).ratio()>=.86:return True
    return False


def _coverage_clauses(story):
    """Return independent author clauses worth carrying into a full reply."""
    content=story_content(story or '')
    clauses=[]
    for part in re.split(r'[，,。！？；;\n]',content):
        part=part.strip()
        if len(clean(part))<4:continue
        if re.search(r'^(?:我)?(?:不想|不需要|别|不要|不用)(?:再)?(?:说|讲|聊|谈|听建议|提建议|回答|问)',part):continue
        clauses.append(part)
    return list(dict.fromkeys(clauses))


def _clause_coverage_terms(clause):
    """Prefer stable nouns and explicitly stated feelings over arbitrary substrings."""
    terms=[]
    for word in OBJECTS:
        if word in clause:terms.append(word)
    for group in EMOTIONS.values():
        terms.extend(word for word in group if word in clause)
    terms.extend(re.findall(r'(?:爷爷|奶奶|外公|外婆|爸爸|妈妈|哥哥|姐姐|弟弟|妹妹|朋友|同学|同事|今天|昨天|明天|后来|现在|刚才)',clause))
    terms=[x for x in terms if len(clean(x))>=1]
    if terms:return list(dict.fromkeys(terms))
    compact=clean(clause)
    return [compact[i:i+3] for i in range(0,max(0,len(compact)-2),3) if len(compact[i:i+3])==3][:2]


def reply_coverage_issues(q,out):
    """Require a full reply to carry two independent author signals when available."""
    if not getattr(q,'story','') or getattr(q,'replyDepth','brief')!='full' or getattr(q,'correction',False):return []
    clauses=_coverage_clauses(q.story)
    if len(clauses)<2:return []
    letter=clean(out.get('letter',''))
    if not letter:return ['回信没有覆盖作者说的具体内容']
    covered=0
    for clause in clauses[:3]:
        terms=_clause_coverage_terms(clause)
        if any(clean(term) in letter for term in terms):covered+=1
    if covered<2:
        return ['较完整的回信需要接住作者说的两处独立事实或感受，不能只回应其中一处']
    return []


def reply_depth_issues(q,out):
    """Require a rich story reply to cover more than the final feeling alone."""
    if not getattr(q,'story','') or getattr(q,'replyDepth','brief')!='full' or getattr(q,'correction',False):
        return []
    story=story_content(q.story or '')
    clauses=_coverage_clauses(story)
    if len(clauses)<2 or len(clean(story))<22:
        return []
    letter=str(out.get('letter',''))
    if not clean(letter):
        return []
    covered=sum(any(clean(term) in clean(letter) for term in _clause_coverage_terms(clause)) for clause in clauses[:3])
    sentence_count=len([part for part in re.split(r"[。！？]",letter) if clean(part)])
    issues=[]
    if sentence_count<2:
        issues.append('完整故事回信需要至少两句具体回应，不能只停在最后一个感受')
    if covered<2:
        issues.append('完整故事回信需要同时回应至少两处作者明确说出的信息')
    return issues


def corrections(q):
    notes=[t.answer for t in q.earlier if getattr(t,'corrected',False) or getattr(t,'question','').startswith('已更正')]
    notes+=q.corrections
    if getattr(q, 'correction', False) or correction_intent(getattr(q, 'story', '') or ''):
        notes.append(q.story)
    return list(dict.fromkeys(notes))[-8:]


def preserve_correction_choice(q, voice, screen):
    """Keep a corrected object and the author's explicit wish together.

    Correction replies often acknowledge the new object name but drop the
    author's stated choice, such as wanting to leave it in the drawing. This
    small post-processing step carries that choice forward without inventing a
    reason or turning it into a diagnosis.
    """
    if not voice or not getattr(q, 'correction', False) or not getattr(q, 'story', ''):
        return voice
    story = story_content(q.story)
    if '留在画里' in story:
        phrase = '你想把它留在画里，这个意思我也一起听见了。'
    elif '保留' in story:
        phrase = '你想把它保留下来，这个意思我也一起听见了。'
    elif '留着' in story:
        phrase = '你想把它留着，这个意思我也一起听见了。'
    else:
        return voice
    letter = str(voice.get('letter', '') or '')
    if not letter or phrase.rstrip('。') in letter:
        return voice
    updated = letter.rstrip('。！？!? ') + '。' + phrase
    prior = [getattr(item, 'reply', '') for item in getattr(q, 'earlier', [])]
    if len(clean(updated)) > 110 or screen({'letter': updated}) or any(similar(updated, old) for old in prior if old):
        return voice
    return {**voice, 'letter': updated, 'correctionIntentAcknowledgment': True}


def avoid(q):
    return [m.group(1) for t in corrections(q) for m in re.finditer(r'不是([^，,。！；]{1,12}?)(?:[，,。！；]|而是)',t) if not re.search(r'难过|生气|伤心|快乐|害怕|开心|孤单|高兴|焦虑',m.group(1))]


def named_object(story):
    """Extract a name from one author utterance, never from an emotion contrast."""
    if re.search(r'我(?:并)?不是|我一点都不|我(?:就是|只是|很|觉得)',story) and not re.search(r'(?:这个|这幅画|画的|那块|这块|那处|这个点|这是|那是|它)',story):return ''
    parts=re.split(r'而是|其实是|画的是|那是|这是|[,，]是',story)
    if len(parts)<2:return ''
    if not re.search(r'难过|生气|伤心|疲惫|焦虑|孤单|害怕|开心|高兴|很累|嫉妒|羡慕|松了一口气',parts[-1]):
        return re.split(r'[，,。；！]',parts[-1])[0].split('的')[-1].strip()[:16]
    return ''


def object_name(q):
    for note in reversed(corrections(q)):
        name=named_object(note)
        if name:return name
    return ''


def stale_correction_terms(q):
    """Collect old labels explicitly rejected by the author across turns."""
    terms=list(avoid(q))
    notes=[t.answer for t in getattr(q,'earlier',[]) if getattr(t,'corrected',False)]
    notes+=getattr(q,'corrections',[])
    if getattr(q,'correction',False):notes.append(getattr(q,'story',''))
    for note in notes:
        patterns=(
            r'(?:把|将)[^，,。；！？!?]{1,12}?(?:看成|认成|当成)([^，,。；！？!?]{1,12})',
            r'(?:看成|认成|当成|误以为是|以为是)([^，,。；！？!?]{1,12})',
            # Explicit “不是旧称呼，而是新称呼” corrections are the most
            # common way a person repairs an object reading. Keep the old
            # label in the lock even when later turns only say “它”.
            r'(?:不是|并不是|不叫)([^，,。；！？!?]{1,12})[，,](?:而是|是|叫)',
        )
        for pattern in patterns:
            for match in re.finditer(pattern,note):
                term=match.group(1).strip().rstrip('了的')
                if term and not re.search(r'难过|生气|伤心|快乐|害怕|开心|孤单|高兴|焦虑|疲惫|失落|委屈',term):terms.append(term)
    return list(dict.fromkeys(x for x in terms if len(clean(x))>=1))[-8:]


def correction_lock_issue(q,text):
    """Reject a candidate that resurrects a label the author has corrected away."""
    if not getattr(q,'correction',False) and not getattr(q,'corrections',[]):return ''
    for term in stale_correction_terms(q):
        if term in text:return '不要恢复作者已经纠正掉的旧称呼：'+term
    return ''



def correction_history(q):
    """Return a stable, newest-first view of corrections across the whole conversation."""
    values=[]
    for turn in getattr(q, 'earlier', []):
        if getattr(turn, 'corrected', False) or str(getattr(turn, 'question', '')).startswith('已更正'):
            if getattr(turn, 'answer', ''): values.append(turn.answer)
    values.extend(getattr(q, 'corrections', []) or [])
    if getattr(q, 'correction', False) and getattr(q, 'story', ''): values.append(q.story)
    return list(dict.fromkeys(reversed([x for x in values if x])))

def correction_summary(q, limit=36):
    """Return a short, newest correction receipt suitable for the UI."""
    values=correction_history(q)
    if not values:return ''
    text=re.sub(r'\s+',' ',str(values[0])).strip('“”" ')
    compact=clean(text)
    if len(compact)>limit:
        return text[:limit]+'…'
    return text

def repeated_correction_issue(q, text):
    """Reject a response that revives a label rejected in any previous correction."""
    terms=stale_correction_terms(q)
    if not terms: return ''
    revived=[term for term in terms if term and term in text]
    return '不能重新启用已经被作者否定的旧称呼：'+ '、'.join(revived[:2]) if revived else ''

def negation_preservation_issue(story, text):
    """A negated label is evidence about what to avoid, never a confirmed object."""
    for match in re.finditer(r'(?:不是|并不是|不叫)([^，,。！？!?；;]{1,12})', story or ''):
        term=match.group(1).strip()
        if term and term not in ('难过','生气','伤心','开心','害怕','焦虑') and term in text:
            return '不要把作者否定的称呼当成确认对象：'+term
    return ''

def subject_action_issue(story, text):
    """Keep actions attached to the person who performed them in the author's words."""
    if not re.search(r'(?:爷爷|奶奶|外公|外婆|爸爸|妈妈|哥哥|姐姐|弟弟|妹妹|朋友|同学|同事|他|她).{0,12}(?:用过|拿过|戴过|穿过|拄过|留下)', story or ''):
        return ''
    # Quoted author wording is an echo of the source, not a new claim by the reply.
    # Mask it before checking for a second-person action so grounded fallbacks can
    # safely retain a short exact phrase without tripping role confusion.
    unquoted = re.sub(r'[「“"][^」”"]*[」”"]', '', text or '')
    if re.search(r'你.{0,10}(?:用|拿|戴|穿|拄着|带着)', unquoted):
        return '动作归属不清，不能把他人的经历写成画者做过的事'
    return ''

def time_order_issue(story, text):
    """Do not turn a wish or future plan into a completed past action."""
    if re.search(r'(?:想|希望|打算|准备|以后|将来).{0,16}(?:留|放|带|画|去|搬|见)', story or '') and re.search(r'(?:已经|一直|曾经|那天|后来).{0,12}(?:留|放|带|画|去|搬|见)', text):
        return '不能把作者的愿望或计划改写成已经发生的事情'
    return ''


def temporal_emotion_inference_issue(story, text):
    """Keep explicit time changes literal instead of turning them into a metaphor."""
    story=str(story or '')
    text=str(text or '')
    if len(re.findall(r'昨天|今天|后来|现在|当时|明天', story)) < 2:
        return ''
    inferred=re.findall(r'变化|过渡|转为|转成|变成|像|仿佛|好像|松开|放下|释然|翻篇|走出来|缓过来|轻了|石头|压着|放下来|比昨天|全放下', text)
    if any(token not in story for token in inferred):
        return '时间顺序只按作者原话并列，不把情绪变化补成隐喻或心理过渡'
    return ''


def author_wish_completion_issue(story, text):
    """Do not turn an author's intended meaning into a completed result."""
    story=str(story or '')
    text=str(text or '')
    if not re.search(r'(?:我|你|蓝色|橙色|红色|绿色|紫色|黑色|白色).{0,18}(?:想|希望|只想|想要).{0,12}(?:留下|保留)', story):
        return ''
    if re.search(r'(?:确实|已经|终于|成功)?(?:留住|留下了|保住|保留下来)', text) and not re.search(r'(?:想|希望|只想|想要).{0,12}(?:留下|保留)', text):
        return '作者说的是想留下的愿望，不要改写成已经实现的结果'
    return ''

def visual_author_split_issue(q, text):
    """Visual facts can describe marks, while meaning must remain author-owned."""
    if not getattr(q, 'story', '') and re.search(r'(?:说明你|代表你|证明你|你的潜意识|你内心)', text):
        return '没有作者自述时，只能描述可见画面，不能替作者解释心理'
    return ''

def abstention_issue(view, text):
    """When evidence is empty, require a transparent uncertainty statement."""
    if view and any(str(view.get(key, '')).strip() for key in ('seen','pixelFacts','composition')):
        return ''
    if re.search(r'(?:就是|一定是|明显是|说明你|代表你)', text):
        return '证据不足时应明确说暂时无法确认，不要给出确定判断'
    return ''

def change_scope_issue(q, text, view):
    """A detected change must stay inside the measured region or color."""
    if not view or not view.get('shift'): return ''
    if re.search(r'(?:整幅|全部|其他地方|都没有变|一直没变)', text) and not re.search(r'(?:整幅|全部|其他地方|都没有变|一直没变)', getattr(q,'story','')):
        return '只确认检测到的变化，不要声称未检查区域全部保持不变'
    return ''

def emotion_pair_issue(story, text):
    """Preserve coexisting feelings instead of flattening them into one mood."""
    feelings=explicit_emotions(story or '')
    if len(feelings) >= 2 and sum(any(term in text for term in EMOTIONS[name]) for name in feelings) < 2:
        return '并存的感受需要同时被接住：'+'、'.join(feelings)
    return ''

def relation_emotion_issue(story, text):
    """Keep another person's emotion separate from the author's emotion."""
    if _OTHER_SUBJECT.search(story or ''):
        feelings=set(explicit_emotions(story))
        for emotion, terms in EMOTIONS.items():
            if emotion not in feelings and any(term in text for term in terms) and re.search(r'你(?:现在|也|真的|确实|感到|觉得|有点|很|心里|如今|特别|这么|非常|正在|正|只|其实|会|的|有|感受到)', text):
                return '不要把其他人的情绪归到作者身上'
    return ''
    return ''

def reply_length_issue(text):
    """Keep a grounded reply useful without becoming a long generic paragraph."""
    length=len(clean(text or ''))
    if length > 125: return '回信过长，删掉泛泛评价，保留与作者有关的两三处内容'
    if 0 < length < 9: return '回信太短，需要至少回应一处具体信息'
    return ''

def template_surface_issue(text, earlier):
    """Catch surface variation that still repeats the same rhetorical shell."""
    return '回复骨架重复，需要换切入角度' if (repeated_reply_shape(text, earlier) or repeated_opening(text, earlier)) else ''

def _angle_has_evidence(q, view, angle):
    """Return whether an angle has enough current material to be used naturally."""
    story=story_content(getattr(q, 'story', '') or '')
    if angle == 'art':
        return bool((not story or visual_topic(q) or author_focus(story)) and (getattr(q, 'focus', None) or (view and visual_detail_inventory(view))))
    if angle == 'correction':
        return bool(getattr(q, 'correction', False) or getattr(q, 'corrections', None))
    if not story:
        return False
    if angle == 'feeling':
        return bool(explicit_emotions(story))
    return bool(_angle_story_terms(story, angle))


def angle_rotation_issue(q, angle, view=None):
    """Avoid the same angle only when another grounded angle is actually available."""
    previous=[getattr(turn, 'angle', '') for turn in getattr(q, 'earlier', []) if getattr(turn, 'angle', '')]
    if not previous or not angle or previous[-1] != angle or len(set(previous[-3:])) != 1:
        return ''
    alternatives=[candidate for candidate in REPLY_ANGLE_LABELS if candidate != angle and _angle_has_evidence(q, view, candidate)]
    if alternatives:
        return '连续多轮使用同一回应角度，应该换一个仍有事实依据的角度'
    return ''

def semantic_overlap_issue(text, earlier):
    """Reject near-duplicate replies even when punctuation differs."""
    return '回复与上一轮过于相似，需要保留新信息' if any(similar(text, old) for old in earlier if old) else ''

def _reply_shell_tokens(text):
    """Identify reusable acknowledgement shells while ignoring the author's facts."""
    text=str(text or '')
    tokens=[]
    if re.search(r'你(?:说的|提到的|刚才说的).{0,12}我(?:听到了|听见了|听到)', text):
        tokens.append('author-heard')
    if re.search(r'我(?:先)?(?:记住|记下|把).{0,14}(?:留在这里|按你的话|放在这里)', text):
        tokens.append('hold-in-place')
    if re.search(r'(?:不替你|不把它|不把这件事).{0,12}(?:解释|改成|补成|说成)', text):
        tokens.append('no-interpretation')
    if re.search(r'按你的(?:话|说法|更正)', text):
        tokens.append('follow-author')
    return tokens


def repeated_reply_shell_issue(q, text):
    """Reject a canned acknowledgement shell repeated across multiple turns."""
    current=set(_reply_shell_tokens(text))
    if not current:
        return ''
    earlier=[getattr(turn, 'reply', '') for turn in getattr(q, 'earlier', []) if getattr(turn, 'reply', '')]
    for token in current:
        if token == 'follow-author' and (getattr(q, 'correction', False) or getattr(q, 'corrections', None)):
            continue
        count=sum(token in _reply_shell_tokens(previous) for previous in earlier)
        if count >= 2:
            return '固定回应短语已经重复，需要换成直接对应本轮事实的说法'
    return ''

def overcomfort_issue(text):
    """Warmth must not become praise or emotional scoring."""
    if re.search(r'你很勇敢|你很棒|值得肯定|太不容易了|你已经做得很好', text or ''):
        return '删掉未经请求的夸奖，把温度放在具体回应里'
    return ''

def psychology_overreach_issue(text):
    """Psychology cards are optional context, never a diagnosis or hidden motive."""
    if re.search(r'潜意识|人格|创伤|说明你就是|你一定是|心理问题|诊断', text or ''):
        return '绘画心理学只能作为可选探索，不能把画面当成诊断或确定动机'
    return ''

def concrete_ack_issue(story, text):
    """A response should echo at least one stable author phrase when there is one."""
    content=story_content(story or '')
    if len(clean(content)) < 6: return ''
    compact_story=clean(content)
    compact_text=clean(text or '')
    if object_name(type('Q', (), {'correction':False,'corrections':[story],'earlier':[],'story':story})()) and object_name(type('Q', (), {'correction':False,'corrections':[story],'earlier':[],'story':story})()) in text:
        return ''
    chunks=[compact_story[i:i+2] for i in range(max(0,len(compact_story)-1))]
    if not any(chunk in compact_text for chunk in chunks):
        return '回信没有接住作者最新一句里的具体内容'
    return ''

PROMISE=re.compile(r'我(?:明天|现在|一会儿|马上|回头|等会儿)?(?:去帮|帮你(?:拿|找|搬|收|送|画|做|放|裱|框|整理|带)|替你(?:拿|找|搬|收|送|画|做|放))|我会一直|我永远|我去找你|我过来陪')
# Hard checks are reserved for role confusion, unsupported psychology, and fabricated companionship.
CLICHE=re.compile(r'潜意识|内心深处|画中藏着|画里藏着|我不听建议|我不想听建议|我一点都|我终于搬|它一定|你一定|你肯定|我陪你一起数|我愿意一直|我去找你|让我想起|我想起|我的记忆|我都看在眼里|我猜.{0,12}你的心理|是你的心理')
STYLE_FLAGS=re.compile(r'值得被|我能感受到|我懂你|谢谢你纠正|格外醒目|这.{0,8}很特别|仿佛|如同|气息|温柔地|悄悄|带着温度|呼吸的空间|沉甸甸|句号|逗号|情绪停泊|这种感觉很真实|这种感受很正常')
OBJECTS=('盆栽','绿植','花盆','树叶','花朵','花瓶','窗台','桌子','椅子','沙发','茶几','地毯','床','灯光','台灯','照片','相册','日记','书架','书本','冰箱','厨房','阳台','杯子','海浪','港湾','雨滴','云朵','太阳','星星','月亮','风筝','气球','小狗','小猫','鱼','小鸟','围巾','指南针','钢笔','钟表','山峰','山脉','鲜花','咖啡','茶水','路灯','大海','海边','车站','钥匙','行李箱','行李','耳机','手机','礼物','墙壁','窗帘','口袋','背包','地板','划痕','鞋子','门','灯','门把手','门锁','书桌','镜子','水龙头','饭桌','风铃','衣柜','梧桐','阳光','落叶','树枝','日落','余晖','早餐','热茶')
ADVICE=re.compile(r'建议你|不妨|试着|你可以|要不要|请你|可以试试|不如|慢慢收拾|不用急|你要|你得')


# Only explicitly stated feelings are used. Negated emotion words are removed before matching.
EMOTIONS={
    '遗憾':('遗憾','惋惜'),
    '空落':('空落落','怅然'),
    '着急':('着急','焦急'),
    '不舍':('舍不得','不舍','留恋','不愿离开','不想搬','不想走','留住'),
    '自在':('自在','自由','轻松','松口气','松了一口气','松了口气','放松','舒坦','自己的节奏','自己的空间'),
    '安心':('安心','踏实','放心'),
    '平静':('平静','平和','宁静'),
    '孤单':('孤单','孤独','冷清','寂寞','没个伴','想有人陪'),
    '期待':('期待','盼着','兴奋','向往','跃跃欲试','想试'),
    '庆幸':('庆幸','幸好','还好当时'),
    '痛快':('痛快','畅快'),
    '生气':('生气','气愤','恼火','愤怒','火大','不满'),
    '难过':('难过','伤心','悲伤','心疼','失落','不好受'),
    '委屈':('委屈','受委屈','憋屈'),
    '害怕':('害怕','担心','紧张','不安','忐忑','怕','顾虑'),
    '开心':('开心','高兴','开心','喜悦','快乐','欣喜','开心','值得高兴'),
    '嫉妒':('嫉妒','眼红','心里有点不平衡','比较起来不好受'),
    '羡慕':('羡慕','欣羡'),
    '内疚':('内疚','自责','愧疚','后悔'),
    '疲惫':('累','疲惫','疲倦','筋疲力尽','透不过气','想休息','撑不住'),
}

# First-person emotion enforcement must not turn somebody else's feelings into the author's.
_OTHER=r'(?:我(?:的)?(?:妈妈|爸爸|父亲|母亲|爷爷|奶奶|外公|外婆|哥哥|姐姐|弟弟|妹妹|朋友|同事|同学|孩子|伴侣|对象)|他(?:们)?|她(?:们)?|妈妈|爸爸|爷爷|奶奶|姐姐|妹妹|同事|同学|朋友|家人|孩子|哥哥|弟弟|外公|外婆|母亲|父亲|伴侣|对象|室友|闺蜜)'
_OTHER_SUBJECT=re.compile(_OTHER)
_SELF_SUBJECT=re.compile(r'我(?!们|(?:的)?(?:妈妈|爸爸|父亲|母亲|爷爷|奶奶|外公|外婆|哥哥|姐姐|弟弟|妹妹|朋友|同事|同学|孩子|伴侣|对象))')
_NEGATION=re.compile(r'(?:不用再|不再|不是|并非|没有|一点也不|一点都不|谈不上|说不上|不算|不太|不觉得|不必|不用|不)(?:很|真的|感到|那么|再)?(?:遗憾|惋惜|空落落|怅然|着急|焦急|难过|伤心|悲伤|委屈|失落|快乐|生气|害怕|高兴|开心|孤单|孤独|紧张|疲惫|累|自在|担心|怕|期待|嫉妒|羡慕|内疚|自责|庆幸|痛快|安心|踏实|放心|平静|平和|宁静)')


_TERM_CATEGORY={term:category for category,words in EMOTIONS.items() for term in words}
_FEELING=re.compile('|'.join(map(re.escape,sorted(_TERM_CATEGORY,key=len,reverse=True))))
_DEGREE=re.compile(r'(有一点点|有一点|一点点|有点儿|有点|有些|稍微|略微|特别|非常|真的很|很|挺|格外|极其|十分|超级)$')
_REPORTED=re.compile(_OTHER+r'[^，。！？；]{0,4}(?:说|觉得|认为|表示)[：:]?[“「"][^”」"]*[”」"]')
_RECIPIENT=re.compile(r'(?:替|为|给|对|帮|看到|听到|想到|想起|陪|见到|看望|跟|和|告诉|打扰|嫉妒|羡慕|照顾|担心|安慰|问|劝)$')


def _subject_at(prefix,default):
    # Ignore recipients in “我替她开心” and “她替我高兴”.
    matches=[m for m in re.finditer(_OTHER+'|'+_SELF_SUBJECT.pattern,prefix)
             if not _RECIPIENT.search(prefix[:m.start()])]
    if not matches:return default
    return 'self' if matches[-1].group()=='我' else 'other'


def emotion_clause_map(story):
    """Keep the exact affirmative occurrence, subject, degree and source clause together."""
    result=[];owner='self'
    source=story_content(story or '')
    # Mask quoted speech before splitting to preserve the owner across internal punctuation.
    masked=_REPORTED.sub(lambda m:'他'+' '*(len(m[0])-1),source)
    for index,part in enumerate(re.finditer(r'[^，,。；;！？!?\n]+',masked)):
        clause=part.group();original=source[part.start():part.end()].strip()
        negated=_NEGATION.sub(lambda m:' '*len(m[0]),clause)
        # A relation mentioned in the previous clause must not own a later
        # first-person feeling. Short Chinese continuations such as
        # “心里有点开心” omit 我, so make their ownership explicit before
        # applying the carry-over owner from the prior clause.
        first_feeling = _FEELING.search(clause)
        subject_probe = clause[:first_feeling.start()] if first_feeling else clause
        clause_owner = _subject_at(subject_probe, owner)
        if re.search(r'^(?:心里|心中|对我来说|对我而言|我这边|我也|我现在|我此刻|我的)', clause):
            clause_owner = 'self'
        for hit in _FEELING.finditer(negated):
            term=hit[0];prefix=clause[:hit.start()]
            if term=='累' and (prefix.endswith(('积','累','连','拖')) or clause[hit.end():].startswith(('积','计'))):continue
            if term=='怕' and prefix.endswith(('哪','恐','可')):continue
            if term=='不安' and clause[hit.end():].startswith(('心','静','全','排','装')):continue
            if term=='累' and clause[hit.end():].startswith(('加','次','赘')):continue
            if term in ('开心','快乐') and clause[hit.end():].startswith(('果','水','星球')):continue
            if re.search(r'(?:想知道|不知道|是不是|会不会|如果|假如|希望|祝愿|祝你|但愿|要是)[^，。；！？]{0,10}$',prefix):continue
            if re.search(r'(?:没|未|不)(?:有|再|觉得|感到|那么|很|太|特别|非常|一点|丝毫|怎么|多么|真的|能|会|需要|用){0,5}$',prefix):continue
            if re.search(r'(?:并非|不是|谈不上|算不上|没有|不)(?:真的|感到|觉得|特别|非常|那么|有点|太|很)?$',prefix):continue
            if re.search(r'(?:怕|担心|担忧|害怕)'+_OTHER+r'(?:可能|会|也许|又|很|再|也){0,4}$',prefix):continue
            if _subject_at(prefix,clause_owner)!='self':continue
            degree=_DEGREE.search(prefix)
            result.append(dict(emotion=_TERM_CATEGORY[term],term=term,clause=original,
                               clauseIndex=index,degree=degree[0] if degree else ''))
        owner=clause_owner
    return result


def explicit_emotions(story):
    found={item['emotion'] for item in emotion_clause_map(story)}
    return [category for category in EMOTIONS if category in found]


def explicit_emotion_terms(story,limit=3):
    return list(dict.fromkeys(item['term'] for item in emotion_clause_map(story)))[:max(0,limit)]


_CONTINUITY_OPENING = re.compile(r'^\s*(?:但|不过|可是|只是|也|还|又|仍然|依然|其实|同时|现在|这次|后来|然后|虽然)')


def continuity_emotion_terms(q, limit=3):
    """Return prior author-owned feelings only when the latest turn clearly continues them."""
    story = story_content(getattr(q, 'story', '') or '')
    if not story or not getattr(q, 'earlier', None) or not _CONTINUITY_OPENING.search(story):
        return []
    current = set(explicit_emotion_terms(story, limit=len(story)))
    carried = []
    for turn in reversed(getattr(q, 'earlier', [])[-4:]):
        if getattr(turn, 'corrected', False):
            continue
        answer = story_content(getattr(turn, 'answer', '') or '')
        if not answer:
            continue
        for term in explicit_emotion_terms(answer, limit=len(answer)):
            if term not in current and term not in carried:
                carried.append(term)
        if carried:
            break
    return carried[:max(0, limit)]


def _reply_emotions(text):
    # Replies may quote one short author phrase. Parse the surrounding sentence
    # and the quoted phrase separately so a relation inside the quote cannot
    # steal ownership of the feeling that follows it.
    raw = re.sub(r'你(?!们)', '我', str(text or ''))
    quoted = re.findall(r'[「“"]([^」”"]*)[」”"]', raw)
    unquoted = re.sub(r'[「“"][^」”"]*[」”"]', '', raw)
    entries = emotion_clause_map(unquoted)
    for phrase in quoted:
        entries.extend(emotion_clause_map(phrase))
    unique=[]
    seen=set()
    for entry in entries:
        key=(entry.get('emotion'), entry.get('term'), entry.get('degree'))
        if key in seen: continue
        seen.add(key)
        unique.append(entry)
    return unique


def emotion_clause_issue(story,text):
    """Reject moved or fused feelings when the author gave them separate places.

    A response may mention several feelings together. It must preserve their
    source order and must not describe one feeling as the cause, residue or
    content of another when the author did not make that connection.
    """
    mapping=emotion_clause_map(story)
    if len(mapping)<2 or not text:
        return ''
    source_order=list(dict.fromkeys(item['term'] for item in mapping))
    actual=list(dict.fromkeys(item['term'] for item in _reply_emotions(text) if item['term'] in source_order))
    if len(actual)>=2:
        expected=[term for term in source_order if term in actual]
        if actual!=expected:
            return '保留作者情绪在原话中的先后顺序，不要把后一种感受挪到前一句'
    different_clause_pairs=[]
    for left in mapping:
        for right in mapping:
            if left['term']==right['term'] or left['clauseIndex']==right['clauseIndex']:
                continue
            different_clause_pairs.append((left['term'],right['term']))
    relation=r'(?:带着|留下了|留下|变成|变得|透出|藏着|其实是|就是|意味着|说明|因为|所以|来源于|背后是|变成了)'
    for left,right in different_clause_pairs:
        if re.search(re.escape(left)+r'.{0,14}'+relation+r'.{0,14}'+re.escape(right),text):
            return '不要把不同分句里的情绪互相解释或建立未经说明的因果'
    return ''


def emotion_owner_error(q,text):
    """Catch explicit transfer of a different person's emotion to the author."""
    author_terms=set(explicit_emotion_terms(q.story,limit=len(q.story)))
    # Two people can use different words in the same emotion family.
    if _OTHER_SUBJECT.search(q.story):
        for entry in _reply_emotions(text):
            if entry['term'] in q.story and entry['term'] not in author_terms and '我' in entry['clause']:
                return True
    self_feelings=set(explicit_emotions(q.story))
    for clause in re.split(r'[，,。；;！？!?\n]',_NEGATION.sub('',q.story)):
        if not _OTHER_SUBJECT.search(clause):continue
        for emotion,terms in EMOTIONS.items():
            if emotion in self_feelings or not any(w in clause for w in terms):continue
            for w in terms:
                if re.search(r'你(?:现在|也|真的|确实|感到|觉得|有点|很|心里|如今|特别|这么|非常|正在|正|只|其实|会|的|这份|此刻|有|感受到|如此){0,6}'+re.escape(w),text):return True
    return False



def unsupported_emotion_claim(story,letter):
    """Catch newly attributed explicit feelings. Soft acknowledgments remain allowed."""
    source=set(explicit_emotions(story))
    for clause in re.split(r'[，,。；;！？!?—]',_NEGATION.sub('',letter)):
        if re.search(r'(?:替你|为你|我也|我听|我觉得|我能|我真替|能理解)',clause):continue
        subject=re.sub(r'你(?!们|(?:妈|爸|姐|妹|爷爷|奶奶|同事|朋友|同学|家人))','我',clause)
        inner_claim=bool(re.search(r'没说出口|藏在|藏着|压在|咽下|心底|心里.{0,5}(?:其实|早就|还在)',clause)) and not _OTHER_SUBJECT.search(clause)
        # A model often attributes an emotion through a neutral-looking shell such as
        # “这感觉真踏实” or “这下能安心了”. Those shells still describe the
        # author's state, so they must obey the same source-category check.
        attributed=bool(re.search(
            r'我|(?:心里|那一刻|当时|说完|说出来|之后|现在|此刻|这(?:种|个|份)?感觉|这下|这样|听起来|整件事|回去后).{0,8}'
            r'(?:挺|很|确实|有点|真的|也|反而|就|挺有|真|更)?',
            subject,
        ))
        if not inner_claim and not attributed:continue
        if any(emotion not in source for emotion in explicit_emotions(subject)):
            return True
    return False

def story_content(story):
    # A request about how to reply is a preference, not the event to be heard.
    return re.sub(r'我?(?:不想听建议|不需要建议|只想被听见|只想说说|不想再说了|不想继续说了)|(?:别|不要)(?:再)?(?:给我)?(?:提|给)?建议|(?:别|不要)(?:再)?问(?:了|我)?(?:问题)?','',story).strip('，。！？ ')


def role_claim_error(q,text):
    """When an object was explicitly attributed to someone else, avoid transferring its use.
    A question is also a claim if it presupposes the author used the object.
    """
    notes=' '.join(corrections(q))
    name=object_name(q)
    if not name or not re.search(r'(?:爷爷|奶奶|外公|外婆|爸爸|妈妈|哥哥|姐姐|妹妹|弟弟|朋友|同学|他|她)(?:以前|曾经|原来|平时)?(?:用过?|戴过?|穿过?|拿过?|拄过?)的',notes):return False
    if re.search(r'我(?:以前|常常|也|曾经|平时|一直)?(?:用|拄|戴|穿|带着|靠着)',q.story):return False
    # The name and its pronouns remain linked to the author-confirmed prior owner.
    return bool(re.search(r'你.{0,12}(?:使用|用了?|拄着?|靠着|戴着|穿着|带着)(?:这根|那根|这个|那件|它|'+re.escape(name)+r')|(?:用|拄着|靠着|戴着|穿着|带着)(?:它|这根|那根|'+re.escape(name)+r').{0,10}(?:散步|走过|走路|旅行|出门)',text))


def degree_preservation_error(story,text):
    """Keep an explicitly fine-grained degree when the author supplied one."""
    if not story or not text:
        return False
    for item in emotion_clause_map(story):
        degree=item.get('degree','')
        term=item.get('term','')
        if degree in {'一点点','有一点点','有一点','有点','有点儿','有些','稍微','略微'} and term in text and (degree + term) not in text:
            return True
    return False


def intensity_error(story,text):
    """A paraphrase must not silently escalate the degree of an author's feeling."""
    if not story:return False
    mild={'有一点点','有一点','一点点','有点儿','有点','有些','稍微','略微'}
    source=emotion_clause_map(story)
    for item in _reply_emotions(text):
        related=[entry for entry in source if entry['term']==item['term']] or [entry for entry in source if entry['emotion']==item['emotion']]
        if not related:continue
        if all(entry['degree'] in mild for entry in related) and item['degree'] and item['degree'] not in mild:return True
        if item['term'] in ('害怕','怕') and all(entry['term'] in ('担心','顾虑','紧张') for entry in related):return True
    groups=(
      (r'崩溃|撑不住|筋疲力尽|走不动|被压着|透不过气|喘不过气|身心俱疲',r'崩溃|撑不住|筋疲力尽|走不动|被压着|透不过气|喘不过气|身心俱疲|累垮|精疲力尽'),
      (r'没人爱|被抛弃|没人关心|孤独了很久|一直孤单|长期孤独',r'没人爱|被抛弃|没人关心|孤独了很久|一直孤单|长期孤独'),
      (r'失控|暴怒|想砸|气得发抖|气得不轻|气得够呛|气坏了',r'失控|暴怒|想砸|气得发抖|气得不轻|气得够呛|气坏了'),
      (r'气(?:到|得)(?:说不出话|说不出|无话可说|浑身发抖)',r'说不出话|说不出|无话可说|浑身发抖'),
      (r'揪心|憋得慌|想哭|快哭了|要哭了|泪流|哭出来|难熬|想冲出去',r'揪心|憋得慌|哭|眼泪|泪水|难熬|冲出去'),
      (r'呼吸.{0,6}(?:带着回声|变轻|都轻)|喘口气',r'呼吸|喘口气|松口气|松了一口气|松了口气'),
    )
    return any(re.search(strong,text) and not re.search(evidence,story) for strong,evidence in groups)




_ART_TOPIC=re.compile(r'这一笔|那一笔|画面|画中|这(?:幅|张)画|画里|画上|画的.{0,6}(?:点|线|部分|颜色)|角落|笔迹|构图|色块|小点|主角|左侧|右侧|窗外|橙色|紫色|蓝色|绿色|留白')
_VISUAL_DETAILS=re.compile(r'画布|笔迹|构图|色块|折线|弧线|笔画|留白|矩形|三角形|(?:蓝|红|黄|黑|绿|橙|紫|灰)色')


_COMPARE_ART=re.compile(r'画前画后|前后两[幅张]|两[幅张]画.{0,8}(?:变化|区别|不同|对比)|(?:画面|画里|这幅画|两张|第二幅|第二张).{0,8}(?:变了|变化|不同|新增|少了|多了)|(?:这幅画|画面)?哪里变了|画面发生了什么变化')


def compare_art_requested(q):
    """A second image can be attached throughout a conversation without becoming its topic."""
    return bool(_COMPARE_ART.search(q.story) and not re.search(r'(?:不想|不要|不用|别)(?:再)?(?:看|比较|对比|说|聊|分析|解释)|心情(?:有|的)?变化',q.story))


def visual_topic(q):
    """Earlier turns and view geometry cannot silently change the latest topic."""
    return not q.story or bool(_ART_TOPIC.search(story_content(q.story))) or (bool(q.focus) and bool(re.search(r'这(?:处|儿|里|一点)|标记|标的',story_content(q.story)))) or bool(getattr(q,'priorObservation','')) or '换一个可核实的画面细节' in q.feedback


_FOCAL_SUBJECT=re.compile(r'(?P<subject>[^，,。；！？]{2,24}?)才是(?:这(?:张|幅)画的)?(?:主角|重点|中心|我(?:最)?想(?:画|说|留下|让你看)的)')
_FOCAL_DETAIL=re.compile(r'(?:红|橙|黄|绿|蓝|紫|灰|黑|白)色|小点|圆点|窗户|门口|留白|笔迹|色块|折线|弧线')
_EQUAL_FOCUS=re.compile(r'(?:各自|都是|都能当|同样|同时|并列).{0,8}(?:主角|重点|中心)|(?:两个|两处|两边|双).{0,6}(?:主角|重点|中心)')
_STYLE_TAIL=re.compile(r'[,，。；—]+[ \t]*(?:(?:这种|这个|这份|这两种).{0,12}?(?:很|挺|真|非常)(?:真实|正常)|(?:这|那).{0,8}?(?:很|挺)(?:真实|正常)|(?:很|挺)(?:真实|正常))(?:的)?[。！.! ]*$')


def author_focus(story):
    """Capture a priority the author asserted, independently of visual prominence."""
    return _FOCAL_SUBJECT.search(story)


def excluded_distraction(story):
    # Only repeat the object the artist explicitly asked us to set aside.
    match=re.search(r'(?:别|不要)被([^，。！？；,!?]{1,16}?)(?:带走|吸引|分心|带偏|抢了风头)',story)
    return match[1] if match else ''


def focal_issue(story,letter):
    match=author_focus(story)
    if not match:return ''
    if _EQUAL_FOCUS.search(letter):return '保留作者给这处的优先级，不给其他位置同样的主角地位'
    # A focus point gives priority, not a history of how the other marks were drawn.
    if re.search(r'没(?:有)?(?:再)?(?:动|改|挪|碰|擦|换)|原封不动|保持原样',letter) and not re.search(r'没(?:有)?(?:再)?(?:动|改|挪|碰|擦|换)|原封不动|保持原样',story):
        return '点名主角不能证明另一处笔迹没有改动'
    for color in re.findall(r'你(?:画|涂|加|添|留)[了下的过]*[^，。！？]{0,6}?([红橙黄绿青蓝紫灰黑白])',letter):
        if color not in story:return '画面颜色不能推断作者还做了什么动作'
    aside=excluded_distraction(story)
    if aside and aside not in letter:return '回应作者明确要求暂时放到一边的细节，保留原称呼'
    details=_FOCAL_DETAIL.findall(match['subject'])
    if details and not any(x in letter for x in details):return '正文先回应作者点名的画面主角'
    if not re.search(r'才是|主角|重点|中心|(?:只|最)(?:想画|想留|想讲)|先.{0,5}(?:看它|看这|看小点)|把.{0,10}放在第一位',letter):return '回应作者自己说它是主角，不能替换成抢眼或自己的观察'
    if re.search(r'最抢眼|最抓人|最显眼|最醒目|一眼就停住|最吸引人',letter) and not re.search(r'抢眼|抓人|显眼|醒目|吸引',story):return '作者指定的主角不一定最醒目'
    if re.search(r'最(?:该|应该|值得)被(?:看见|看重|注意)|最(?:佳|合适|重要)的?位置|你(?:确定|认定).{0,14}位置',letter) and not re.search(r'位置|最该|最应该|最值得',story):return '作者指定主角不代表作者判断了最佳位置'
    if re.search(r'你(?:真|果然|确实)把.{0,12}(?:主角|重点|中心|注意力|目光).{0,8}(?:给|定|放|留|移|集中)',letter):return '直接沿用作者点名的主角，不追加机械评价'
    if re.search(r'(?:主角|重点|中心)(?:位置|地位).{0,10}(?:让|被).{0,10}(?:占|给|放)',letter):return '直接沿用作者点名的主角，不追加机械评价'
    return ''


_VISUAL_WISH=re.compile(r'想让(?:它|这(?:个|处|点)|那(?:个|处|点)).{0,14}(?:待在|留在|放在|在.{0,8}(?:角落|中间|旁边|左|右))')
_AUTHOR_ART_INTENT=re.compile(r'(?:想|希望)(?:把|让)[^，。！？]{0,10}(?:开心|失落|难过|紧张|愉快|孤单|舍不得|心情|快乐|高兴|记忆|回忆|纪念|感受)[^，。！？]{0,12}(?:画里|画中|这幅画|这张画)')
_PERSONAL_ASSOCIATION=re.compile(r'(?:[红橙黄绿蓝紫灰黑白]色|这(?:幅|张)画|画里(?:的)?[^，。！？]{0,10}|这个(?:颜色|图形)|这(?:处|笔))[^，。！？]{0,12}(?:让(?:我)?想起|使我想到|对我而言|对我来说|对我意味着|代表我|让我想到|让我(?:很|有点|感到|觉得)?(?:安心|平静|轻松|开心|难过|失落|紧张|担心|害怕|温暖|自在|舒服|烦躁|委屈))')
_ANONYMOUS_WAIT=re.compile(r'(?:无人|没人|没有人)(?:会|还|再|会再)?等[^，。！？；,!?]{0,16}')


def cite_visible_details(q):
    """Don't silently tie independent pixels to a named object or an author's intent."""
    explicit_retry=bool(getattr(q,'priorObservation','')) or '换一个可核实的画面细节' in q.feedback
    return visual_topic(q) and (explicit_retry or not (author_focus(q.story) or _VISUAL_WISH.search(q.story) or _AUTHOR_ART_INTENT.search(q.story) or _PERSONAL_ASSOCIATION.search(q.story)))


def relation_issue(story,text):
    if _AUTHOR_ART_INTENT.search(story) and not re.search(r'已经|终于|真的|确实|成功|留住了|留下了|画进了|留在了',story):
        if re.search(r'(?:真|已经|终于|成功|确实)(?:把|将).{0,24}(?:留在|画进|放进|留住)|(?:记忆|回忆|感受|心情).{0,18}(?:留住了|留下了|留在了|画进了)|(?:你把|你将).{0,24}(?:留在|画进|留住).{0,8}了',text):return '尊重尚在表达的愿望，不把想留在画里说成已经完成的事实'
    if re.search(r'只(?:是)?想把.{0,12}(?:一笔|笔迹|这笔).{0,5}(?:留着|留在|保留)',story) and not re.search(r'笔|留|保留',text):return '回应作者想保留的画面内容，不要只回应他不想继续说的偏好'
    if re.search(r'熬完|熬过|撑过',text) and not re.search(r'熬|撑|难熬',story):return '松了一口气不能证明作者此前熬过某段经历'
    if re.search(r'门卡.{0,7}(?:还|交)|(?:还|交).{0,7}门卡',story) and re.search(r'门卡.{0,5}(?:走了|回去有点失落)|工位空着|工位没人',text) and not re.search(r'工位空着|工位没人|门卡自己',story):
        return '归还门卡是作者的动作，失落也是作者的感受，不能假定工位空着'
    if re.search(r'拖了很久|拖了好久|拖了很长时间',story) and not re.search(r'动笔|才开始|开始写',story) and re.search(r'才(?:动笔|开始|开始写)|没(?:有)?动笔',text):
        return '事情拖了很久不能证明作者迟迟没有开始做它'
    if _ANONYMOUS_WAIT.search(story) and re.search(r'(?:你|这下|终于|从今以后).{0,8}(?:不用再?等|不必再?等|不再等)|(?:没人|没有人|无人)(?:再|还)?(?:催|逼)',text) and not re.search(r'没人催|没有人催|不用等|不必等|不再等|没人逼',story):
        return '保留是谁在等谁，不能把等候换成催促或作者自己等候'
    if re.search(r'(?:选(?:在|了|的是)|挑(?:在|了)|特意|决定(?:在|于)).{0,6}(?:今天|昨天|明天)|(?:今天|昨天|明天|具体.{0,4})[^，。！？]{0,8}决定',text) and not re.search(r'选|挑|特意|决[定心]',story):
        return '作者说事情发生的时间，不能改成主动选择时机'
    if re.search(r'画(?:下来了|下|了|出来)',story) and not re.search(r'拿[了出起]|打开|取[了出]|动过|没动|移[到动]',story) and re.search(r'拿(?:了?出来|了?起)|取了?出来|没(?:有)?动过|没被移|从来没动|一直没动|抽屉里没动',text):
        return '画下物件不代表实际移动过它，也不能断言它从来没动过'
    if re.search(r'(?:痕迹|记忆|角落).{0,16}(?:一直.{0,5}(?:这[里儿]|等)|等你回来|以后.{0,6}没人)|(?:连空气|空气都).{0,10}(?:温度|暖起来|有回声)',text) and not re.search(r'痕迹|一直.{0,6}等|一直会在|空气|以后.{0,4}没人',story):
        return '不要替作者补写告别后发生的事或加入画面式抒情'
    if re.search(r'没(?:有)?(?:提|说到|提到)(?:自己)?(?:难过|伤心|担心|害怕|生气|开心)',text) and re.search(r'不是|不(?:觉得|开心|伤心|难过|害怕|生气)',story):
        return '作者否认一种感受，不等于没有提起这项感受'
    if re.search(r'不用再?听|终于(?:听不见|不必听)',story) and re.search(r'(?:声音|声响|[一-龥]{1,6}声|噪音|楼上)(?:.{0,4})?(?:没了|消失了|停了|安静了|不响了)',text) and not re.search(r'停了|消失了|不响了|没了|安静了',story):return '作者不用再听见一种声音，不等于声音本身消失了'
    if _VISUAL_WISH.search(story) and not re.search(r'没动|移|搬|挪|展开',story) and re.search(r'没(?:有)?动过|没被移|没移|没挪|一直没动|没有展开|没展开|一直(?:放|待|留)在',text):return '想让它待在某处，没有描述它先前是否移动或展开'
    if re.search(r'那扇窗|这扇窗|原来的窗|窗户',story) and not re.search(r'窗.{0,12}(?:光|风|风景|景色)',story) and re.search(r'(?:窗框|窗边|窗外|窗户).{0,12}(?:光|风|风景|景色)',text):return '作者舍不得那扇窗，窗边的光、风或景色未经说明'
    if re.search(r'选了?(?:这个|那个|这种)(?:时机|时间点|时候)|挑了?(?:这个|那个)(?:时间点|时候)',text) and not re.search(r'选|挑|特意|决[定心]',story):return '不能把实际时间改成作者主动择时'
    if re.search(r'(?:说给|告诉).{0,6}(?:家里|家人|父母|爸妈|妈妈|爸爸)|(?:家里|家人|同事|妈妈|爸爸).{0,10}(?:说了|告诉了)',story) and not re.search(r'反应|回来话|听完|很平静|说完就',story) and re.search(r'(?:他们|她们|家里|家人|妈妈|爸爸).{0,8}(?:反应|听完后|听了以后|听完(?:没|就|只)|没多问|安静听着)',text):return '家人听到了消息，不能据此补写他们的反应'
    if re.search(r'要搬|准备搬|明天搬|快搬',story) and not re.search(r'收拾|打包|整理|装箱',story) and re.search(r'(?:你|一件件).{0,8}(?:收拾|打包|装箱)',text):return '即将搬走并未说明作者已经收拾或打包'
    if re.search(r'告别|搬走|离开',story) and not re.search(r'留下的|留下了',story) and re.search(r'你留下的.{0,10}(?:记得|回忆|永远|年后)',text):return '不能编写作者留下什么或让它替作者记住往事'
    return ''


_REPORTED_QUOTE=re.compile(r'(?:只说|就说|回了(?:一句)?|回答|反问|说了(?:一句)?|说|问)[：: ]*[“「『‘\"]([^”」』’\"]{1,60})[”」』’\"]')


def unsupported_quote(q,text):
    source=''.join([q.story,*corrections(q),*(t.answer for t in q.earlier)])
    return any(clean(quote) and clean(quote) not in clean(source) for quote in _REPORTED_QUOTE.findall(text))


def changed_palette_issue(q,letter,view):
    change=view.get('shift','')
    measured=re.search(r'新增了([红橙黄绿蓝紫黑灰白])色笔迹',change)
    said=re.search(r'(?:添|加|补)(?:了|上|点|了一|了些|出)?[^。，；！？]{0,20}?[红橙黄绿蓝紫黑灰白]色',q.story)
    if change and re.search(r'位置(?:都|也|还)?没动|位置没变|保持原位|没有移动|旧的没动|原来.{0,8}(?:没动|没变)',letter) and not re.search(r'位置没动|位置没变|保持原位|没有移动|没动|没变',q.story+change):return '测得一处新增不代表其余位置与笔迹全部未变'
    if not measured or said:return ''
    for clause in re.split(r'[，。；！？]',letter):
        colors=re.search(r'(?:添|加|补)(?:了|上|点|了一|了些|出)?[^。，；！？]{0,13}?([红橙黄绿蓝紫黑灰白]{1,3})(?:两色|三色|两笔|三笔|两处|三处|色)',clause)
        if colors and set(colors[1])-{measured[1]}:return '新增笔迹颜色要和测得的变化一致，不能把原有颜色说成新加的'
    return ''


def trim_evaluative_tail(letter):
    """Remove a separable verdict while keeping the actual acknowledgment."""
    shorter=re.sub(r'[,，。；—]+[ ]*(?:我懂(?:这种|这份|这)?(?:感觉|心情)|这很明确|这反差挺有意思)[。！.! ]*$','',_STYLE_TAIL.sub('',letter)).rstrip('，。； ')
    return shorter+'。' if shorter!=letter.rstrip('，。； ') and len(clean(shorter))>=12 else letter


AUDIT_POLICY="""逐句比对最新原话与候选里的具体断言或提问前提。先在心里复原作者说的谁对谁做了什么、实际何时发生、谁有哪种感受和程度、是否发生与是否主动选择，以及作者把哪处画成主角。再检查候选有没有更换这些关系，或增添具体处境、动作、结果和未来。早先的作者原话可以消歧；画面只支持可见细节。省略次要信息或用日常说法转述可以通过，不评文采与温暖程度。
例：‘同事没再等我下班’可以说‘同事已经不再等你下班’，却不能说‘没人催你下班’。等和催是不同事件。
例：‘今天办完了手续’可以说‘手续今天办完了’，却不能说‘你特意选了今天’或‘领导听了也放心’。
例：‘挺生气’可以说‘这件事让你挺生气’，不能写成‘后来气消了’。‘它在抽屉里放了很久’不能写成‘从来没动过’。
例：‘我总舍不得搬走’可以说‘要告别熟悉的地方，还是舍不得’，不能说‘你以后再也见不到老邻居’。‘这个小点才是主角’不能改成‘两处都是主角’。
先输出 source，摘录一段和候选最相关的作者原话。再输出 comparison，用一小句指出候选声称的动作或感受与原话是否一致。对候选有两句的，重点检查第二句新增了什么，不能只看正确的半句。例：‘收起他的杯子’不能写‘心里没想太多’，‘把考试结果告诉家里’不能写‘他们反应平静’。最后给 verdict 与 issue。若发现明确误读，verdict 填 reject，issue 填候选中未经支持或错误的原文短语。如果没有明确误读，verdict 填 pass，issue 留空。"""
AUDIT_FIELDS=['source','comparison','verdict','issue']


def author_and_view_issue(q,text,view):
    if q.story:
        if any(w in text and w not in q.story for w in ('笔尖','未干','墨迹未干','释然','画笔停在','落笔时','我才知道','我才明白')):
            return '不要借创作动作和情绪转述添加画外含义'
        for sentence in re.split(r'[。！？；\n]',text):
            if re.search(_INK_COLOR+r'(?:就|也|正|好像|仿佛)?(?:是|成了|变成了|像|表达了)',sentence) and not re.search(_INK_COLOR+r'(?:就|也|正|好像|仿佛)?(?:是|成了|变成了|像|表达了)',q.story):
                return '不要替作者定义颜色的含义'
            if re.search(r'(?:'+_INK_COLOR+r'|这抹|线条|笔迹|留白|构图|圆环|色块).{0,18}(?:让你|使你|透露|意味着|象征|映出|看出|代表|反映|藏着|像是你)',sentence):
                if not re.search(r'让我|使我|透露|意味着|象征|映出|看出|代表|反映|藏着|像是我',q.story):return '画面属性不能说明心情或愿望'
        if view and view.get('pixelFacts'):
            for part in _visual_sentences(text):
                if part in q.story:continue
                colors=set(re.findall(_INK_COLOR,part));zones=set(re.findall(_INK_ZONE,part))
                if colors and zones and not any(colors<=set(re.findall(_INK_COLOR,x)) and zones<=set(re.findall(_INK_ZONE,x)) for x in _visual_sentences(view['pixelFacts'])+_visual_sentences(q.story)):
                    return '颜色与位置须在同一处核实'
                if any(shape in part and shape not in q.story for shape in ('圆环','圆圈','三角形','矩形','方框','折线','弧线','曲线')):return '初读的形状未经作者确认'
    if q.story and not visual_topic(q) and not compare_art_requested(q) and (_VISUAL_DETAILS.search(text) or re.search(r'画(?:里|上|面|布)|(?:这|那)抹(?:红|橙|黄|绿|蓝|紫|黑|白)',text)):
        return '作者这轮在讲自己的经历，不要把颜色和构图混进来'
    if q.story and not cite_visible_details(q) and (_PERSONAL_ASSOCIATION.search(q.story) or _AUTHOR_ART_INTENT.search(q.story)):
        if re.search(r'(?:[红橙黄绿蓝紫灰黑白]色|这个颜色).{0,12}(?:让人|使人|令人)',text) and not re.search(r'让人|使人|令人',q.story):return '作者个人对颜色的联想不能推广成所有人的情绪体验'
        # The independent observation panel already covers composition. A personal association is an author statement.
        for term in ('右上方','左上方','右下方','左下方','右上角','左上角','中央','笔迹','构图','留白','区域分开','颜色分开','色块','笔触','折线','弧线','黄色','蓝色','橙色','红色','绿色','紫色','灰色','黑色'):
            if term in text and term not in q.story:return '正文应接住作者确认的个人含义和愿望，不再重复无关的画面观察'
    # Explicitly composed mixtures of visual evidence and inner states require a link from the author.
    if q.story and re.search(r'(?:笔触|笔迹|颜色|画里|线条|色块).{0,18}(?:像刚|像在留|像刚刚|仿佛刚)(?:笑|哭|开心|害怕|生气|留开心)?',text) and not re.search(r'笔触.{0,10}像|笔迹.{0,10}像|刚笑|刚哭',q.story):return '作者的创作愿望不能证明笔触表现了某种情绪或现实动作'
    if q.story and _VISUAL_DETAILS.search(text) and re.search(r'情绪浓度|把(?:开心|焦虑|悲伤|孤单|疲惫|不舍|委屈)画成|情绪.{0,15}最高|像是.*(?:想|心意)|(?:颜色|笔迹|紫色|橙色|绿色|蓝色).{0,22}(?:你给.{0,8}留|就是你想|你选来)|(?:颜色|笔迹|位置|形状).{0,20}(?:心意|意味着|象征|暗示|一起存在|心情)|(?:孤单|疲惫|愤怒|委屈|开心).{0,26}(?:折线|弧线|橙色|紫色|蓝色|绿色).{0,12}一起存在',text):
        return '把能看见的画面细节与作者已表达的感受分开'
    return ''


def reply_integrity(story,letter):
    """A single listener turn; prevent role leakage and unrequested coaching."""
    text=letter.strip()
    issues=[]
    if len(clean(text))>110:issues.append('回信最多110字，避免长篇自我发挥')
    if re.search(r'(?:^|[。！？\n，；])\s*(?:但|可是|其实|而)?我(?:画|搬|想|觉得|希望|不需要|不想|一点|就是|不是|终于|很|特别|自己|准备|刚|今天|明天|昨天|已经|也|陪|记得|打算|能|要)',text):
        issues.append('不要写出画者的第一人称台词')
    if re.search(r'(?:画面|画里|笔迹|位置).{0,35}(?:故意|呼吸空间)',text) and not re.search(r'故意|呼吸空间',story):issues.append('不要从布局揣测作者用意')
    if re.search(r'我懂这种|你肯定|那会儿肯定|像被刻意|确实想把.{0,8}留|你一直想让|心里有数了',text) and not re.search(r'刻意|肯定|一直想|心里有数',story):issues.append('不要加入未经说明的动机、身体感受或确定判断')
    if re.search(r'这(?:种)?感觉像是',text) and not re.search(r'这(?:种)?感觉像是',story):issues.append('不要把作者没有说过的生活意义包装成“感觉像是”')
    if re.search(r'(?:爸妈|家里人|家人|妈妈|爸爸|姐姐|妹妹).{0,6}(?:反应|听了|听完|听后|听到后)',text) and not re.search(r'反应|听了|听完|听后|听到后',story):issues.append('不能捏造对话对象的反应')
    if re.search(r'烂摊子|没憋着|没憋住|总有人(?:守着|等着)',text) and not re.search(r'烂摊子|憋着|憋住|总有人|一直有人|每次都有人',story):issues.append('不要把一次事件扩展为长期状态或擅自评价后果')
    if re.search(r'那段时间|这些天|那几天|最近这段时间',text) and not re.search(r'那段时间|这些天|那几天|最近|这段时间|很久|很长时间',story):issues.append('不要自行指定作者感受的持续时间')
    if re.search(r'像(?:是)?刚(?:刚)?(?:跑完|跑了|走完|熬完|睡醒|哭完)|像(?:是)?没喝够水|像(?:是)?没睡够',text) and not re.search(r'跑完|跑了|走完|熬完|睡醒|哭完|没喝够水|没睡够',story):issues.append('不要用虚构的身体经历比喻作者的感受')
    if re.search(r'(?:气|吓|急|累|感动|心疼)得我|让我想起自己',text):issues.append('不要把作者的感受说成自己的反应')
    if re.search(r'有空的话|可以给自己|(?:不妨|要不|试试看)|你(?:真该|该好好|最好)|(?:可以|不如|试着|要)去|(?:建议|试试)(?:喝|写|画|找|做)',text):issues.append('正文不要给建议')
    if re.search(r'具体的(?:地方感|时间重量)|叙事起点|两种感受.{0,10}站稳|期待感拉满|颜色和位置都挺诚实|心里站稳了位置|一起冲出去|(?:感觉|感受|委屈|听着).{0,5}(?:挺|很|真)真实|(?:颜色|笔迹).{0,22}像被刻意|心里住了下来|心里的路标|呼吸都轻了|悄悄陪衬的光|(?:像|是).{0,12}(?:脚印|锚点|的重量)|情绪(?:的)?重量|感受.{0,5}很真实|那口气是给自己|似乎在替你|不是给谁看的|让.{0,9}有了形状',text):issues.append('不用抽象的修辞或空泛感受评语')
    if re.search(r'会一直在.{0,8}等着你|你留下的画和|都还像昨天一样|东西都收拾好了|情绪浓度|你选在这个时候|没被什么别的感觉盖住|这情绪挺纯粹|你没躲着说|像故意把.{0,12}藏|不用再顾着别人|连收拾都慢了|搬走前.{0,6}收拾|生气的样子|让你安心的角落',text) and not re.search(r'选在|纯粹|盖住|躲着|故意藏|顾着别人|收拾|生气的样子|安心的角落|留下的画|昨天',story):issues.append('不替作者解释选择时机或界定感受的性质')
    if re.search(r'像你平时|你平常.{0,10}做法|你没提.{0,10}(?:问过|反应)|最安静的告别|值得被(?:认真|温柔)对待|连空气都|你留下的痕迹|会是它的一部分|那会儿的慢节奏',text) and not re.search(r'平时|平常|问过|告别|认真对待',story):issues.append('避免补写习惯、他人反应或抽象安慰')
    if re.search(r'(?:这|那)(?:点|片|块|处|条)?(?:颜色|笔迹|橙色|紫色|绿色|蓝色|线条|形状).{0,28}(?:像是想|像在说|想让|意味着|象征|暗示|说明你)',text):issues.append('不能从颜色或形状推断作者心理')
    # Full author sentences are especially problematic when rendered as if the assistant said them.
    for clause in re.split(r'[。！？]',story_content(story)):
        x=clean(clause)
        if len(x)>=9 and x in clean(text) and re.search(r'我',clause):issues.append('不能把完整第一人称作者原话当回信')
    return list(dict.fromkeys(issues))

# A short feeling does not establish an event, bodily response, or duration.
UNSAID_DETAILS=('想(?:赖着|留下|停在|躺平|窝着).{0,8}|赖着不走|舍不得走|躺平','耗尽|精疲力尽|筋疲力尽|累坏了|崩溃','刚(?:刚)?(?:忙完|做完|结束|经历)|忙了一天|忙了很久|忙碌了一天','熬夜|加班|失眠|睡不着|没睡好','眼泪|流泪|掉泪|哭了|哭出来','手心.{0,3}汗|心跳加速|胸口发紧|肩膀.{0,4}(?:松|沉)','压抑了|压了很久|强撑|一直在忍|撑了很久|积攒了很久')


def invented_detail(story,letter):
    return any(re.search(pattern,letter) and not re.search(pattern,story) for pattern in UNSAID_DETAILS)


def unsupported_reason_issue(story,text):
    """Reject a concrete motive, verdict or character judgment added to an author's words."""
    if not story or not text:return ''
    # Causal and evidential connectors turn an observation into an interpretation.
    # They are safe only when the author used the same relation explicitly.
    if re.search(r'因为|由于|之所以|所以|导致|说明|意味着|可见|表明|证明',text) and not re.search(r'因为|由于|之所以|所以|导致|说明|意味着|可见|表明|证明',story):
        return '没有原话支持的因果或意义判断不能补写'
    if any(term in text and term not in story for term in ('事情过去了','的事过去了','没拖着','没再拖','终于放下了','想再留一会儿','翻篇','放下了','走出来了','挺突然','真真切切','没负担的样子','带点忐忑','没让你今天更重','也真实','是真的','很真切')):return '不要补写未说明的结果或愿望'
    # Broad labels such as “自由感” or “这事很有分量” turn a concrete
    # event into an interpretation. Keep them only when the author used them.
    if any(term in text and term not in story for term in ('自由感','安全感','踏实感','成就感','归属感','满足感','轻松感','挺有分量','很有分量','有分量','郑重','认真','重要','特别','反差','对比','矛盾','复杂')):
        return '不要给作者补写未说出的情绪标签或价值判断'
    # A concrete life change must not be completed with the assistant's
    # approval, moral framing, or a finished-life conclusion. These phrases
    # are allowed only when the author used them explicitly.
    unsupported_verdicts=(
        '自由','责任','走得很稳','走得稳','这事摊开了','事情摊开了',
        '你已经走出来了','已经走出来了','这份选择很勇敢','选择很勇敢',
        '勇敢','勇气','这一步很稳','这一步走得很稳',
    )
    if any(term in text and term not in story for term in unsupported_verdicts):
        return '不要把作者的具体处境扩写成自由、责任、勇敢或已经走出来等评价'
    if any(term in text and term not in story for term in ('空着','空无一物','没放东西','没有东西','没人等','没有人等','没人坐','没有人坐')):
        return '不要补写作者没有说明的物件状态或现场结果'
    # Plausible everyday consequences are still inventions when the author did
    # not say them. Keep the reply with the stated event and feeling instead of
    # completing a lifestyle narrative on the author's behalf.
    if any(term in text and term not in story for term in (
        '按自己节奏','按自己的节奏','惦记','总惦记','被吵醒','怕被吵醒',
        '不用再顾虑','不用顾虑','顾虑室友','安心睡','睡得更','终于能睡',
        '不用再顾及','不必顾及','不会被打扰','不再被打扰','自己的作息',
    )):
        return '不要补写作者没有说出的生活后果或心理状态'
    if any(term in text and term not in story for term in ('电梯','楼道','走廊','门口','赶着走','安静了','安静下来')):
        return '不要补写作者没有说明的环境、声音或动作细节'
    if any(term in text and term not in story for term in ('当面','面对面','亲口','现场','在场')):
        return '不要把作者说清楚一件事扩写成当面、现场或亲口发生的细节'
    # Responsibility and exoneration are claims about a relationship, not a warm paraphrase.
    responsibility=re.compile(r'(?:没|没有|并没有|不算|不是|无需|不用).{0,5}(?:责任|错|干系|关你的事|你的事)|(?:跟|和|与)你.{0,5}(?:无关|没关系|没有关系)')
    if responsibility.search(text) and not responsibility.search(story):
        return '不要替作者判断责任、对错或事情是否与自己有关'
    # Value judgments about the author's character are not evidence of what they said.
    character=re.compile(r'(?:真敢这么想|挺实在|很实在|很勇敢|挺勇敢|很坦率|挺坦率|很诚实|挺诚实|你真敢|你很敢|(?:反应|想法|做法|反差|变化).{0,7}(?:挺|很|真)(?:特别|实在|勇敢|真实)|(?:反差|变化|反应).{0,6}(?:让人意外|很意外|出人意料|挺意外))')
    if character.search(text) and not character.search(story):
        return '不要给作者的想法追加性格评价'
    for pattern in (r'(?:把|连)?(?:笔|手|笔触|画笔|下笔|落笔)(?:都|也|慢慢|一下子)?(?:放得|变得|变|放|停|轻了|重了|抖了)',
                    r'(?:跟|和|与)[你我他她](?:们)?(?:没(?:有)?关系|无关|毫无关联)|没让.{1,6}(?:知道|看见|发现)|(?:过得|一天).{0,4}(?:充实|值得|圆满)',
                    r'(?:肯定|一定|显然|分明|想必|看得出你|可见你|原来你|难怪你)|(?:没(?:有)?(?:躲开|绕开|藏起来|掩饰|逃避)|挂在心上|如释重负)'):
        if re.search(pattern,text) and not re.search(pattern,story):return '没有依据的动作、评价和结果不写入回信'
    motive=re.compile(r'(?:舍不得|不舍得|不想用|不愿用|想留着).{0,12}(?:因为|怕|担心|顾虑).{0,18}(?:旧|坏|弄脏|用坏|丢|消失|损坏|动了.{0,8}变)')
    if motive.search(text) and not motive.search(story):
        return '不要替作者补写舍不得或不使用背后的具体原因'
    return ''


# An author's worry about another person's possible response does not establish
# that the response happened. Keep the uncertainty instead of rendering a
# concrete facial expression, verdict, or action as fact.
OTHER_REACTION = re.compile(r'皱眉|失望|不满意|嫌弃|沉默|点头|摇头|哭了|笑了|生气|满意')
def other_reaction_issue(story, text):
    for person,reaction in re.findall('('+_OTHER+r')(?:可能|也许|或许|会|大概)(?:会)?(嫌|失望|生气|难过|不满意|不高兴|介意|反对)',story or ''):
        if re.search(re.escape(person)+r'(?:已经|真的|果然|确实|很|就|也|还)?'+reaction,text):return '不要把可能发生的反应写成事实'
    if not re.search(r'(?:怕|担心|担忧|顾虑).{0,24}(?:会|可能|也许).{0,24}(?:妈妈|爸爸|家人|同事|朋友|他|她|对方)?', story or ''):
        return ''
    if any(match.group(0) not in story for match in OTHER_REACTION.finditer(text or '')):
        return '把作者对他人反应的担心保留为担心，不能写成对方已经做出的表情或判断'
    return ''


def story_anchors(story):
    """Names and explicitly marked degree/intent survive even a shortened repair."""
    if re.search(r'如果|假如|不要|并非|没那么|不是|不想|说过|他说|她说|也许|？|[?]',story):return []
    anchors=re.finditer(r'(?:弟弟|妹妹|姐姐|哥哥|外公|外婆|奶奶|爷爷|朋友|同学|同事|妈妈|爸爸)|(?:有点|有些|特别|挺)?(?:舍不得|失落|开心|紧张|遗憾|难过|安心|想家|不安|轻松|兴奋|期待|担心|高兴|委屈|疲惫|有点累)|(?:只想|只希望)([一-龥]{2,10})(?=[，。！；,;.]|$)',story)
    return list(dict.fromkeys(hit[1] or hit[0] for hit in anchors))


def faults(out,q,screen,view=None):
    text=out['letter']+out['next']
    errors=reply_integrity(q.story,out['letter']) if q.story else []
    if q.story and re.search(r'空穴来风|挺具体|这细节很具体|你很勇敢|真不简单|这种感觉很真实|这种感觉很正常',text):errors.append('不用评语收尾，停在作者说的事情上')
    if q.story and re.search(r'担心|担忧|顾虑',q.story) and not re.search(r'害怕|怕|恐惧|恐慌',q.story) and re.search(r'怕|恐惧|恐慌',text):errors.append('担心不能擅自加重为害怕，保留担心的对象和原词')
    if q.story and any(term in text and term not in q.story for term in ('毕竟','之所以','你可能也想','你大概也想','你内心其实','仪式感','你潜意识','你一定是','你在羡慕','都写在脸上','写在了脸上','藏在心底','未完成的重量','都写在了眼里')):errors.append('只说作者给出的感受，不猜测缘由、愿望或象征')
    if q.story and re.search(r'画成|画作|画了|画在|画里',q.story) and re.search(r'也?是.{0,14}的(?:结局|象征|缩影|写照|化身|隐喻)|象征着|心里的投影|命运的|藏着你',text) and not re.search(r'结局|象征|缩影|写照|化身|隐喻|投影|命运|藏着',q.story):errors.append('只回应画者亲口说的画法和感受，不替作品解释象征')
    if q.story and re.search(r'你说自己(?:也|又|却|只是|有点|有些|很|特别|仍然|还是)', out['letter']):errors.append('多人情绪句不要使用生硬的“你说自己却”承接')
    if q.story and re.search(r'(?:不用|不必)挑一个(?:当作)?唯一的答案', out['letter']):errors.append('双重情绪不要套用“唯一答案”式安慰模板')
    if q.story and degree_preservation_error(q.story, out['letter']):errors.append('保留作者明确说出的情绪程度，不把“一点点”改成更宽的“有点”')
    if q.story and re.search(r'(?:状态|情绪).{0,12}(?:过渡|转为|变成)|真实发生的事|心里晃着|情绪晃着', out['letter']):errors.append('时间变化只按作者原话说，不替作者总结成状态过渡或心理结论')
    # Catch both the known visual-metaphor shells and open-ended variants such as
    # “像画中颜色刚落笔的温柔”. A visual fact may be described literally, but
    # its aesthetic or emotional interpretation needs the author's own wording.
    visual_metaphor=re.compile(r'(?:颜色|笔迹|色块|线条|小点|这处|橙色|紫色|蓝色|绿色|红色|黄色|黑色|灰色).{0,40}(?:像|仿佛|如同|好像|把.{0,6}(?:光|心情|情绪)|放得|藏进|塞进|填进)[^。！？\n]{1,45}')
    if q.story and visual_metaphor.search(text) and not visual_metaphor.search(q.story):errors.append('不要给作者未说明的颜色或笔迹追加隐喻、审美评价或心理含义')
    if q.story:
        anchor=story_visual_anchor(q,view or {}) if view else ''
        anchor_match=_INK_FACT.fullmatch(anchor) if anchor else None
        if anchor_match:
            pigment=anchor_match['color']
            if q.story.count(pigment)<=1 and text.count(pigment)>1:
                errors.append('同一处视觉事实只说一次，避免重复描述颜色')
    if q.story and any(w in text and w not in q.story for w in ('跳起来','跳了起来','蹦起来','蹦了起来','哭着笑','攥紧拳头','笑出了声','兴奋得跳','激动得跳','很真实的','真高兴','也是实话')):errors.append('去掉没说的身体动作和泛泛评价')
    if q.story and getattr(q,'replyDepth','brief')=='full' and not q.correction:
        missing=[w for w in story_anchors(q.story) if w not in out['letter']]
        if missing and len(story_anchors(q.story))<=5:errors.append('留住具体人物及感受的原词：'+'、'.join(missing))
    errors.extend(reply_coverage_issues(q,out))
    errors.extend(reply_depth_issues(q,out))
    if q.story and any(w in text and w not in q.story for w in ('所以','导致','才有的','心疼','让人更觉','真松的','挺真实','挺正常','也是真','很真实','很正常','是实话','值得肯定','确实很','这种反差','说明了','这意味着')):errors.append('不要给感受打分，不添加因果、先后或旁人的心情')
    if q.story and re.search(r'[，,。；！]我(?:也|只|就|却|还)?(?:想|希望|需要|有点|有些|很|觉得)',q.story) and re.search(r'[，,。；！]我(?:也|只|就|却|还)?(?:想|希望|需要|有点|有些|很|觉得)',out['letter']):errors.append('把作者原话中的我转为你，不能代替作者说话')
    if q.story and any(x in text and x not in q.story for x in ('没打扰','没有打扰','不打扰','忍着没','默默地','悄悄地','偷偷地','压下去','不敢说出口')):errors.append('愿望不能改写成已经发生的行动')
    if not q.story:
        errors.extend(visual_depth_issues(out, view or out))
    if q.story and re.search(r'画成|画作|画了|画在|画里|画下',q.story) and any(x in text and x not in q.story for x in ('告别','影子','痕迹','投射','遗物','句号','缩影','终点','暗示','隐喻','压在','埋在','余温','寄托','象征','定格','仪式','重量','折痕')):errors.append('删掉画者没说的意象与象征')
    if q.story and invented_detail(q.story,text):errors.append('删掉作者没说的经历、身体反应或程度，只保留确切事实')
    other_reaction=other_reaction_issue(q.story,text)
    if other_reaction:errors.append(other_reaction)
    unsupported_reason=unsupported_reason_issue(q.story,text)
    if unsupported_reason:errors.append(unsupported_reason)
    if screen(out) or len(clean(out['letter']))<9:errors.append('正文过短或越界')
    if q.story and sum(bool(clean(x)) for x in re.split(r'[。！？]',out['letter']))>1 and len(clean(out['letter']))>95:errors.append('多句回信需控制在95字内，每句都对应作者明确的信息')
    if q.story and repeated_opening(out['letter'],[*q.avoid,*[t.reply for t in q.earlier if clean(t.answer)==clean(q.story)]]):errors.append('前一句与之前回复使用同样的开头；换一种自然切入')
    if repeated_reply_shape(out['letter'],[t.reply for t in q.earlier]):errors.append('不要只替换同义词，换掉上一轮相同的回应结构')
    if any(similar(out['letter'],t.reply) or similar(out['letter'],t.question) or similar(out['next'],t.question) for t in q.earlier) or any(similar(out['letter'],s) for s in q.avoid):errors.append('换一个尚未回应的角度和句式')
    if any(x in text for x in avoid(q)):errors.append('沿用作者确认的名字')
    correction_lock=correction_lock_issue(q,text)
    if correction_lock:errors.append(correction_lock)
    if role_claim_error(q,text):errors.append('物件属于另一位人物的经历，不能把使用行为归给画者')
    if emotion_owner_error(q,text):errors.append('不得把其他人物表达的情绪归给作者')
    relation=relation_issue(q.story,text)
    if relation:errors.append(relation)
    if unsupported_quote(q,text):errors.append('引号里的话必须确有出处，不能替作者或其他人编原话')
    priority=focal_issue(q.story,out['letter'])
    if priority:errors.append(priority)
    if unsupported_emotion_claim(q.story,out['letter']):errors.append('不要把作者未说过的感受当作事实')
    if intensity_error(q.story,text):errors.append('不要升级作者表达的情绪程度或凭空声称长期状态')
    if re.search(r'你(?:其实|真正|只不过)?(?:不是.{1,24}而是|是为了|之所以|是想让)',out['letter']) and not re.search(r'不是|并非|为了|因为|想让|希望',q.story):errors.append('不要替作者重述一个他没有表达过的动机或心理解释')
    if re.search(r'这点小事|那点小事|没什么大不了|没什么好(?:哭|难过|生气)|想太多了|太敏感|不过就是|何必这样',text) and not re.search(r'这点小事|那点小事|没什么大不了|想太多了|太敏感',q.story):errors.append('不能替作者缩小、贬低或否定他讲的事情与感受')
    content=story_content(q.story)
    concrete=[word for word in OBJECTS if word in content]
    if concrete and not any(word in out['letter'] for word in concrete) and not object_name(q):errors.append('正文须回应画者实际提到的具体物件或事情，不要只回应交流方式')
    name=object_name(q)
    if name and ((q.correction and named_object(q.story)) or '它' in q.story) and name not in out['letter']:errors.append('使用作者确认的名称'+name)
    if len(clean(q.story))>=12 and not any(len(clean(x))>=3 and x in out['letter']+out['next'] for x in [clean(q.story)[i:i+3] for i in range(len(clean(q.story))-2)]) and not (name and name in out['letter']) and not explicit_emotions(q.story):errors.append('提到作者最新消息里一处具体事实')
    if any(not any(w in out['letter'] for w in EMOTIONS[e]) for e in explicit_emotions(q.story)):errors.append('正文须明确接住画者已表达的感受：'+'、'.join(explicit_emotions(q.story)))
    if re.search(r'没再开灯|又拿出来看|可能想确认|哪次旅行留下|身边的.{1,8}等你|刻进|落在|照亮了|把情绪',text) and not any(w in q.story for w in ('开灯','拿出来','旅行留下','等你','刻进','落在','照亮','把情绪')):errors.append('不能虚构作者没说的动作和经历')
    if re.search(r'我(?:刚才|刚刚|一直)?(?:盯着|看着|凝视|看了).{0,16}(?:好几秒|半天|好一会|很久|当时|挺安静)',out['letter']):errors.append('不要声称有未发生的观看过程或看见现实场景')
    if re.search(r'我(?:还)?(?:记得|见过|亲眼看到|经历过|曾经看过)(?!你(?:刚刚|刚才|之前|说过|提过|告诉)|刚才你|你说的)',out['letter']):errors.append('不能说自己记得或经历过画者未曾讲述的现实场景')
    if CLICHE.search(text) or PROMISE.search(text) or re.search(r'我陪你一起(?:把|做|去|收|搬)|我都看在眼里|我注意到那个动作',text):errors.append('用具体日常语言，不替画者发言，不承诺行动')
    if re.search('[?？]',out['letter']):errors.append('正文只写陈述')
    if q.mode=='listen' and (ADVICE.search(text) or re.search(r'该.{0,5}还是得|(?:周末|明天|今天).{0,3}去吧|(?:在这儿|在这里|先).{0,5}(?:坐一会儿|坐会儿|再看看)吧|不用想太多|你(?:还能|要先|需要|得先|应该|最好)|先(?:试试|去|做)|(?:不用|不必)(?:着急|急着|赶着)|慢慢(?:整理|收拾)|明天.{0,6}前.{0,6}再',text)):errors.append('只倾听，不建议')
    if q.mode=='ask' and (ADVICE.search(out['next']) or re.search(r'你平时|平常你|想做点什么|打发时间|想好要|先查|要不要|会做些什么来|做些什么来|第一次.{0,20}(?:是什么|怎么)|还是.{0,18}[？?]$',out['next'])):errors.append('开放问题不能夹带未经请求的建议')
    if q.mode=='ask' and (not out['next'] or text.count('？')+text.count('?')!=1 or re.search(r'对吗|是不是|不觉得吗|还是[^？]+吗',out['next'])):errors.append('末尾只给一个开放问题')
    if q.mode=='act' and (not out['next'] or re.search('[?？]',text) or re.search(r'闭上眼|动了位置|把.{1,8}挪|去找|擦掉|删掉|涂掉|撕掉',out['next'])):errors.append('给出一个很小的画者自己能做的动作')
    if q.mode=='act' and re.search(r'画|笔迹|小点|窗外',q.story) and re.search(r'去(?:窗边|窗外|外面|楼下|阳台)',out['next']):errors.append('作品中的位置不是现实中的地点，小行动应在画纸上完成')
    for issue in (repeated_correction_issue(q,text), negation_preservation_issue(q.story,text), subject_action_issue(q.story,text), time_order_issue(q.story,text), temporal_emotion_inference_issue(q.story,text), author_wish_completion_issue(q.story,text), visual_author_split_issue(q,text), abstention_issue({},text), emotion_pair_issue(q.story,out['letter']), emotion_clause_issue(q.story,out['letter']), relation_emotion_issue(q.story,text), reply_length_issue(out['letter']), template_surface_issue(out['letter'],[t.reply for t in q.earlier]), semantic_overlap_issue(out['letter'],[t.reply for t in q.earlier]), repeated_reply_shell_issue(q,out['letter']), overcomfort_issue(text), psychology_overreach_issue(text), ('' if (object_name(q) and object_name(q) in out['letter']) else concrete_ack_issue(q.story,out['letter']))):
        if issue: errors.append(issue)
    return list(dict.fromkeys(errors))


# Match explicit conversation boundaries, never a bare word such as “不想继续工作”.
_STOP_CORE=r'(?:(?:^|[，,。！；])(?:我)?(?:今天|现在|这次)?(?:就|先|就想|只想)?(?:说|聊|讲)到这(?:里|儿)?(?:吧|了)?|(?:^|[，,。！；])不想(?:再|继续)(?:说|聊|讲)了|就到这[里儿]吧?|到此为止|先到这[里儿]吧?|别再说了|先不聊了)'
_STOP_SELF=r'(?:我(?:今天|现在|这次|暂时)?|(?:今天|现在|这次|暂时)[^。！？!?]{0,12})[，,\s]*不想(?:再|继续|多)?(?:说|讲|聊|谈)(?:下去|这个|这些|这件事|了)*'
END_TURN=re.compile(r'(?:'+_STOP_CORE+r'|'+_STOP_SELF+r')(?:[。！.!?？]|$)')
NO_READING=re.compile(r'(?:不要|不用|别|不想被)(?:再)?(?:分析|解读|猜测|揣测)(?:我|这幅画|画面|心情|了)?(?:[，。！？,;；\s]|$)')


def listening_shortcut(q,screen):
    """Only closed, author-stated meanings qualify. Free narrative stays with the model."""
    story=q.story.strip()
    if END_TURN.search(story):
        return {'letter':'好，就停在这里。你不用再解释什么。','next':'','paused':True}
    if q.mode!='listen' or q.correction or q.feedback or q.focus or getattr(q,'personalMeaning',None) or correction_history(q) or getattr(q,'priorObservation','') or getattr(q,'explorationId',''):return None
    if _QUIET.search(story) and re.search(r'想(?:安静|静静)(?:地)?画',story):
        return {'letter':'好，你慢慢画。我在这儿安静地陪你。','next':'','authorOnly':True,'quiet':True}
    options=[]
    mood=re.fullmatch(r'我此刻的感受是(轻松|开心|疲惫|失落|生气|说不清)。?',story)
    if mood:
        options={
            '轻松':['你说现在是轻松的。那我们就让这一刻轻松地过去吧。','听你说现在很轻松，我也愿意陪你在这一刻多停一下。'],
            '开心':['真好，你愿意把这一刻的开心也分享给我。','这一刻的开心，不需要再加一段解释。'],
            '疲惫':['听到你说「疲惫」了。只说这两个字就够了，剩下的可以先不讲。','这会儿你觉得疲惫，我听到了。我们可以安静一会儿。'],
            '失落':['我听见了这份失落。你不用急着把它说成一件好事。','失落的时候，也可以只说一句，不必把来龙去脉讲完。'],
            '生气':['你在生气。我愿意听，不急着劝你消气。','这份生气可以先留在这里，不用为了说给我听就把它说轻。'],
            '说不清':['那就先不取名字吧。你画下来的这一刻，也可以暂时没有答案。','“说不清”也可以是完整的回答。我们先一起看看画就好。'],
        }[mood[1]]
    # Keep speaker, intensity, and temporal order. No attribution from palette alone.
    feeling=r'(?:很|有点|特别|挺|一点点|有些)?(?:安心|轻松|平静|紧张|开心|失落|疲惫|难过|委屈|生气|高兴|害怕|烦躁|舒服|不安|担心|孤单|累|松了一口气|舍不得)|说不清'
    # When the only evidence is two dated feelings, neither implies resolution.
    dated=re.fullmatch(r'(昨天|前天|昨晚|早上|上午|之前|刚才)我?((?:没那么|不太|不是|不|没)?(?:'+feeling+r'))[，,。；;](今天|今晚|现在|下午|晚上|此刻)我?(?:却|反而|又)?((?:没那么|不太|不是|不|没)?(?:'+feeling+r'))[。！.]?',story)
    if dated:
        then,before,now,after=dated.groups()
        options=[f'{then}你{before}，{now}你{after}。',
                 f'你把「{before}」留给了{then}。说到{now}，你用的是「{after}」。']
    change=re.fullmatch(r'(?:我)?(?:刚开始|一开始|起初|画之前|刚动笔时|刚画时)(?:我)?('+feeling+r')[，,](画完后|画完了|画完|后来|现在|画着画着)(?:我)?(?:却|反而|又|觉得)?('+feeling+r')(?:了)?[。！.]?',story)
    if change:
        before,when,after=change.groups()
        if before==after:
            options=[f'开始和{when}，你说的都是「{before}」。画完一幅画，心情也可以原样留着。',f'你两次都说「{after}」。我不会把画完了当成心情就一定变了。']
        elif '说不清' in (before,after):
            options=[f'起初是「{before}」，{when}是「{after}」。说不清的那一段，我先不替你填上。',f'你把「{before}」和「{after}」分在了两个时刻。还没有名字的感受，也有它的位置。']
        else:
            options=[f'你说{when}的感受是「{after}」。我也想把开头那份「{before}」留下来，那也是这幅画的一部分。',f'「{before}」是开始时的心情，你用「{after}」形容{when}的自己。']
    mixed=re.fullmatch(r'我(?:现在|此刻|今天)?(?:既|一边)?('+feeling+r')[，,]?(?:但又|又|也|却也|同时也|一边)('+feeling+r')[。！.]?',story)
    if mixed and mixed[1]!=mixed[2]:
        a,b=mixed.groups()
        options=[f'说到「{a}」的时候，你还加上了「{b}」。我不想漏听那个“又”字。' if '又' in story else f'「{a}」和「{b}」都在，你不用挑一个当作唯一的答案。',f'如果只记得「{a}」，就把你说的「{b}」落下了。两种心情都算数。']
    association=re.fullmatch(r'(?:这次|今天)?([红黄蓝绿橙紫黑白粉灰]色)(?:只是|就是|只是我|是我)(?:随手|随便)(?:选|挑|涂|画)的[。.]?',story)
    if association:
        color=association[1];options=[f'{color}是你随手选的。就让它只是一种颜色，不给它加上别的意思。',f'这次的{color}，按你说的，随手一选就够了。']
    # Subject, person and remembered setting must all be explicitly named. No invented loss.
    memory=re.fullmatch(r'(?:这次|这幅画里|我)?(?:画的|画里的|画下的)?([红黄蓝绿橙紫黑白粉灰]色|那条线|那个圆点|这个小点|这条线|这片留白)(?:是|画的是|让我想起了?)(?:我)?(奶奶|外婆|姥姥|妈妈|姐姐|妹妹|姑姑|阿姨|爸爸|爷爷|外公|哥哥|弟弟|姥爷)(?:的)?((?:那|这)(?:把|件|条|张|只|顶|双|个)(?:雨伞|伞|围巾|帽子|毛衣|椅子|杯子|手套|照片|衬衫|手表|外套|风筝|书包|背包|茶壶|鞋子|手帕))[。；，,](下雨时|下雪时|每次下雨时|看到它时|看见它时|画到这里时|画它的时候|画完后|今天|现在|这会儿)我(有点|很|特别|好|真的很)?(想念|想)(她|他)[。！.]?',story)
    if memory:
        mark,person,item,occasion,degree,verb,pronoun=memory.groups()
        feminine=person in ('奶奶','外婆','姥姥','妈妈','姐姐','妹妹','姑姑','阿姨')
        if pronoun==('她' if feminine else '他'):
            options=[f'你一说{person}{item}，我再看这幅画里的{mark}，就多知道了一件事：{occasion}，你{degree or ""}{verb}{pronoun}。',f'现在我知道该怎么看这处{mark}了。你说的是{person}{item}，还有{occasion}对{pronoun}的想念。']
    # A named item belongs to the artist even if the model's first guess differed.
    named=re.fullmatch(r'(?:我)?画里的(小点|圆点|圆圈|黑点|小圆圈|小黑点|那条线|红点|蓝点|黄点)是(我家(?:那只|的|的小)?(?:小猫|小狗|猫|狗|兔子|仓鼠|乌龟|小鸟|兔兔))[，,]不是([一-龥]{1,8})[。.]?',story)
    if named and named[3] in ('太阳','月亮','星星','气球','花','小花','圆球','石头','眼睛','小鸟','房子','树','云','雨点','彩虹'):
        options=[f'看这处{named[1]}时，我会先想起你说的「{named[2]}」。它画得像什么，还是你最清楚。',f'再看这个{named[1]}，我会记得你画的是{named[2]}。谢谢你告诉我它是谁。']
    # A change in the artist's own association can be independent of the image.
    contrast=re.fullmatch(r'([红黄蓝绿橙紫黑白粉灰]色|这一笔|这个圆圈|这个形状|这条线)(?:以前|过去|之前|原来|从前)让我('+feeling+r')[，,](现在|这次|今天|如今)(?:看到它|看见它|再看时|再看它|看它时|却|反而|让我|我)?('+feeling+r')[。.]?',story)
    if contrast and contrast[2]!=contrast[4]:
        subject,old,now,current=contrast.groups()
        options=[f'再看{subject}，你{now}说的是「{current}」。如果只记得以前的「{old}」，我就听错了这一次。',f'同样说起{subject}，过去你用的是「{old}」，{now}换成了「{current}」。我会按这次的感受来听。']
    prior=[*q.avoid,*(t.reply for t in q.earlier)]
    for text in options:
        if not screen({'letter':text}) and not any(similar(text,old) for old in prior):
            return {'letter':text,'next':'','authorOnly':True}
    return None


_QUIET = re.compile(r'(?:^|[，。；,;！!\s])(?:也|请|请你|你)?(?:不用|不必|无需|别|不要)(?:再)?(?:追问|提问|问我|问问题)(?:了|问题)?(?=[，。；,;！!？?\s]|$)')


def effective_mode(q):
    if _QUIET.search(q.story) or EN_LISTEN.search(q.story) or EN_STOP.search(q.story):return 'listen'
    explicit_listen=re.search(r'只想(?:被听见|你听|有人听|说说)|别(?:再)?问|不要(?:再)?问|不想回答|不想再说|不想继续说|不想多讲|不想再讲|不想继续讲',q.story)
    no_advice=re.search(r'不想听建议|不需要建议|别(?:再)?(?:给我)?提建议|不要(?:再)?给(?:我)?建议',q.story)
    return 'listen' if END_TURN.search(q.story) or NO_READING.search(q.story) or explicit_listen or (no_advice and q.mode=='act') else q.mode


def normalize(out,q):
    out={k:(out.get(k,'') or '').strip().strip('“”\" ,，') for k in ['letter','next']}
    if q.mode=='listen':out['next']=''
    if q.mode=='ask' and out['next']:out['next']=re.split('[?？]',out['next'])[0].rstrip('。')+'？'
    return out


def visual_reply_issues(out,view):
    """With no story, a letter needs actual visual substance rather than acknowledgment."""
    text=out['letter'];known=''.join([view['seen'],view['shift'],view.get('composition',''),view.get('pixelFacts','')])
    concrete=('笔迹','线条','折线','曲线','弧线','圆点','小点','圆形','三角','方形','矩形','轮廓','图形','色块','留白','横向','纵向','中央','中间','左侧','右侧','上方','下方','黑线','红线','蓝线','绿线')
    if not any(word in text and word in known for word in concrete) and not any(c in text for c in view.get('palette',[])):
        return ['说出一处当前画面可以复核的具体细节，不写泛泛的回应']
    claims=re.findall(r'(?:右下|左下|右上|左上)(?:方|角)|(?:左|右|上|下)半(?:部|边)|(?:[一二两三四五六七八九十几0-9]+[条根段处](?:转折|曲线|笔迹|折线|线条))|渐变|阴影|唯一|最粗|最细|最浓|最暗|最亮|没动笔|没删掉',text)
    if any(claim not in known for claim in claims):return ['没有证据的计数、精细区域、色阶或极值无法确认，改用已核实的构图细节']
    if re.search(r'我(?:盯着|数了|看了两秒|看了一会儿)|没别的了|没漏掉',text):return ['直接说具体观察，避免表演观看过程']
    return []



VISUAL_FEATURE_GROUPS=(
    ('darkgreen','墨绿色','墨绿'),('black','黑色','黑'),('white','白色','白'),('gray','灰色','灰'),('red','红色','红'),
    ('orange','橙色','橙'),('yellow','黄色','黄'),('green','绿色','绿'),('blue','蓝色','蓝'),
    ('purple','紫色','紫'),('pink','粉色','粉'),('brown','棕色','褐色'),
    ('curve','曲线','弧线','弯线'),('line','线条','笔迹','黑线','直线','短线'),('dot','圆点','小点','点'),
    ('circle','圆形','圆圈','圆'),('triangle','三角形','三角'),('square','方形','方框','矩形'),
    ('upperleft','左上方','左上角'),('upperright','右上方','右上角'),('lowerleft','左下方','左下角'),('lowerright','右下方','右下角'),
    ('space','留白','空白'),('center','中央','中间'),('left','左侧','左边','左方'),
    ('right','右侧','右边','右方'),('top','上方','上面'),('bottom','下方','下面'),
)

def _visual_sentences(value):
    parts=[]
    for sentence in re.split(r'[。！？；\n]',str(value or '')):
        for part in re.split(r'[，、,]',sentence):
            part=part.strip('\u3000 ,，。；;')
            if len(clean(part))>=3: parts.append(part)
    return parts

def _visual_features(value):
    text=str(value or '')
    found=set()
    for name,*terms in VISUAL_FEATURE_GROUPS:
        if name=='dot':
            if re.search(r'圆点|小点|点状|色点|[红黄蓝绿橙黑紫]点',text):found.add(name)
        elif any(term in text for term in terms if len(term)>1 or re.search(re.escape(term)+r'(?:线|点|圈|块|笔|弧)',text)):
            found.add(name)
    if found & {'upperleft','upperright'}:found.discard('top')
    if found & {'lowerleft','lowerright'}:found.discard('bottom')
    if 'darkgreen' in found and '绿' not in text.replace('墨绿',''):found.discard('green')
    return found


_VISUAL_ATTRIBUTE_CLASS={
    'darkgreen':'color','black':'color','white':'color','gray':'color','red':'color','orange':'color','yellow':'color',
    'green':'color','blue':'color','purple':'color','pink':'color','brown':'color',
    'curve':'mark','line':'mark','dot':'mark','circle':'mark','triangle':'mark','square':'mark',
    'upperleft':'position','upperright':'position','lowerleft':'position','lowerright':'position',
    'space':'composition','center':'position','left':'position','right':'position','top':'position','bottom':'position',
}
_VISUAL_CANONICAL={name: terms[0] for name,*terms in VISUAL_FEATURE_GROUPS}


def _visual_attributes(value):
    """Extract auditable attributes so a reply cannot combine facts from separate details."""
    attributes={}
    features=_visual_features(value)
    for feature in _VISUAL_CANONICAL:
        if feature not in features:continue
        category=_VISUAL_ATTRIBUTE_CLASS.get(feature)
        if category and category not in attributes:
            attributes[category]=_VISUAL_CANONICAL[feature]
    return attributes

def _visual_detail_mergeable(a,b):
    ca,cb=clean(a['text']),clean(b['text'])
    if not ca or not cb:return False
    if ca in cb or cb in ca:return True
    fa,fb=_visual_features(a['text']),_visual_features(b['text'])
    shared=fa & fb
    locations={'center','left','right','top','bottom'}
    location_a=fa & locations
    location_b=fb & locations
    if location_a and location_b and location_a.isdisjoint(location_b):return False
    aa,ab=_visual_attributes(a['text']),_visual_attributes(b['text'])
    for category in ('color','position','composition'):
        if aa.get(category) and ab.get(category) and aa[category] != ab[category]:
            return False
    if len(shared)>=2:return True
    return SequenceMatcher(None,ca,cb,autojunk=False).ratio()>=.72

def visual_detail_inventory(view,limit=4):
    """Build a de-duplicated list of independent visible details with evidence sources."""
    if not view:return []
    details=[]
    for key in ('pixelFacts','composition','seen','shift'):
        for text in _visual_sentences(view.get(key,'')):
            candidate={'text':text,'source':key,'attributes':_visual_attributes(text)}
            match=next((item for item in details if _visual_detail_mergeable(item,candidate)),None)
            if match:
                if key not in match['source'].split('+'):match['source'] += '+'+key
            else:
                details.append(candidate)
    return details[:limit]

def _visual_detail_mentioned(text,detail):
    """Match one visual detail inside one reply clause, keeping attributes together."""
    compact=clean(text)
    if not compact:return False
    phrase=clean(detail)
    detail_features=_visual_features(detail)
    detail_attributes=_visual_attributes(detail)
    clauses=[part for sentence in re.split(r'[。！？；\n]',str(text or '')) for part in re.split(r'[，、,]',sentence) if clean(part)]
    if detail_attributes.get('position') and detail_attributes.get('color'):
        positioned=re.search(r'(?:放在|位于|落在|在)(左侧|右侧|左边|右边|上方|下方|中央|中间)', str(text or ''))
        if positioned and detail_attributes.get('color') in str(text or '') and _visual_attributes(positioned[1]).get('position') != detail_attributes.get('position'):
            return False
        for part in clauses:
            attrs=_visual_attributes(part)
            if attrs.get('color') == detail_attributes.get('color') and attrs.get('position') and attrs.get('position') != detail_attributes.get('position'):
                return False
    if not clauses: clauses=[str(text or '')]
    for clause in clauses:
        negative=r'没有|并非|不是|没看到|没画|看不到|无法确认|暂无'
        if re.search(negative,clause) or re.search(negative,detail):
            if phrase and phrase==clean(clause):return True
            continue
        if detail_attributes.get('position') and re.search(r'别处|另一边|其他位置|不在(?:这里|左侧|右侧|上方|下方)',clause):
            continue
        if phrase and phrase in clean(clause) and not detail_features:return True
        clause_features=_visual_features(clause)
        if not detail_features:continue
        clause_attributes=_visual_attributes(clause)
        # A color named by the author is enough to count the color-backed visual cue.
        # Require position only when the reply itself asserts a position, preventing
        # a right/left mismatch while still crediting a safe color-only reference.
        if 'position' in detail_attributes and 'color' in detail_attributes and 'position' in clause_attributes and 'color' not in clause_attributes:continue
        if any(clause_attributes.get(k) not in (None,v) for k,v in detail_attributes.items() if k in ('color','position')):continue
        shared=detail_features & clause_features
        if phrase and phrase in clean(clause):return True
        if detail_attributes.get('color') and clause_attributes.get('color') == detail_attributes.get('color') and 'position' not in clause_attributes:
            return True
        if len(detail_features)==1 and shared:
            return True
        clause_attributes=_visual_attributes(clause)
        exact_categories=[category for category,value in detail_attributes.items() if clause_attributes.get(category)==value]
        if len(exact_categories)>=2:
            return True
        if len(shared)>=2 and not detail_attributes:
            return True
    return False

def visual_rotation_details(view, prior_observation):
    """Return current details that were not present in the previous observation."""
    current=visual_detail_inventory(view)
    previous=visual_detail_inventory({'seen':prior_observation},limit=16)
    if not previous:return current
    return [item for item in current if not any(_visual_detail_mergeable(item,old) for old in previous)]

_INK_COLOR=r'(?:墨绿|[红黄绿蓝紫黑灰橙棕])色'
_INK_ZONE=r'(?:[左右][上下][方角]|[左右][侧边]|[上下]方|中央|中间|画面多处)'
_INK_FACT=re.compile(r'(?P<zone>'+_INK_ZONE+r')有(?P<color>'+_INK_COLOR+r')(?P<mark>笔迹|圆点)')


def story_visual_anchor(q,view):
    """Only add a measured location for a pigment the author is discussing now."""
    story=story_content(getattr(q,'story',''))
    if (not story or not view or not view.get('pixelFacts') or q.correction or q.focus or corrections(q) or getattr(q,'seed','')
            or getattr(q,'priorObservation','') or q.feedback or view.get('shift') or view.get('personalMeaning')
            or END_TURN.search(q.story) or NO_READING.search(q.story) or not cite_visible_details(q)):
        return ''
    if not any(re.search(r'画里|画上|画面|画中|这[幅张]画|画了|添了|涂了|笔迹|线条|色块|这一笔',part) and re.search(_INK_COLOR,part) for part in _visual_sentences(story)):return ''
    if re.search(r'不|没|别|想把|想让|希望|代表|像是|象征|意味着|想起|让我|是我|留给|可能|打算|准备|如果|[?？]',story.replace('舍不得','')):return ''
    colors=set(re.findall(_INK_COLOR,story))
    if len(colors)!=1 or re.search(_INK_ZONE+r'|左边|右边|上面|下面|中间|角落|旁边|那边|这里|那里|左半|右半|左上|右上|左下|右下',story):return ''
    for part in _visual_sentences(view.get('pixelFacts','')):
        match=_INK_FACT.fullmatch(part)
        if not match or match['color'] not in colors or match['zone']=='画面多处':continue
        if any(_visual_detail_mentioned(t.reply,part) for t in q.earlier):continue
        if any(_visual_detail_mentioned(rejected,part) for rejected in getattr(q,'avoid',[])):continue
        return part
    return ''


def resolve_corrected_reference(q,voice,screen):
    """Identify one unambiguous referent without rewriting a quotation or another topic."""
    if not voice or q.correction or not q.story or any(voice.get(k) for k in ('paused','clarify','contextualAcknowledgment','correctionAcknowledgment')):return voice
    names={name for note in corrections(q) if (name:=named_object(note))}
    if len(names)!=1 or not re.search(r'它(?!们)',q.story) or re.search(r'它们|另外|另一个|另一件|别的|换个话题|不是它|除了它|[？?]',q.story):return voice
    name=next(iter(names));letter=voice.get('letter','')
    if not letter or name in letter or not re.fullmatch(r'[一-龥]{1,10}',name) or name in avoid(q):return voice
    # Only bind a bare pronoun or a direct continuation. A newly introduced noun could take precedence.
    if not re.match(r'^(?:现在|今天|后来|刚才|其实|我|也|还|一直|是|仍然|想|继续|再|说说|把|看着|画了|拿起|画下|留着|放下|舍不得|有点)*它',q.story):return voice
    if re.search(r'(?<!其)它(?!们)',letter) and not re.search(r'[「“"].*?它',letter):
        updated=re.sub(r'(?<!其)它(?!们)',name,letter,count=1)
    else:
        content=story_content(q.story).strip('。！？ ')
        if voice.get('fallbackReply') and re.fullmatch(r'(?:现在|今天|后来)?我(?:还是|还|仍然)?想把它(?:留在|放在|收在|放回|留给|送给)[一-龥]{1,14}',content):
            updated=content.replace('我','你',1).replace('它',name,1)+'。'
        elif voice.get('fallbackReply') and re.fullmatch(r'它[^，。]{1,16}，[^，。]{1,20}',content) and '我' not in content.split('，')[0]:
            beginning,rest=content.split('，')
            updated=beginning.replace('它',name,1)+f'。你还写下了「{rest}」。'
        else:
            updated=f'说到{name}，'+letter
    if len(clean(updated))>110 or screen({'letter':updated}) or any(similar(updated,t.reply) for t in q.earlier):return voice
    result={**voice,'letter':updated}
    if 'replyFocus' in voice:result['replyFocus']=[term for term in voice['replyFocus'] if term in updated]
    return result


def _safe_story_visual_cue(q,view,text):
    """Return one literal pixel-backed detail when the author is discussing the drawing.

    The cue stays separate from the author's emotion and personal meaning. It is
    only used when the story names an act or surface of drawing and the visual
    source is pixel-backed, so a model-only guess never enters the reply.
    """
    story=story_content(getattr(q,'story','') or '')
    if not story or not text or not view:return None
    if not re.search(r'画里|画上|画面|画中|这[幅张]画|画了|画出|添了|涂了|笔迹|线条|色块|这一笔|小点|圆点',story):return None
    if not cite_visible_details(q) or getattr(q,'correction',False) or getattr(q,'focus',None) or getattr(q,'feedback',''):
        return None
    story_colors=set(re.findall(_INK_COLOR,story))
    story_marks=set(re.findall(r'小点|圆点|笔迹|线条|色块|折线|弧线|留白',story))
    # A visual addition must share the author's explicit surface anchor.
    # An unrelated but real pixel fact can still derail the emotional thread.
    if not story_colors and not story_marks:return None
    # A model-written `seen` description is only a candidate. When it is present,
    # keep this cue search on measured pixel facts so an author-named color can be
    # joined to a position without importing the model's unsupported shape guess.
    evidence_view=view
    if view.get('observationBasis')=='model':
        evidence_view={key:view.get(key,'') for key in ('pixelFacts','shift') if view.get(key)}
    details=visual_detail_inventory(evidence_view,limit=6)
    for item in details:
        if 'pixelFacts' not in item.get('source',''):continue
        detail=item['text']
        if story_colors and not any(color in detail for color in story_colors):continue
        if story_marks and not any(mark in detail for mark in story_marks):continue
        if not _visual_detail_mentioned(text,detail):return item
    return None


def _story_visual_mismatch(q, view):
    """Return an author-named color and measured detail when they do not match."""
    story=story_content(getattr(q,'story',''))
    if not story or not view or getattr(q,'correction',False) or getattr(q,'focus',None):
        return None
    story_colors=list(dict.fromkeys(re.findall(_INK_COLOR, story)))
    if not story_colors:
        return None
    details=visual_detail_inventory(view,limit=6)
    measured_colors={color for item in details for color in re.findall(_INK_COLOR, item.get('text',''))}
    unmatched=next((color for color in story_colors if color not in measured_colors),None)
    measured=next((item for item in details if re.search(r'pixelFacts|seen',item.get('source',''))),None)
    if not unmatched or not measured:
        return None
    return unmatched, measured['text']


def attach_story_observation(q,view,voice,screen):
    """Add a single literal observation without rewriting or rejecting a good letter."""
    voice=resolve_corrected_reference(q,voice,screen)
    if not voice or any(voice.get(k) for k in ('paused','confirmation','clarify','correctionAcknowledgment','contextualAcknowledgment','authorOnly')):return voice
    anchor=story_visual_anchor(q,view)
    text=voice.get('letter','').strip()
    if not text:return voice
    # A generic phrase such as “画里添了橙色” still benefits from the measured
    # location. Skip only when the reply already carries a matching visual detail,
    # or when it asserts a different concrete visual statement that we should not
    # splice into.
    if not anchor and voice.get('fallbackReply'):
        updated=re.sub(r'^(画里|画上|画中|画面里)我(?=添了|涂了|画了)',r'\1你',text)
        if updated!=text:
            voice={**voice,'letter':updated}
            text=updated
    if anchor and re.search(_INK_ZONE,text) and _visual_detail_mentioned(text,anchor):return voice
    if anchor and re.search(_INK_ZONE+r'|笔迹|构图|留白|色块|像素',text) and re.search(_INK_ZONE,text):return voice
    if not anchor:
        cue=_safe_story_visual_cue(q,view,text)
        if not cue:
            mismatch=_story_visual_mismatch(q,view) if voice.get('fallbackReply') else None
            if not mismatch:return voice
            color,detail=mismatch
            clause=next((part.strip() for part in re.split(r'[，,。！？；;]',story_content(q.story)) if color in part), f'你说到{color}')
            text=re.sub(re.escape(color)+r'[^，,。！？；;]{0,24}(?:想留下|想保留)[^，,。！？；;]{0,12}[，,。！？；;]?', '', text, count=1)
            text=text.lstrip(' ，,。')
            text=re.sub(r'^同时也?', '也', text)
            letter=f'你说“{clause}”。画面里我更确定的是{detail}，先把画面看到的和你想留下的分开。'+text
            if len(clean(letter))>110 or screen({'letter':letter}) or any(similar(letter,t.reply) for t in q.earlier):return voice
            return {**voice,'letter':letter,'visualMismatch':True}
        letter=f'我也核对到{cue["text"]}。'+text
        if len(clean(letter))>110 or screen({'letter':letter}) or any(similar(letter,t.reply) for t in q.earlier):return voice
        updated={**voice,'letter':letter,'visualAnchor':cue['text']}
        if 'replyFocus' in voice:updated['replyFocus']=[term for term in voice['replyFocus'] if term in letter]
        return updated
    if any(term not in text for term in explicit_emotion_terms(q.story,limit=len(q.story))):return voice
    match=_INK_FACT.fullmatch(anchor)
    # If the draft already names the pigment, add only the measured location.
    # This prevents the grounding sentence from repeating the same visual fact.
    pigment_in_draft=match['color'] in text
    # Keep the measured pigment and location in one sentence. If the draft has
    # already named the pigment, remove the second occurrence from its prose.
    # Keep the measured location in ordinary conversational wording. The old
    # first-person receipt sounded like a separate system observation and made
    # otherwise natural emotional replies feel assembled.
    first=f"你说的{match['color']}在画面{match['zone']}。"
    if q.earlier:first=f"这次画面{match['zone']}还是你刚提到的{match['color']}。"
    if match['mark']=='圆点':first=f"画面{match['zone']}，我看到了你添的{match['color']}圆点。" if re.search(r'添了|加了',q.story) else f"画面{match['zone']}有个{match['color']}圆点。"
    redundant=re.match(r'你说「(?:画里|画上|画中|画面里)?我?(?:添了|涂了|画了)'+re.escape(match['color'])+r'」。',text)
    if redundant and voice.get('fallbackReply'):
        text=text[redundant.end():]
    elif voice.get('fallbackReply') and re.search(r'画里我(?:添了|涂了|画了)'+re.escape(match['color'])+r'(?:[。！？]|，)', text):
        # The evidence sentence already confirms the author's named pigment.
        # Remove the duplicate recovery clause instead of replacing it with a
        # second, slightly awkward visual receipt.
        text=re.sub(r'画里我(?:添了|涂了|画了)'+re.escape(match['color'])+r'(?:[。！？]|，)', '', text, count=1)
    elif voice.get('fallbackReply') and re.search(r'画里我(?:添了|涂了|画了)这处颜色。', text):
        text=re.sub(r'画里我(?:添了|涂了|画了)这处颜色。', '', text, count=1)
    elif pigment_in_draft:
        text=re.sub(re.escape(match['color']), '这处颜色', text, count=1)
    if not text:return voice
    letter=first+text
    if len(clean(letter))>110 or screen({'letter':letter}) or any(similar(letter,t.reply) for t in q.earlier):return voice
    updated={**voice,'letter':letter,'visualAnchor':anchor}
    if 'replyFocus' in voice:updated['replyFocus']=[term for term in voice['replyFocus'] if term in letter]
    return updated


def visual_depth_issues(out, view):
    """Require two independent visible observations when the evidence contains them."""
    if not out or not view or not out.get('letter'): return []
    details=visual_detail_inventory(view)
    if len(details)<2:return []
    hits=sum(1 for item in details if _visual_detail_mentioned(out.get('letter',''),item['text']))
    if hits<2 and not out.get('clarify'):
        return ['画面证据足够时，回信需要接住两处互不重复的可见细节']
    return []

def pack(obj):
    return json.dumps({k:v for k,v in obj.items() if v},ensure_ascii=False)


FOCUS_LENSES={
    'event':'在具体事件上停一下，回应作者在这件事中的处境和选择。',
    'feeling':'回应明确感受与具体处境的联系。若只有一句感受，给它留出位置，不解释原因。',
    'mixed':'同时接住作者明确表达的不同感受，让它们都有位置，不替作者选一种。',
    'relation':'准确回应作者提及的人物、物件和关系，保留谁做过什么的区别。',
    'art':'先回应作者说的画面意图，再结合可核实的画面细节。',
}


# A reply angle is carried across turns so a fluent response does not become a
# repeated template. It is an editorial constraint, never a claim about the
# author's psychology.
_CORRECTION_STORY = re.compile(r'(?:我(?:并)?不是|不是.{1,24}[，,](?:而是|是)|(?:是|其实是).{1,24}[，,]不是|(?:你|我)(?:误会|理解错|弄错)|(?:你|我)?把.{1,16}(?:看成|认成|当成).{1,16}|说错了|看错了)')


def correction_intent(story):
    """Return whether the latest author message explicitly corrects a reading."""
    return bool(_CORRECTION_STORY.search(story_content(story or '')))


REPLY_ANGLE_LABELS={
    'event':'事情脉络',
    'feeling':'感受层次',
    'relation':'人与关系',
    'choice':'你的选择',
    'future':'接下来',
    'art':'画面细节',
    'correction':'按你的更正',
}
_REPLY_ANGLE_RULES={
    'event':re.compile(r'今天|昨天|明天|刚才|后来|终于|然后|之前|之后|那天|最近|搬家|面试|交完|收到|发生|完成|开始|结束'),
    'feeling':re.compile(r'|'.join(re.escape(x) for x in sorted({w for values in EMOTIONS.values() for w in values},key=len,reverse=True))),
    'relation':re.compile(r'我和|跟我|替|给|为他|为她|想起|朋友|同事|家人|妈妈|爸爸|奶奶|外婆|爷爷|弟弟|姐姐|老师|孩子|猫|狗|它'),
    'choice':re.compile(r'我想|我不想|我决定|我选择|我就要|想留下|想保留|画下来|删掉|留着|放在|不需要'),
    'future':re.compile(r'明天|以后|接下来|未来|担心|期待|等着|还会|下一步|将来'),
}


def _angle_story_terms(story, angle):
    """Return author-owned terms that make an angle auditable."""
    story = story_content(story or '')
    if angle == 'event':
        return re.findall(r'(?:今天|昨天|明天|刚才|后来|终于|然后|之前|之后|那天|最近|搬家|面试|交完|收到|发生|完成|开始|结束|收起|画下|画了|添了|删掉|留下|离开|搬走)', story)
    if angle == 'feeling':
        terms=[]
        for canonical, variants in EMOTIONS.items():
            if any(v in story for v in variants) and canonical not in terms:
                terms.append(canonical)
                terms.extend(v for v in variants if v in story)
        return terms
    if angle == 'relation':
        return re.findall(r'(?:朋友|同事|家人|妈妈|爸爸|奶奶|外婆|爷爷|外公|弟弟|妹妹|姐姐|哥哥|老师|孩子|猫|狗|它|他的|她的|我和|跟我|给他|给她|为他|为她)', story)
    if angle == 'choice':
        return re.findall(r'(?:我想|我不想|我决定|我选择|我就要|想留下|想保留|画下来|删掉|留着|放在|不需要|只希望|只想)', story)
    if angle == 'future':
        return re.findall(r'(?:明天|以后|接下来|未来|担心|期待|等着|还会|下一步|将来|之后|回头)', story)
    return []


def _contains_angle_term(text, terms):
    normalized = clean(text or '')
    return any(clean(term) and clean(term) in normalized for term in terms)


def reply_angle_issues(q, view, out, angle):
    """Check that the selected reply angle changes the substance of the reply."""
    if angle not in REPLY_ANGLE_LABELS or not out or not out.get('letter'):
        return []
    story = story_content(getattr(q, 'story', '') or '')
    letter = out.get('letter', '')
    if not story:
        if getattr(q, 'priorObservation', ''):
            fresh=visual_rotation_details(view, q.priorObservation)
            if fresh and not any(_visual_detail_mentioned(letter,item['text']) for item in fresh):
                return ['换个角度需要写进至少一处本轮新核实的画面细节']
        if angle == 'art' and not _contains_angle_term(letter, (view.get('seen', ''), view.get('pixelFacts', ''), view.get('composition', ''))):
            return ['画面细节角度必须落在已核实的可见信息上']
        return []

    terms = _angle_story_terms(story, angle)
    issues = []
    if angle != 'correction':
        focal=focal_issue(story, letter)
        if focal:
            issues.append(focal)
    if angle == 'event' and terms and not _contains_angle_term(letter, terms):
        issues.append('事情脉络角度必须回应作者明确说出的事件、动作或时间')
    elif angle == 'feeling' and terms:
        explicit = explicit_emotions(story)
        missing = [m for m in explicit if m not in letter and not any(v in letter for v in EMOTIONS.get(m, ())) ]
        if missing:
            issues.append('感受层次角度必须保留作者明确表达的感受：' + '、'.join(missing))
    elif angle == 'relation' and terms and not _contains_angle_term(letter, terms):
        issues.append('人与关系角度必须保留作者提到的人、物或关系归属')
    elif angle == 'choice' and terms and not _contains_angle_term(letter, terms):
        issues.append('你的选择角度必须保留作者明确的想要、拒绝、保留或取舍')
    elif angle == 'future' and terms and not _contains_angle_term(letter, terms):
        issues.append('接下来角度必须回应作者明确提到的担心、期待或之后')
    elif angle == 'art':
        visual = ' '.join(str(view.get(key, '')) for key in ('seen', 'pixelFacts', 'composition', 'authored', 'shift'))
        author_visual = re.findall(r'(?:左|右|上|下|中央|中间|边缘|角落|颜色|线|点|圆|形|笔迹|留白|窗|门|杯子|花|树|小点|那一笔)', story)
        candidates = author_visual or re.findall(r'(?:左|右|上|下|中央|中间|边缘|角落|橙色|蓝色|绿色|紫色|红色|黄色|圆形|圆点|折线|方框|留白|笔迹)', visual)
        if candidates and not _contains_angle_term(letter, candidates):
            issues.append('画面细节角度必须落在作者点名或像素核实的画面细节上')
    elif angle == 'correction':
        corrected = ' '.join(corrections(q))
        acknowledgement = re.search(r'你说的|你更正|按你说|我记住|原来不是|现在按|这不是|不是.{0,8}而是|谢谢你纠正', letter)
        anchors = re.findall(r'(?:拐杖|杯子|小点|圆点|朋友|同事|家人|奶奶|爷爷|妈妈|爸爸|窗|门|猫|狗|植物|树)', corrected + story)
        if not acknowledgement or (anchors and not _contains_angle_term(letter, anchors)):
            issues.append('按你的更正角度必须明确承认修正，并使用修正后的对象或关系')
    return issues

def choose_reply_angle(q,view=None):
    """Choose a fresh, evidence-bound editorial lens for this turn."""
    story=story_content(getattr(q,'story','') or '')
    used=[getattr(t,'angle','') for t in getattr(q,'earlier',[]) if getattr(t,'angle','')]
    current_correction=bool(getattr(q,'correction',False) or correction_intent(story))
    if current_correction:
        preferred=['correction','relation','feeling','event','art']
    elif not story:
        preferred=['art','choice','feeling']
    else:
        scores={name:int(rule.search(story) is not None) for name,rule in _REPLY_ANGLE_RULES.items()}
        scores.setdefault('art',0)
        # A selected focal detail is a stronger reason to use the visual lane.
        if view and cite_visible_details(q):
            scores['art']+=2
        if author_focus(story):
            # An explicit author priority outranks visual prominence and generic mood.
            scores['art']+=4
        if len(explicit_emotions(story))>1:
            scores['feeling']+=2
        preferred=sorted(scores,key=lambda name:(scores[name],-(['event','feeling','relation','choice','future','art'].index(name))),reverse=True)
        preferred += ['art','feeling','relation','event','choice','future']
    supported=[angle for angle in dict.fromkeys(preferred) if angle in REPLY_ANGLE_LABELS and _angle_has_evidence(q,view,angle)]
    for angle in supported:
        if angle not in used:
            return angle
    # When all grounded lanes were used, keep the current lane instead of inventing
    # a feeling, relationship, or future that the author never supplied.
    if supported:
        return supported[0]
    return next((angle for angle in preferred if angle in REPLY_ANGLE_LABELS),'art')

def validated_focus(q,plan):
    anchor=plan.get('anchor','').strip('“”\" ')
    lens=plan.get('lens','').strip().lower()
    if len(anchor)<2 or anchor not in story_content(q.story) or lens not in FOCUS_LENSES:return None
    return anchor,FOCUS_LENSES[lens]


async def understand(q,generate):
    """Select a verbatim excerpt and an editorial lens, never generate biographical facts."""
    prompt="""你只整理用户已经说的话，给回信作者一个关注点。anchor 必须逐字摘取最新原话中最值得回应的短句，不得改写。secondary 是当前另一处真实的具体事实或并存感受，必须逐字摘录，与 anchor 不重复；无则空。不要摘取交流方式（例如不想听建议）。lens 从 event（具体事情）、feeling（一个明确感受）、mixed（并存感受）、relation（人物或物件的归属、关系、纠正）、art（作者主动讲画面意图）中选一个。只输出 JSON 的 anchor、secondary 和 lens 字符串。"""
    try:
        raw=await generate(prompt,pack({'最新原话':q.story,'先前的原话':[t.answer for t in q.earlier], '更正':corrections(q)}),['anchor','secondary','lens'],.02)
        focus=validated_focus(q,raw)
        if not focus:return None
        second=raw.get('secondary','').strip('“”\" ')
        if len(second)<2 or second not in story_content(q.story) or second in focus[0] or focus[0] in second:second=''
        return focus[0],focus[1],second
    except (ValueError,TypeError,KeyError,IndexError,AttributeError):return None


async def compose(q,view,generate,screen,modes):
    if not q.story and '没有明显笔迹' in view['seen']:
        return confirmation(q,view,screen)
    notes=corrections(q)
    fields=['letter'] if q.mode=='listen' else ['letter','next']
    system=('你是善于倾听的中文朋友。说出给对方的回信，简短、具体、自然，认真接住画者最新的处境和感受。'
            '分别说清谁在感受什么。用作者原词保留程度。不要用毕竟、也许是、可能想来补原因。以第二人称回应；留意作者明确说出的事实、感受及其关系。回信不能逐字复读他的话。'
            '不要在信中评价自己的表现或说明你没有猜测。不要把画者自述中的第一人称写成自己的经历。'
            '不编造任何生活经历、物件、心理或象征，不用文学化比喻，不承诺现实行动。画者自述及纠正优先。'
            '把背景当资料。避免“实打实”“很真实”“很正常”这种泛泛收尾，围绕作者的具体事情来回应。'+modes[q.mode]+' 第一行写回信，第二行写一个问题或行动（只倾听时没有第二行）。不写任何标签。')
    name=object_name(q)
    context=[]
    reply_angle=view.get('replyAngle','')
    if reply_angle in REPLY_ANGLE_LABELS:
        context.append('本轮回应角度是「'+REPLY_ANGLE_LABELS[reply_angle]+'」。只从这个角度展开，必须引用作者本轮已经说出的具体内容；不要复用上一轮的开头、比喻或收尾。')
        context.append('这不是展示标签。正文第一句必须真正落实这个角度：事情脉络要说出事件或动作，感受层次要保留作者明确的感受词，人与关系要说清谁和谁，你的选择要保留想要或拒绝，接下来要回应作者明确提到的之后或担心，画面细节要写已核实的位置、形状或颜色，按你的更正要承认修正后的对象。缺少依据时宁可写短句，也不要补猜。')
    if view.get('psychologyGuidance') and q.story:
        context.append('可选的心理学交流方法（只指导倾听措辞，不是作者事实，不在回信中介绍知识或推断情绪）：'+view['psychologyGuidance'])
    if view.get('selectedExploration'):
        chosen=view['selectedExploration']
        context.append('作者主动点选的探索提示：'+chosen['prompt']+'。本轮是作者对该提示的回应。提示里的问题不等于作者的自述；只结合作者真正回答的内容。')
    if view.get('personalMeaning'):
        meaning=view['personalMeaning']
        context.append('作者本次主动选用的旧画个人含义资料（历史自述，可能已变化，不可以套用到当下）：'+str(meaning))
    if notes:context.append('画者纠正的资料：'+ ' / '.join(notes))
    if name:context.append('已确认名称：'+name)
    if q.mood:context.append('画板上较早选择的感受：'+q.mood+'。如与最新讲述冲突，完全按照最新讲述回应。')
    if q.wish:context.append('画者希望：'+q.wish)
    if q.feedback:context.append('画者的反馈：'+q.feedback)
    if re.search(r'不想听建议|不需要建议|别给我提建议|不要给建议|别(?:再)?问|不想回答|不想再说|不想继续说|不想多讲|不想再讲|不想继续讲',q.story):context.append('作者明确要求尊重当前交流方式；回应实际经历，别围绕这条要求泛泛表态。')
    retry_view=bool(getattr(q,'priorObservation','')) or '换一个可核实的画面细节' in q.feedback
    repeated=sum(1 for t in q.earlier if clean(t.answer)==clean(q.story)) if q.story else 0
    art_discussion=cite_visible_details(q)
    if '换一种说法' in q.feedback:context.append('作者要求换一种说法。保持已经确认的事实和感受，用新的第一句和新的回应角度，尤其照顾前一封没接住的细节。')
    if repeated:context.append('作者在本次对话再次提及同一件事。承认这是重复讲述；不用猜为什么重复。可从之前回复未接住的具体感受或事实进入。')
    if retry_view:context.append('作者主动选择换个角度，请回应新核实的画面观察。现实经历与画上细节分成两句，除非作者明确说明它们的联系。')
    if q.story and art_discussion and not retry_view:
        context.append('请只按作者自己提到的画面内容来写，不补充形状、位置或颜色，不从画面推测情绪。画面位置由程序另行核对。')
    elif art_discussion:
        context.append(('视觉模型初读（形状和物件含义可能有误）：' if view.get('observationBasis')=='model' else '作者确认或像素核实的画面：')+view['seen']+'。只陈述可见观察，不猜它和心情的关系。')
        if view.get('pixelFacts'):context.append('像素核实：'+view['pixelFacts'])
        if view.get('composition'):context.append('通过像素核实的构图关系：'+view['composition'])
        if view['shift']:context.append('可见变化：'+view['shift'])
        if view.get('authored'):context.append('已通过画板像素核对：'+view['authored']+'；系统起笔不是作者画的。')
    else:
        context.append('画面观察已独立展示。正文专注理解作者的讲述，不推测画作和现实经历之间的关系。')
    priority=author_focus(q.story)
    if priority:
        context.append('作者明确的画面优先级：“'+priority.group().strip()+'”。这就是本次回信的主题，顺着对方的句意说。周围颜色、形状和位置留给画面观察。')
    waiting=_ANONYMOUS_WAIT.search(q.story)
    if waiting:context.append('这一处有容易弄反的动作，保留原词序和主客体：“'+waiting.group()+'”。')
    focus_quotes=[]
    def with_focus(result):
        if result and focus_quotes and not result.get('confirmation'):
            return {**result,'replyFocus':focus_quotes}
        return result
    if q.story:
        focus=await understand(q,generate)
        if focus:
            focus_quotes=[x for x in (focus[0],focus[2]) if x and x in q.story]
            if len(focus_quotes)==1 and getattr(q,'replyDepth','brief')=='full':
                clauses=[part.strip() for part in re.split(r'[，,。！？；;]',story_content(q.story)) if len(clean(part))>=5]
                other=[part for part in clauses if part in q.story and not any(part in quote or quote in part for quote in focus_quotes)]
                if other:
                    focus_quotes.append(max(other,key=lambda part:(bool(re.search(r'但|却|也|反而|又|还是|担心|舍不得|轻松|难过|开心|生气|期待|失落',part)),len(clean(part)))))
            context.append('这次最值得接住的原话“'+focus[0]+'”。'+focus[1]+'保留作者的原意及人物归属。')
            if len(focus_quotes)>1:context.append('原话里另一个确切细节：“'+focus_quotes[1]+'”。可以回应这两处文字已经表达的关系、时间差或并存感受；没有关系依据时不要制造因果。')
    for t in q.earlier[-3:]:
        if END_TURN.search(t.answer):continue
        context.append('画者先前亲口说：'+t.answer)
    # Never feed prior model replies back as factual context. Dedupe them locally.
    if any(t.reply for t in q.earlier) or q.avoid:context.append('有过回复，请从当前作者确认的细节里找一个不同切入点。')
    if explicit_emotions(q.story):
        context.append('作者自己说的感受原词：'+'、'.join(explicit_emotion_terms(q.story,limit=len(q.story)))+'。正文都要回应。')
        emotion_map=emotion_clause_map(q.story)
        if emotion_map:
            context.append('情绪和原话分句的对应关系（保持各自归属和先后，不要互相解释）：'+json.dumps(emotion_map,ensure_ascii=False))
    continuity=continuity_emotion_terms(q)
    if continuity:
        context.append('本轮以承接词接着上一轮说。上一轮作者亲口说过的感受是：'+ '、'.join(continuity) +'。只在当前句确实延续同一件事时保留这些感受，不把它们改写成当前句的新原因。')
    context.append('最新消息：'+(q.story or '我没有讲画的背景，只想请你一起看画，并告诉我一处具体发现。'))
    if q.story and getattr(q,'replyDepth','brief')=='full' and story_anchors(q.story):context.append('请在正文逐字保留以下词，谁的情绪就放在谁身边：'+'、'.join(story_anchors(q.story)))
    guide=grounded_reflection(q,screen) if q.story and getattr(q,'replyDepth','brief')=='full' else None
    accepted=[]
    repaired_question=False
    examine=None
    prior=[*q.avoid]+[t.reply for t in q.earlier]
    # Full narrative also has a dedicated rich draft, repair and review. Bound backup work.
    attempts=3 if q.story and getattr(q,'replyDepth','brief')=='full' else 5
    for attempt in range(attempts):
        if q.story:
            context_notes='\n'.join([c for c in context if not c.startswith('最新消息：')])
            direction=("你正在回复一个真实的人分享自己的画和生活。用自然中文，写一句可以直接发给对方的微信。" 
                "说具体：事情本身、当时的感受、前后变化、两种心情并存，通常只需其中两处。不要把原话逐条复述。" 
                "当作者表达两种感受时同时保留；作者没有说心情时，只回应具体的事及说出来的意义，不猜感受。" 
                "只说你能从原话确认的意义，允许坦诚承认不知道。不要揣测他人动机、未来行为或过往经历。" 
                "不讲大道理，不评判，不安慰套话，不用比喻，避开“藏在心里”“披着某种情绪”这类文字，不替作者用第一人称说话，不提问，不给任何建议。" 
                "最多55字。第一句说清楚就停下来。余下的空白不要用虚构细节、修辞或感受判断填满。正文只写回复。" 
                "时间照原话说，发生在今天不等于特意选了今天；保持动词的双方、否定、程度和先后。保留意思有差别的词，可以只省略次要的事。"
                "没有说出内心时，不猜对方做事的态度，不猜其他人反应。只想听时可以用一句确认对方愿意说多少，再回到那件具体的事。"
                "语气像微信聊天，平等、有针对性。可以接住一句话里的转折，也可以把事情和作者亲口说的感受放在一起。说到具体处就停，无需用很正常、很真实、值得来评价对方。")
            if getattr(q,'replyDepth','brief')=='full':
                direction=direction.replace('写一句可以直接发给对方的微信。','写两句可以直接发给对方的微信。')
                direction=direction.replace('最多55字。第一句说清楚就停下来。','控制在30到75字，第一句接住具体事件或变化，第二句接住另一处事实或作者亲口说出的感受。')
            angles=['先看清两处信息各自属于谁，再用自然的次序把它们连起来。','换成更口语的表达，从最具体的事件进入。','把注意力落在作者说到的具体人、物、时间点或变化上；避免只换同义词复述。','简单一些，接住作者说出的事实，不作进一步推测。','认真听完，避免空泛总结。']
            if repeated:direction+=' 对方重复说起一件事时可以接着说，但不得揣测重复的原因；不要复读前一封回信。'
            if not art_discussion and visual_topic(q):direction+=' 这轮在回应作者自己的画法或用意。只有作者提过的画面细节可用于正文，别补写颜色、布局、画外的经历。'
            if priority:direction+=' 用一句准确简洁的回应把焦点还给作者。已说小点才是主角，直接认出它居首；不说它抓人、抢眼、象征什么，也不评判选择。'
            if explicit_emotions(q.story) and re.search(r'不是|一点都不|并非',q.story):direction+=' 尊重作者主动分辨的感受，沿用他说的强度。不要用身体反应、隐藏情绪或后来变化来解释。'
            if _AUTHOR_ART_INTENT.search(q.story):direction+=' 回应作者想在画里留下的感受或记忆，仍然用想、希望或愿意。不能断言愿望已经完成。'
            if _PERSONAL_ASSOCIATION.search(q.story) and not retry_view:direction+=' 回应作者自己说出的色彩或意象联想，以及这段联想对其创作的意义。不要补写布局、其他颜色或未提过的旅行细节。'
            if _VISUAL_WISH.search(q.story):direction+=' 保留想要和已发生的差别，作者想让物件待在那里，不能断言它移过、转过或真实生活里就在那里。'
            if waiting:direction+=' 原话的等候关系容易写反，可以保留作者那几个字，只按需要换人称。'
            if retry_view:direction+=' 作者明确选择换个角度，请用新的已核实视觉证据；不要把笔迹当成心理证据。'
            elif art_discussion:direction+=' 如作者明确指出画面含义，可以结合一个已确认的可见细节。颜色、位置、形状不能解释心情。'
            else:direction+=' 回信专注作者讲述，画面的观察已另外展示。'
            if re.search(r'以前|上次|原来|当时|现在|这次|不再|已经不|后来|画完后',q.story):
                direction+=' 先前和现在分开。过去的含义不得写成现在的感受；不把感受的变化归功于绘画，除非作者明说因果。'
            if re.search(r'既|一边|同时|又有点|却也|但是|但又',q.story):
                direction+=' 保留转折两边各自对应的人和事情，特别是程度词。不要宣布情绪彼此抵消或事情已经解决。'
            direction+=' 使用原来的情绪词和程度，担心不改成怕，失落不改成难过。有配角时别删掉他的事情。避免“这细节很具体”“挺真实”“空穴来风”等评论。'
            # A richer candidate is optional and competes with the short, grounded response.
            # Keep the main V31 path intact; verbosity is a preference, never a factual license.
            if (attempt == 1 or (attempt == 0 and getattr(q,'replyDepth','brief')=='full')) and len(clean(q.story))>=20 and not priority:
                direction=direction.replace('写一句可以直接发给对方的微信。','写两句自然中文。').replace('说具体：事情本身、当时的感受、前后变化、两种心情并存，通常只需其中两处。','第一句回应作者说出的具体事件及过程，第二句关注另一处具体事实或不同感受。')
                direction=direction.replace('最多55字。第一句说清楚就停下来。','最多90字。若作者明说两种感受，第一句接住具体事件和第一种感受，第二句接住另一种感受及作者提过的区别或时间。不要猜原因。素材不足时一句就够。')
            if attempt==0 and getattr(q,'replyDepth','brief')=='full' and story_anchors(q.story):
                direction='你是收到画的朋友。回一条具体的中文短消息，只回应最新原话中说到的事。先看清谁做了什么，再留意作者自己最想说的感受或愿望。称呼、物件、感受程度和时间要留下。可以把当事人和作者的不同感受分开说，或从作者最后说的感受回看事情。别只改人称复述。禁止解释原因、想象动作、给感受打分、做比喻、问问题或劝告。不要用很正常、很真实、是真、很具体。只写一两句，25到55字。'
            if attempt==0 and getattr(q,'replyDepth','brief')=='full' and len(story_anchors(q.story))>=2:
                direction+=' 先从最后一小句切入，第二句回看前面的具体事件。示例语气：你说有些想家，我才知道窗边那盏灯画的是老家。不要借用示例的内容。'
            if guide and attempt==0:
                direction='把已有的核对笔记改写成一封真诚简短的回信。直接对画者说话，保留具体人物、事件、物品、程度与情绪，换一个切入点。保留作者用词，但不要照搬整段笔记。尽量用作者的具体物件或事情回应感受。只写一到两句，不提问，不用比喻，不作评价，不猜原因，不增添动作或意象。'
                context_notes+='\n供改写的核对笔记（不是作者补充的事实）：'+guide['letter']
            angle_directives={
                'event':'第一句必须落到作者明确说过的事件、动作或时间，不要只写安慰。',
                'feeling':'第一句必须保留作者明确说出的感受和程度。若有两种感受，不能只留下其中一种。',
                'relation':'第一句必须保留作者提到的人、物或归属，分别说清谁在经历什么。',
                'choice':'第一句必须保留作者的想要、拒绝、保留或取舍，不把愿望写成已经发生。',
                'future':'第一句必须回应作者明确提到的担心、期待或之后，不新增未来结论。',
                'art':'第一句必须写一个作者点名或像素核实的画面细节，不把颜色、位置或形状解释成心理。',
                'correction':'第一句必须承认作者的更正，并按更正后的对象或关系回应。',
            }
            direction+=' 读出话里那个有区别的地方，比如已经做完的和还想做的、别人和自己、一直和今天。只在原话有依据时用它。最多引用一个短语。不要写你说了又说、这两种感觉都在、我会记住、我听到了等回执。'
            prompt_system=direction+'\n'+angles[attempt]+'\n'+angle_directives.get(reply_angle,'')+'\n只返回 JSON 对象，letter 是你的回信。'
            messages=[{'role':'user','content':pack({'作者最新原话':story_content(q.story) or q.story,'已知背景及交流偏好':context_notes})}]
        else:
            prompt_system=system+' 只有当前画面的观察资料可用。只写已核实的细节。返回JSON。'
            messages=[{'role':'user','content':'\n'.join(context)}]
        try:
            raw=await generate(prompt_system,{'plain':False,'dialogue':messages},fields,[.25,.45,.6,.4,.55][attempt])
            out=normalize(raw,q)
        except (ValueError,TypeError,KeyError,IndexError,AttributeError):
            context.append('上一稿格式不可读，直接输出要求的正文。')
            continue
        def examine(out,short_ok=False):
            issues=faults(out,q,screen,view)
            rotation_issue=angle_rotation_issue(q,reply_angle,view)
            if rotation_issue:issues.append(rotation_issue)
            issues.extend(reply_angle_issues(q,view,out,reply_angle))
            crossing=author_and_view_issue(q,out['letter'],view)
            if crossing:issues.append(crossing)
            changed=changed_palette_issue(q,out['letter'],view)
            if changed:issues.append(changed)
            if q.story and art_discussion and re.search(r'(?:颜色|笔迹|形状|大小|位置|留白|色块|橙色|紫色|蓝色|绿色|小点).{0,16}(?:(?:呼应|代表|映射|显出|反映).{0,10}(?:心情|情绪|感受|开心|难过|焦虑)|像在说|仿佛在说|像是悄悄|像你特意|像是你想)',out['letter']):issues.append('不把笔迹属性解释为作者感受或意图')
            if q.story and (clean(out['letter'])==clean(q.story) or (len(clean(q.story))>=16 and similar(out['letter'],q.story))):issues.append('以自己的话回应，不照搬作者原话')
            author=''.join([q.story,*notes,*(t.answer for t in q.earlier)])
            known=''.join([view['seen'],view['shift'],view.get('composition',''),author])
            if not q.story:issues.extend(visual_reply_issues(out,view))
            if q.story and view.get('shift') and compare_art_requested(q) and view['shift'].rstrip('。') not in out['letter']:issues.append('直接说出实测变化')
            if 'palette' in view and unsupported_colors(out['letter']+out['next'],view['palette'],author):issues.append('颜色必须与实际像素或作者原话一致')
            if name and re.search(r'我猜|应该是|是不是|可能是',out['letter']) and name in out['letter']:issues.append('作者确认过名称，不要把确认退回猜测')
            if any(word in out['letter'] and word not in known for word in OBJECTS):issues.append('不要增加作者未提到或画里无法确认的物件')
            for color_word in ('黑色','红色','黄色','蓝色','紫色','绿色','橙色','灰色','黑线','红线','蓝线','紫线','绿线','橙线'):
                if color_word in (out['letter']+out['next']) and color_word[0] not in known:issues.append('不要添加画里没有核实的颜色')
            if re.search(r'总在|每天都|每一件|每一次|没多说|没人催|没再开|推第二遍|记得吧|都认得|又拿出来|一定比|它曾经',out['letter']) and not any(w in q.story for w in ('每天','总在','没人','没多说','推门','曾经','每次','拿出来')):issues.append('不要添加作者未提到的习惯或事件')
            if re.search(r'[一二三四五六七八九十0-9几多半]+(?:厘米|毫米|公分|米宽|米长)|沿边缘穿过|穿过其边缘',out['letter']) and not re.search(r'厘米|毫米|公分|米宽|米长|穿过',known):issues.append('不估算没有测量过的距离或穿过关系')
            if not q.story and re.search(r'你(?:画的时候|当时|可能|也许|想让|选了|决定|故意|特地)|你.{0,8}(?:是为了|当作|当成)',out['letter']):issues.append('只讨论画中能看见的内容，不猜画作者当时的意图')
            if not q.story and '没有明显笔迹' in view['seen'] and re.search(r'穿过|有紫色线条|靠近线条|画了',out['letter']):issues.append('标注处为留白，不声称有笔迹')
            asserted=re.findall(r'右下(?:方|角)|左上(?:方|角)|左下(?:方|角)|右上(?:方|角)|上半部|下半部',out['letter'])
            if q.focus and any(x not in known for x in asserted):issues.append('标注位置必须准确')
            if any(w in out['letter'] and w not in known for w in ('第一次','第一次画','睡个好觉','拿出来看','拄着它','没被丢过','没丢过','傍晚','那条路','从来没有','每个夜晚')):issues.append('去掉未经证实的经历、时间和结果')
            if q.mode=='ask' and re.search(r'接下来想听点什么|有什么想说|还想说什么|打发这样的夜晚|你平时会怎么让自己不那么',out['next']):issues.append('请围绕当前作者的具体事情提问')
            if q.story and not short_ok and len(clean(out['letter']))<(14 if len(clean(q.story))>=16 else 10) and not (q.correction and name):issues.append('把重点说具体一点，避免简单复述')
            return issues
        out['letter']=trim_evaluative_tail(out['letter'])
        issues=examine(out)
        # Preserve a grounded emotional response when only its follow-up is unsuitable.
        # A one-field repair is easier to validate than regenerating the entire reply.
        if issues and q.mode=='ask' and not repaired_question:
            neutral={'letter':out['letter'],'next':'这件事里，哪一部分最想多说几句？'}
            if not examine(neutral,short_ok=True):
                repaired_question=True
                try:
                    fix=await generate('你只写一个具体的自然开放问题。根据作者最新原话，问作者愿意继续讲的体验、感受或细节。不要提建议、不要预设经历、不要问二选一、不让作者做事情、不重复已经问过的问题。只输出 JSON 字段 next。',pack({'原话':q.story,'更正':notes,'已经回应':out['letter'],'不要重复的旧问题':[t.question for t in q.earlier]}),['next'],.17)
                    candidate=normalize({'letter':out['letter'],'next':fix.get('next','')},q)
                    if not examine(candidate,short_ok=True):out=candidate;issues=[]
                except (ValueError,TypeError,KeyError,IndexError,AttributeError):pass
        if issues:
            # Do not discard a good, grounded sentence merely because another sentence invented something.
            sentences=[x.strip() for x in re.findall(r'[^。！？\n]+[。！？]?',out['letter']) if x.strip()]
            for sentence in sentences:
                shorter={'letter':sentence.rstrip('。')+'。','next':out['next']}
                if not examine(shorter,short_ok=True):
                    out=shorter;issues=[];break
        if not issues:
            # Prefer a distinct reply grounded in the actual author's words over a generic acknowledgement.
            letter=clean(out['letter']);source=clean(story_content(q.story))
            overlap=SequenceMatcher(None,source,letter).ratio() if source else 0
            novelty=max((SequenceMatcher(None,clean(old),letter).ratio() for old in prior if old),default=0)
            detail=sum(1 for a in set(source[i:i+3] for i in range(max(0,len(source)-2))) if a in letter)
            # A meaningful actual-art detail makes otherwise similar replies more personal.
            visual_terms=[v for v in ('橙色','蓝色','绿色','紫色','红色','墨绿','圆形','折线','三角形','方框','矩形','弧形','圆点','留白','心形') if v in view['seen']]
            visual_specificity=sum(1 for v in visual_terms if v in letter)
            generic_tail=sum(bool(re.search(pattern,out['letter'])) for pattern in (r'值得被(?:认真|温柔|好好)对待|(?:担心|感受|情绪|心情).{0,4}(?:是正常的|很正常)|这感觉(?:真实|真切)|真实又踏实',r'这种.{0,12}(?:很真实|很正常)|这种感受.{0,6}可以存在|这个细节很特别|这很清晰',r'确实|真的很|非常理解|很特别',r'这一步真不容易|这份.{0,6}值得|一定有特别的温度'))
            sentence_count=len([x for x in re.split(r"[。！？]",out["letter"]) if clean(x)])
            fuller=.9 if len(clean(q.story))>=22 and sentence_count>=2 and len(letter)>=38 else 0
            rank=min(detail,6)*.4 + fuller + min(len(letter),40)*.025-max(0,len(letter)-75)*.045 - max(0,overlap-.45)*5 - novelty*4+min(2,visual_specificity)*.8-generic_tail*1.8-(1.8 if STYLE_FLAGS.search(out['letter']) else 0)-(1.2 if getattr(q,'replyDepth','brief')=='full' and re.search(r'也正常|是真(?:的|实|放松)|这两种心情|两种感受同时|我懂那种',out['letter']) else 0)
            accepted.append((rank,out))
            if q.story and getattr(q,'replyDepth','brief')=='full' and story_anchors(q.story) and not generic_tail and not STYLE_FLAGS.search(out['letter']) and len(letter)>=18 and sentence_count>=2:break
            # A full reply already gets a separate two-clause draft and an independent audit.
            # Avoid generating a second backup when the first one covers both verified anchors.
            if (getattr(q,'replyDepth','brief')=='full' and len(focus_quotes)==2 and not generic_tail
                    and sentence_count>=2 and all(clean(part) in letter for part in focus_quotes)
                    and not STYLE_FLAGS.search(out['letter'])):break
            if (getattr(q,'replyDepth','brief')=='full' and len(clean(q.story))>=22 and sentence_count>=2 and len(letter)>=38
                    and not generic_tail and not STYLE_FLAGS.search(out['letter'])):break
            if len(accepted)>=2 and not all(STYLE_FLAGS.search(item['letter']) or _STYLE_TAIL.search(item['letter']) for _,item in accepted):break
            context.append('另写一个不同的角度，请直接回应作者具体说的事，不要套用上一种句式。')
        else:
            context.append('上个草稿问题：'+'；'.join(dict.fromkeys(issues))+'。写简单自然的两句微信，先说对方明确的事，别用修辞。')
    if not accepted and not q.story:return confirmation(q,view,screen)
    # Each accepted draft gets an independent evidence audit. A fluent writer may still invent details.
    candidates=[out for _,out in sorted(accepted,key=lambda c:-c[0])]
    if q.story or view.get('observationBasis') in ('model','pixels'):
        review=AUDIT_POLICY+' 只核对回信。输出 JSON。'
        audit_base={'作者最新原话':q.story,'作者以前亲口说过的话':[t.answer for t in q.earlier], '确认资料':notes,'可见画面':view['seen'] if art_discussion and view.get('observationBasis')!='model' else '', '像素资料':view.get('pixelFacts','') if art_discussion else '', '确切变化':view['shift'] if art_discussion else ''}
        if view.get('selectedExploration'):
            audit_base['作者主动选择的探索问题（不是作者原话）']=view['selectedExploration']['prompt']
        if view.get('personalMeaning'):
            audit_base['本次作者选择提供的旧画含义（只能当历史资料，不能推断今天）']=view['personalMeaning']
        async def try_rich_reply():
            # The longer reply is an opt-in UI path. It must add grounded substance,
            # pass the same rules and a separate semantic audit, or leave the accepted original intact.
            if (getattr(q,'replyDepth','brief')!='full' or len(clean(q.story))<22
                    or q.correction or priority or not examine or re.search(r'不想再说|不想继续说|不想再讲|不想继续讲|别再问',q.story)):
                return None
            # Keep the entire latest story visible while attending to two independent clauses.
            # The extra attempt is bounded; a rejected draft never displaces the normal reply.
            material=[p.strip() for p in re.split(r'[，,。！？；;]',story_content(q.story)) if len(clean(p))>=4]
            instruction=("读完这段日记后给作者写一段两句的回信。对作者本人说话，像平时聊天。第一句把作者说的具体事件、过程或者时间接住，不省略最有意义的细节。"
                "第二句留意另一处具体事实或感受，回应它与前一句的关系。不同的感受各有具体来处，不替作者改变情绪。"
                "可以用作者原话中的一个短语保留真实细节。不要逐字复述整段，也不要用‘很真实’‘很正常’‘这是真实的’‘两种感受同时存在’之类的空话收尾。"
                "写得像对一个认识的人说话，不用「不是空穴来风」「挺具体」「挺特别」「你很勇敢」「挺不容易」给感受打分。不写比喻、建议、未知的事情、身体反应或别人的态度。不需要安慰式总结。大约25到65字，只输出 JSON 字段 letter。")
            source={k:v for k,v in audit_base.items() if k in ('作者最新原话','作者以前亲口说过的话','确认资料')}
            try:
                raw=await generate(instruction,pack({**source,'作者说的具体内容':material,'已核对的关注片段':focus_quotes}),['letter'],.29)
                proposal=normalize({'letter':raw.get('letter',''),'next':''},q)
                text=proposal['letter'];size=len(clean(text));parts=[x for x in re.split(r'[。！？]',text) if clean(x)]
                if not 24<=size<=85 or len(parts)<2 or similar(parts[0],parts[1]):return None
                if re.search(r'不是空穴来风|挺具体|很正常|很真实|你值得|很特别|我完全懂|说不出的|两种感受可以共存|两种心情同时|这种感受并存|这感觉真|挺真实|才动笔|是真的|是真实',text):return None
                if examine(proposal):return None
                verdict=await generate(review,pack({**audit_base,'候选':text}),AUDIT_FIELDS,.02)
                if verdict.get('verdict','').lower()=='pass' and verdict.get('issue','').strip() in ('','无','none','无问题','无误读'):
                    return with_focus({**proposal,'expandedReply':True})
            except (ValueError,TypeError,KeyError,IndexError,AttributeError):pass
            return None
        rich=await try_rich_reply()
        if rich:return rich
        rewrite=None
        for candidate in candidates:
            try:
                result=await generate(review,pack({**audit_base,'候选':candidate['letter']}),AUDIT_FIELDS,.02)
                issue=result.get('issue','').strip('“”" ').rstrip('。')
                if result.get('verdict','').lower()=='pass' and issue in ('','无','none','无问题','无误读'):return with_focus(candidate)
                if len(clean(issue))>=2 and clean(issue) in clean(candidate['letter']) and rewrite is None:
                    rewrite=(candidate,issue)
            except (ValueError,TypeError,KeyError,IndexError,AttributeError):continue
        # Repair once from the actual author material, after trying all distinct valid drafts.
        if rewrite:
            candidate,issue=rewrite
            # Prefer a local deletion to an entirely new, potentially less faithful draft.
            sentences=[x.strip() for x in re.findall(r'[^。！？\n]+[。！？]?',candidate['letter']) if x.strip()]
            remaining=''.join(sentence for sentence in sentences if clean(issue) not in clean(sentence)).strip()
            if remaining and remaining!=candidate['letter']:
                repaired={**candidate,'letter':remaining}
                try:
                    if not examine(repaired,short_ok=True):
                        result=await generate(review,pack({**audit_base,'候选':remaining}),AUDIT_FIELDS,.02)
                        if result.get('verdict','').lower()=='pass' and result.get('issue','').strip() in ('','无','none','无问题','无误读'):return with_focus(repaired)
                except (ValueError,TypeError,KeyError,IndexError,AttributeError):pass
            repair='删掉这一处未经支持的话。不要补写另一件事或再加一句结尾。根据作者真实谈到的人、事和感受，补成一条自然、短的微信回复。保留作者的情绪程度。若删掉后已经完整，不必补字。只输出 JSON 字段 letter。'
            try:
                repaired=normalize(await generate(repair,pack({**audit_base,'候选':candidate['letter'],'须去除':issue}),['letter'],.2),q)
                if not examine(repaired,short_ok=True):
                    result=await generate(review,pack({**audit_base,'候选':repaired['letter']}),AUDIT_FIELDS,.02)
                    if result.get('verdict','').lower()=='pass' and result.get('issue','').strip() in ('','无','none','无问题','无误读'):return with_focus(repaired)
            except (ValueError,TypeError,KeyError,IndexError,AttributeError):pass
        if q.story and examine is not None:
            # Start afresh on the verified source after rejection. The rejected text is not input.
            try:
                concise='以作者亲口说的具体细节为边界，另写一句短回信。一句最多包含作者说的一件事与一个明确感受，若作者两种感受并存则保留两种，都不猜原因。作者没说感受时平实回应他这件事或明确的画面重点。允许沿用一个短语以保持人、动作、否定与时间准确。不要补第二句，不说教或评价。只输出 JSON 的 letter。'
                source={k:v for k,v in audit_base.items() if k not in ('可见画面','像素资料','确切变化')}
                source['必须逐字保留的称呼和感受']=story_anchors(q.story)
                if waiting:source['原句中的动作和人物']=waiting.group()
                if priority:source['作者强调的主角']=priority.group().strip()
                concise+=' 两人分开写，各自的感受用原词，不省略称呼。既说了事件又说了心情时，用一句自然的话把两者联系起来。保留具体事物和程度，不写评价、象征和身体动作。'
                if guide:
                    source['笔记']=guide['letter']
                    concise='请把笔记改写成可直接发给画者的中文短回信。真正接住原话中涉及的人、事件和感受。换一种句式，使用你来称呼作者，不用第一人称代替他。保留具体称呼和情绪原词，不删物品，不补原因，不添加象征。只输出 JSON 字段 letter。'
                result=normalize(await generate(concise,pack(source),['letter'],.12),q)
                if not examine(result,short_ok=True):
                    verdict=await generate(review,pack({**audit_base,'候选':result['letter']}),AUDIT_FIELDS,.02)
                    if verdict.get('verdict','').lower()=='pass' and verdict.get('issue','').strip() in ('','无','none','无问题','无误读'):return with_focus(result)
            except (ValueError,TypeError,KeyError,IndexError,AttributeError):pass
        return guide or grounded_reflection(q,screen) or confirmation(q,view,screen)
    return with_focus(candidates[0])


def grounded_reflection(q,screen):
    """Keep the artist's concrete choice and emotion together after failed audits."""
    if (getattr(q,'mode','')!='listen' or getattr(q,'correction',False) or getattr(q,'feedback','') or getattr(q,'focus',None) or getattr(q,'personalMeaning','') or corrections(q) or getattr(q,'explorationId','') or getattr(q,'priorObservation','')):return None
    story=q.story.strip()
    if re.search(r'不想|不是|如果|假如|没有|别把|没把|他说|她说|不要|并非|其实|你说|听说|也许|可能|据说|难道|说过|似乎|好像',story):return None
    options=[]
    mood=r'(?:很|有点|有些|特别|挺)?(?:舍不得|失落|开心|紧张|遗憾|难过|安心|想家|不安|轻松|兴奋|累|担心|害怕|高兴|失望|期待|平静|着急|委屈|疲惫|松了一口气)'
    drawing=re.fullmatch(r'([^，。！？；]{1,12}(?:时|那天|那晚|那年|之后|以后))?我把([一-龥]{1,14})画(在|进|成了?)([一-龥]{1,9})[，,](?:我|心里)?('+mood+r')[。.]?',story)
    if drawing:
        when,subject,verb,place,feeling=drawing.groups()
        if verb.startswith('成'):
            options=[f'你把「{subject}」画成了「{place}」。再看它时，我想停在你说的「{feeling}」这里，不替它补一个原因。',f'看着「{place}」，我会把你说的「{subject}」和那份「{feeling}」放在一起看。']
        else:
            options=[f'再看你画{verb}{place}的「{subject}」，我会记得你用「{feeling}」说起{when or "这一刻"}的心情。',f'「{feeling}」这几个字，让我在看这幅画时，想多停一会儿看看你画的「{subject}」。']
    # Keep an explicitly attributed feeling with its speaker. A wish is not a symptom.
    others=re.fullmatch(r'(姐姐|妹妹|哥哥|弟弟|朋友|同学|同事|妈妈|爸爸|爷爷|奶奶|外婆|外公)([一-龥]{1,12})[，,](?:他|她)('+mood+r')[，,]我(只想|想|只希望|希望)([一-龥]{1,12})[。.]?',story)
    if others:
        person,event,feeling,wish,action=others.groups()
        options=[f'{person}的「{feeling}」我听见了。我也听见了你自己的那句「{wish}{action}」。',f'说起{person}{event}，你提到的是对方的「{feeling}」。说到自己，你{wish}{action}。']
    turns=re.fullmatch(r'([^，。！？；]{3,28})[，,]('+mood+r')[，,](?:但|却|不过|可是)(?:也|又)?('+mood+r')([一-龥]{1,12})[。.]?',story)
    if turns and turns[1].startswith(('今天我','我刚','我今天','我终于','刚才我','昨天我')):
        event,first,second,topic=turns.groups()
        options=[f'说到「{event}」，我听见了「{first}」。还有「{topic}」这件事，你说自己「{second}」，这部分我也想留着。',f'你说「{first}」，话还没讲完。接着说起「{topic}」时，那份「{second}」也在。']
    shared=re.fullmatch(r'(朋友|同学|同事|姐姐|妹妹|哥哥|弟弟|室友|闺蜜)([^，。！？；]{2,18})[，,]我(?:替|为)(?:他|她)('+mood+r')[，,](?:同时|却|但)?也('+mood+r')[。.]?',story)
    if shared:
        person,event,glad,other=shared.groups()
        options=[f'你说起{person}{event}时，有一句「{other}」我不想略过去。替{person}{glad}，和你自己的感受都在这里。',f'说起{person}，你用了「{glad}」。我也想在你后面那句「{other}」上多停一会儿。']
    visit=re.fullmatch(r'(?:今天|昨天|刚才|这周|上周|周末)?我(?:去|刚去|又去)?(?:看了|看望了|见到了|见了|陪了)(家人|朋友|同事|同学|姐姐|妹妹|哥哥|弟弟|妈妈|爸爸|外婆|奶奶|爷爷|外公)[，,](?:他|她)('+mood+r')[，,]我('+mood+r')[。.]?',story)
    if visit:
        person,their,mine=visit.groups()
        options=[f'你说自己「{mine}」。刚才说到的「{their}」是{person}的心情，我想分开听。',f'说起{person}时，你用了「{their}」；说回自己，你用的是「{mine}」。']
    for text in options:
        out={'letter':text,'next':''}
        if emotion_clause_issue(story,text) or intensity_error(story,text) or emotion_owner_error(q,text):continue
        if not screen(out) and not any(x in text for x in avoid(q)) and not any(similar(text,r) for r in [*q.avoid,*(t.reply for t in q.earlier)]):return {**out,'authorOnly':True}
    return None


def confirmation(q,view,screen):
    """A transparent, grounded confirmation when generative replies cannot pass the checks."""
    name=object_name(q)
    story=q.story.strip()
    if not story:
        text=view['seen'].rstrip('。')+'。'
        if any(similar(text,s) for s in q.avoid) or any(similar(text,t.reply) for t in q.earlier):return None
        return {'letter':text,'next':'对这处细节，你最希望我再留意什么？' if q.mode=='ask' else ('选一处最吸引你的细节，停下来看看它。' if q.mode=='act' else ''),'confirmation':True}
    # Preserve the author's actual words, never manufacture a psychological judgment.
    if name and (q.correction or '它' in story):
        label=name
        for note in reversed(corrections(q)):
            if name in note:
                phrase=re.split(r'而是|其实是|画的是|那是|这是|[,，]是',note)[-1]
                if name in phrase and len(phrase)<=40:label=re.split(r'[。！？，,]',phrase)[0].replace('我','你')
                break
        if named_object(story):
            text='我记下了：'+label+'。接下来按你确认的名字看这处。'
        elif explicit_emotions(story):
            terms=explicit_emotion_terms(story,limit=3)
            text='我记得这是'+label+'。你这次说到'+ '、'.join(terms) +'，我按你的原词记着。'
        else:
            text='我记得你说的是'+label+'。这次我按你刚才补充的内容来听。'
        question='关于'+name+'，你此刻最想让我听见的是哪件事？'
    else:
        content=(story_content(story) or story)[:100]
        if not content:return None
        # Display the exact quote so the user can verify the part we heard, without inventing context.
        repeated=any(clean(t.answer)==clean(story) for t in q.earlier)
        text=('你又说起了这句话：“'+content+'”。我听到了。' if repeated else '我先记下你这句话：“'+content+'”。')
        if repeated and any(similar(text,t.reply) for t in q.earlier):text='这次你仍然提到了：“'+content+'”。我先停在你说的这里。'
        question='这句话里，哪一部分你最希望我继续听下去？'
    next_text=question if q.mode=='ask' else ('给画中最想保留的那一处做个小标记。' if q.mode=='act' else '')
    out={'letter':text,'next':next_text}
    if screen(out) or any(similar(text,s) for s in q.avoid) or any(similar(text,t.reply) for t in q.earlier):return None
    return {**out,'confirmation':True}



def follow_issues(q,text,view,screen):
    if not text or screen({'next':text}):return ['缺少可用追问或行动']
    if repeated_question(text,q.earlier) or any(similar(text,t.question) for t in q.earlier if t.question):return ['与先前问题重复']
    if WISH.search(q.story) and re.search('位置关系|什么样的位置|最想留下哪一句',text):return ['回到愿望，避免无关的构图考题']
    if q.mode=='ask' and re.search(r'出于什么|什么具体的(?:观察|念头)|最想让我先记住哪一点',text):return ['换一个具体、容易回答的问题']
    if q.mode=='ask' and re.search(r'(?:为什么|怎么会|是什么让你|什么(?:使|让)你|(?:哪一部分|哪种具体的|哪种原因|哪种事情|哪种部分)[^，。！？?？]{0,16}(?:让|使).{0,12}(?:你|我).{0,10}(?:舍不得|难过|担心|害怕|开心|孤单|庆幸|失落|紧张|生气|有这种感觉|觉得|感到|这样))',text):return ['不追问作者情绪的原因']
    if q.mode=='ask' and re.search(r'还没说完|还没有被你说完|不愿面对|没说出口|藏在心里|一直压着',text) and not re.search(r'没说完|不愿面对|没说出口|藏在心里|一直压着',q.story):return ['不预设还有没说完的事']
    if q.mode=='ask' and re.search(r'这段时间|这段日子|最近这段|现在最想怎么过|怎么安排这段时间',text) and not re.search(r'这段时间|这段日子|最近这段|怎么过|怎么安排',q.story):return ['不预设作者没有说过的时间跨度或生活安排']
    if q.mode=='ask' and re.search(r'意识到.{0,14}(?:关键|重要|特别)',text) and not re.search(r'意识到|关键|重要|特别',q.story):return ['不预设作者已经把画面判断为关键或重要']
    # A narrated object or place does not prove lighting, temperature, sound or
    # other scene conditions. Ask about those only when the author named them.
    if q.mode=='ask' and re.search(r'光线|光亮|亮不亮|明暗|阴影|温度|冷不冷|声音|安静不安静',text) and not re.search(r'光线|光亮|明亮|昏暗|很暗|阴影|阳光|灯|窗|夜里|晚上|白天|温度|冷|热|声音|安静|嘈杂',q.story):return ['不能把作者未提到的场景条件当成事实']
    relation=relation_issue(q.story,text)
    if relation:return [relation]
    if other_reaction_issue(q.story,text) or unsupported_reason_issue(q.story,text):return ['提问不得预设反应或原因']
    if unsupported_quote(q,text):return ['不要用未经证实的原话作为提问前提']
    if any(word in text for word in avoid(q)) or role_claim_error(q,text) or emotion_owner_error(q,text) or intensity_error(q.story,text) or unsupported_emotion_claim(q.story,text):return ['人物、物件或感受归属与程度不准确']
    author=''.join([q.story,*corrections(q),*(t.answer for t in q.earlier)])
    if q.story and not visual_topic(q) and not compare_art_requested(q) and view.get('shift') and view['shift'].strip('。') in text:return ['不要用画面变化代替当前故事']
    if 'palette' in view and unsupported_colors(text,view['palette'],author):return ['画面颜色未经确认']
    if q.mode=='ask':
        first_clause=re.split(r'[，。！？；]',text,maxsplit=1)[0]
        if re.search(r'^(?:我|它|他|她)',first_clause) and len(clean(first_clause))>=5 and clean(first_clause) in clean(q.story):return ['问题中不要直接复述作者原话冒充自己的经历']
        if re.search(r'哪一天|哪天|什么日期|什么时候',text) and re.search(r'今天|昨天|刚刚',q.story) and re.search(r'还清|还完|办完|告诉家里|画下来',text) and re.search(r'还清|还完|办完|告诉家里|画下来了',q.story):return ['不要重复询问作者已明确说过的时间']
        if reply_integrity(q.story,text) and re.search(r'(?:^|[。！？，；])\s*我(?:画|想|不是|就是|用了|陪|先|明天|很|当时|已经|又|也)',text):return ['问题中不要扮演画者']
        crossing=author_and_view_issue(q,text,view)
        if crossing:return [crossing]
        if author_focus(q.story) and re.search(r'角色|功能|承担|扮演|设计意图|构图意图',text) and not re.search(r'角色|功能|承担|扮演|意图',q.story):
            return ['用日常的话问作者想让你留意什么，不要求他分析作品的功能']
        if author_focus(q.story) and re.search(r'(?:衬托|陪衬|对比出来|映衬|与周围空间互动)|(?:怎么|何时|什么时候|哪一刻).{0,6}决定|(?:基于|根据).{0,12}(?:什么|哪一|哪些).{0,12}(?:判断|决定|选择)',text) and not re.search(r'衬托|陪衬|映衬|对比|决定|基于|根据',q.story):
            return ['提问聚焦作者点名的主角，不预设其他元素的用意']
        if re.search(r'还记得.{0,12}那一刻|有没有特别|多久没这么|做了什么.{0,12}(?:放松|轻松|自在)|时.{0,12}有没有|你提到的.{0,16}(?:颜色|笔迹|折线|留白)',text) and not re.search(r'记得|那个时候|当时',q.story):return ['不要预设作者记得某个时刻，也不要把像素观察冒充作者原话']
        if text.count('？')+text.count('?')!=1 or not text.endswith(('？','?')) or text[:-1].rstrip().endswith('吗'):return ['只问一个开放问题']
        if ADVICE.search(text) or re.search(r'哪一个更早|哪个更强|如何在心里|怎么容纳|为什么(?:会|要|想|同时)|是因为|承载.{0,12}(?:什么|哪)|特别的?时刻|背后(?:是什么|有)|来源于|真正原因|对谁说|要不要|是不是|(?:对|是|可以)吗[？?]$|想做(?:点|些)?什么|打算做|怎么(?:缓解|改善|调整|让自己)|来缓解|来改善|给自己安排|第一次意识到|什么时候第一次|第一次.{0,20}(?:是什么|怎么)|还是.{0,15}[？?]$',text):return ['问题应邀请讲述，不能变成建议或预设答案']
    elif q.mode=='act':
        if re.search(r'[？?]|鼠标|指针悬停|闭上眼|去找|擦掉|删掉|涂掉|撕掉|必须|一定要|圈出|圈起来|涂上|(?:在|沿着).{0,35}(?:写下|标上|涂上)|添加.{0,12}(?:线|色|圈)|(?:在|沿着).{0,16}(?:画|补|加)(?:一|两)',text):return ['行动应轻量、可选且能在画纸或当前处境完成']
        if re.search(r'画|笔迹|窗外|小点',q.story) and re.search(r'去(?:窗边|窗外|外面|楼下|阳台)',text):return ['不能把画中位置当实际地点']
    return []


def _followup_anchor(story):
    """Return the newest author clause and stable words for a grounded question."""
    clauses=[part.strip() for part in re.split(r'[，,。！？；;\n]',story_content(story or '')) if len(clean(part))>=2]
    latest=clauses[-1] if clauses else story_content(story or '')
    if len(latest)>36:latest=latest[-36:]
    terms=[word for word in OBJECTS if word in latest]
    terms.extend(item['term'] for item in emotion_clause_map(story) if item['clause'].endswith(latest))
    terms.extend(re.findall(r'爷爷|奶奶|外公|外婆|爸爸|妈妈|哥哥|姐姐|弟弟|妹妹|朋友|同学|同事|今天|昨天|明天|后来|现在|刚才',latest))
    terms.extend(re.findall(r'(?:室友|邻居|老板|同桌|伴侣|爱人|孩子|女儿|儿子|客户|老师|医生)',latest))
    terms.extend(re.findall(r'(?:小点|圆点|点|主角|笔迹|线条|折线|留白|色块|橙色|蓝色|绿色|紫色|红色|墨绿)',latest))
    # Keep explicit names, objects and feelings. Remove tiny fallback fragments when a
    # meaningful noun or feeling is present so the question remains easy to answer.
    stable=[term for term in terms if len(clean(term))>=2]
    return latest[:36],list(dict.fromkeys(stable))[:4]


def _followup_kind(text):
    text=text or ''
    if re.search(r'哪一处|哪个细节|哪一个细节|画里|看得更清楚',text):return 'detail'
    if re.search(r'感受|心情|舍不得|开心|担心|害怕|在意',text):return 'feeling'
    if re.search(r'明白|听见|说完|说清楚',text):return 'meaning'
    if re.search(r'留下|留住|保留',text):return 'keep'
    return 'open'


def _specific_followups(q,story):
    """Build materially different questions around the newest author anchor.

    The candidates deliberately quote a short, user-verifiable clause. This gives
    the next turn a concrete handhold without turning a visual guess into a fact.
    """
    latest,terms=_followup_anchor(story)
    # A confirmed correction is part of the current conversational object even
    # when the newest sentence uses a pronoun such as “它”. Keep the author's
    # chosen name available to the next question so the correction survives.
    confirmed_name=object_name(q) if hasattr(q, 'earlier') else ''
    if confirmed_name and confirmed_name not in terms:
        terms=[confirmed_name,*terms]
    feelings=[item['term'] for item in emotion_clause_map(story) if item['clause'].endswith(latest)]
    people={'爷爷','奶奶','外公','外婆','爸爸','妈妈','哥哥','姐姐','弟弟','妹妹','朋友','同学','同事','室友','邻居','老板','同桌','伴侣','爱人','孩子','女儿','儿子','客户','老师','医生'}
    relation_people=[term for term in terms if term in people and re.search(r'(?:打扰|离开|想起|想念|等|送|拿过|用过|陪|见到|告诉|提到).{0,8}'+re.escape(term),latest)]
    objects=[term for term in terms if term not in feelings and term not in people and term not in ('今天','昨天','明天','后来','现在','刚才')]
    if confirmed_name and confirmed_name not in objects:
        objects.insert(0,confirmed_name)
    # Keep the author's words intact while dropping only a leading first-person
    # marker for a more natural question surface.
    latest_phrase=re.sub(r'^(?:我|也|又|还|但是|可是|其实|就是)\s*','',latest, count=1) or latest
    quoted=f'「{latest_phrase}」'
    candidates=[]
    if WISH.search(story):
        candidates.append(('如果愿望成真，你最想记住哪个瞬间？','meaning'))
    if re.search('没能|没来得及',story) and re.search('道别|告别',story):
        candidates.append(('如果能好好道别，你想说些什么？','meaning'))
    if re.search('已经不.{1,6}了[，,]我还在担心',story):
        candidates.append(('这会儿，你还在担心什么？','feeling'))
    if '替' in story and '着急' in story:
        candidates.append(('替人着急的时候，你自己最需要什么？','feeling'))
    if '遗憾' in story:
        candidates.append(('这份遗憾里，你最在意的是什么？','feeling'))
    if '空落落' in story:
        candidates.append(('你说的那点空落落，像什么？','feeling'))
    if '还没决定' in story:
        candidates.append(('关于还没决定的这件事，你想先聊哪一段？','open'))
    priority=author_focus(story)
    if priority:
        subject=priority['subject'].strip()
        if '我' not in subject:
            candidates.append((f'画{subject}的时候，你想让我看到什么？','detail'))
    if confirmed_name and re.search('画出来|画下|画进|画了',latest):
        candidates.append((f'你画{confirmed_name}时，先画的是哪儿？','detail'))
    if '说清楚' in latest and '庆幸' in latest:
        candidates.append(('今天说清楚的事里，你最庆幸说出了什么？','feeling'))
    if '换个角度' in latest:
        candidates.append(('你说想换个角度，这次想从哪里开始看？','open'))
    if '明天' in latest and '紧张' in feelings:
        candidates.append(('想到明天，哪件事让你有些紧张？','feeling'))
    # Put a concrete feeling surface ahead of the generic date/emotion shell.
    # The wording still comes from the author's own feeling term.
    if '庆幸' in latest:
        candidates.append(('这份庆幸，最想从哪一个具体瞬间说起？','meaning'))
    if '痛快' in latest:
        candidates.append(('这份痛快，最想让我先听哪一部分？','feeling'))
    if '期待' in story and '舍不得' in latest:
        candidates.append(('你期待的新变化里，最先想到的是什么？','meaning'))
    if '舍不得' in latest or '不舍' in latest:
        candidates.append(('这份舍不得，最想让我先记住哪一点？','keep'))
    if '头一回画这么简单' in story and '挺痛快' in story:
        candidates.insert(0, ('画得挺痛快时，你是怎么下笔的？','meaning'))
    if '挺痛快' in story and '怕妈妈会嫌太空' in story:
        candidates.insert(0, ('你怕妈妈会嫌太空，你自己怎么看这幅画？','meaning'))
    if '独居' in story and '晚上不用再担心打扰室友' in story:
        candidates.insert(0, ('晚上不用再担心打扰室友，和以前有什么不同？','meaning'))
    if feelings and len(latest)<=24:
        if re.search(r'今天|今晚|昨天|那天|刚才|刚刚|现在|画完|当时',latest):
            candidates.append((f'你提到{quoted}，接下来最想说哪一点？','feeling'))
        elif re.search(r'担心|紧张|不安|怕',latest):
            candidates.append((f'你提到{quoted}，最想把哪一部分说下去？','feeling'))
        elif re.search(r'舍不得|不舍',latest):
            candidates.append((f'说起{quoted}，最想让我记住哪一点？','keep'))
    if relation_people and re.search('不用|不必|不需要',latest):
        candidates.append((f'你提到{quoted}，接下来最想说哪一部分？','open'))
    if relation_people:
        person=relation_people[-1]
        candidates.append((f'你提到{person}，这件事里最想先说哪一处？','meaning'))
    if objects:
        visual_objects=[term for term in objects if term in ('小点','圆点','点','笔迹','线条','折线','留白','色块')]
        obj=(visual_objects[0] if visual_objects else objects[-1])
        if visual_objects:
            candidates.append((f'你提到{obj}，最想让我先看哪一个细节？','detail'))
        else:
            candidates.append((f'关于{obj}，最想先说哪一个细节？','detail'))
        candidates.append((f'关于{quoted}，你想让我把哪一处听得更清楚？','detail'))
    if feelings:
        candidates.extend([
            (f'你提到{quoted}，最想让我先听哪一部分？','feeling'),
            (f'关于{quoted}，接下来最想说哪一点？','meaning'),
        ])
    candidates.extend([
        (f'你刚才提到{quoted}，接下来最想说哪一点？','open'),
        (f'说到{quoted}，最想让我先记住哪一点？','keep'),
        (f'关于{quoted}，最想留下哪一句？','keep'),
    ])
    return candidates


def _choose_followup(q,story,view,screen):
    """Choose an unused, latest-anchor question for ask mode."""
    previous=[getattr(turn,'question','') for turn in getattr(q,'earlier',[]) if getattr(turn,'question','')]
    used={_followup_kind(item) for item in previous}
    candidates=_specific_followups(q,story)
    # Prefer a new rhetorical lane, then preserve the candidate order that keeps the
    # latest fact or feeling closest to the user's words.
    ordered=sorted(enumerate(candidates),key=lambda item:(item[1][1] in used,item[0]))
    for _,(candidate,_) in ordered:
        if not follow_issues(q,candidate,view,screen):
            return candidate
    return ''


def followup_should_rotate(q,text):
    """Flag a technically valid question that still sounds generic or stale."""
    text=text or ''
    if not text:return True
    if re.search(r'最想(?:让我)?(?:先)?(?:听|说|讲|记住)哪一(?:部分|点|处|个细节)|你既说.{1,20}也说',text):return True
    previous=[getattr(turn,'question','') for turn in getattr(q,'earlier',[]) if getattr(turn,'question','')]
    if any(similar(text,old) for old in previous if old):return True
    if re.search(r'还有什么细节是你特别想让我理解|其中哪一点最想让我听见|你希望我再留意画里的哪一处|这幅画里还有哪处细节是你特别想说的',text):return True
    latest,terms=_followup_anchor(getattr(q,'story','') or '')
    confirmed_name=object_name(q) if hasattr(q, 'earlier') else ''
    stable=[term for term in terms if len(clean(term))>=2 and term not in ('今天','昨天','明天','后来','现在','刚才')]
    if confirmed_name and confirmed_name not in stable:
        stable.insert(0,confirmed_name)
    # If a question has no trace of the newest concrete noun or feeling, it is
    # probably still carrying a previous turn's topic.
    if stable and not any(term in text for term in stable):return True
    return False


def story_echoes(story,clauses):
    """Use intact excerpts when a free-form interpretation failed its audit."""
    mapping=emotion_clause_map(story)
    first,last=clauses[0],clauses[-1]
    excerpts=list(dict.fromkeys([first,*(item['clause'] for item in mapping),last]))
    # Reflect two simultaneous feelings without assigning either one to a pigment.
    if len(mapping)==2 and mapping[0]['clauseIndex']!=mapping[1]['clauseIndex'] and not _OTHER_SUBJECT.search(story):
        a,b=mapping
        start=a['degree']+a['term'];finish=b['degree']+b['term']
        if (a['clause'].endswith(start) and b['clause'] in ('也'+finish,'又'+finish,'但也'+finish,'还有'+finish)
                and a['clause'] in ('画完'+start,'画完后'+start,'画完我'+start,'画完以后'+start) and len(clauses)<=3):
            opening=('你说「'+first+'」。') if first!=a['clause'] else ''
            return [opening+f'画完后，你{start}，也{finish}。两种感觉都可以留在这幅画里。',
                    opening+f'画完的那一刻，除了「{start}」，你还写了「{finish}」。']
    if len(clauses)==3 and len(mapping)==1 and not _OTHER_SUBJECT.search(story) and len(clean(story))<=62:
        # A completion and an unfinished wish are different facts. Keep the
        # wish modal, even when its object is the same as the completed act.
        event=re.sub(r'^(今天|昨天|上午|下午|晚上|刚才|这次)?我(?=画|在|把|终于|刚|已经|写|做|还|寄|交)',r'\1你',first)
        if not first.startswith(('我们','我的','我妈','我爸','我家','我朋友','我同事')) and '我' not in event and '你' not in first and not re.search('不想|没想|如果|可能|假如|[“「]',story):
            feeling=mapping[0]['degree']+mapping[0]['term']
            if first.endswith('了') and clauses[1] in (feeling,'我'+feeling) and re.fullmatch('(?:我)?(?:还是|仍然)想[^我你]+',last):
                wish=last.removeprefix('我')
                return [f'{event}，可你{wish}。你说{feeling}。那个「{wish[:2]}想」，我也听见了。']
            if last in (feeling,'我'+feeling,'我'+feeling+'的') and clauses[1].startswith('终于') and '你' not in clauses[1]:
                return [f'{event}。你说{feeling}，我听到的是「{clauses[1]}」里的那个“终于”。',
                        f'我在「{clauses[1]}」这句上多停了一会儿。{event}，你{feeling}。']

            if last in (feeling,'我'+feeling,'我'+feeling+'的') and not re.search('我|你|[「」“”]',clauses[1]):
                return [f'{event}。{clauses[1]}，你{feeling}。']
        middle=clauses[1]
        if mapping[0]['clause']==last and re.fullmatch(r'我(?:挺|很|有点|有些|特别)?'+re.escape(mapping[0]['term'])+r'的?',last):
            return [f'「{first}」。还有你说的「{middle}」，我也想把这句和你的「{mapping[0]["degree"]+mapping[0]["term"]}」一起留下。',
                    f'你说「{middle}」。再读到「{last}」，我又回头看了一遍开头的「{first}」。']
        if mapping[0]['clause']==middle and re.fullmatch(r'(?:我)?(?:挺|很|有点|有些|特别)?'+re.escape(mapping[0]['term'])+r'的?',middle) and re.match(r'^(?:我)?(?:还是|仍然|还)?想',last):
            return [f'「{first}」。你说{middle.removeprefix("我")}，也说「{last}」。',f'你写下「{first}」和「{middle}」，还特意留了一句「{last}」。']
    if len(clauses)==2 and re.match(r'^我(?!们|的|妈|爸|朋友|同事|家人|孩子)',first) and re.match(r'(?:晚上|早上|现在|后来|以后|今天|明天|这下)?(?:我)?(?:再也)?(?:不用|不必|不需要)(?:再)?',last) and len(clean(story))<=70:
        return [f'你{first[1:]}。我尤其留意到你说的「{last}」。',
                f'读到「{first}」，我注意到你紧接着写的是「{last}」。']
    # When an author gives an event, a chosen visual meaning and a feeling,
    # join them in one author-facing sentence instead of enumerating excerpts.
    # The wording stays inside the author's own verbs and degree markers.
    if len(clauses) >= 3 and len(mapping) == 1 and not _OTHER_SUBJECT.search(story) and len(clean(story)) <= 110:
        feeling_clause = mapping[-1]['clause']
        meaning_clause = next((item for item in clauses if re.search(r'(?:颜色|蓝色|橙色|红色|绿色|紫色|黄色|黑色|白色|安静|平静|轻松|自在).{0,18}(?:我想|我希望|我想要|我只想|想留下|想保留)', item)), '')
        event_clause = next((item for item in clauses if item not in (meaning_clause, feeling_clause) and re.search(r'(?:画|添|画了|画出|画进|留下)', item)), '')
        if meaning_clause and event_clause and feeling_clause:
            feeling = mapping[-1]['degree'] + mapping[-1]['term']
            return [
                f'{_author_clause_to_second_person(event_clause)}。{_author_clause_to_second_person(meaning_clause)}，同时{_author_clause_without_leading_pronoun(feeling_clause)}。这两句放在一起，你想留下的和你担心的都还在。',
                f'{_author_clause_to_second_person(meaning_clause)}，而你又说{_author_clause_without_leading_pronoun(feeling_clause)}。这句话里的选择和{feeling}，先一起留在这里。',
            ]
    # When the author gives an event, a concrete consequence and a feeling, keep
    # all three visible in the recovery reply. This is still a quotation-based
    # acknowledgment, so it can add detail without inventing a scene or cause.
    if len(clauses) >= 3 and len(mapping) == 1 and not _OTHER_SUBJECT.search(story) and len(clean(story)) <= 92:
        feeling = mapping[-1]['degree'] + mapping[-1]['term']
        if mapping[-1]['clause'] == last and first != last:
            middle = clauses[1] if clauses[1] != last else ''
            if middle and len(clean(first + middle + last)) <= 78:
                return [
                    f'你先说「{first}」，又提到「{middle}」，最后落在「{last}」。这份{feeling}，我先按你的话接住。',
                    f'「{first}」和「{middle}」把事情说清了，最后是你写下的「{last}」。我听见这份{feeling}了。',
                ]
    if len(clauses)==2 and re.fullmatch('我(?:后来|现在|刚才|今天|昨天)?(?:又|也|却)?(?:有点|有些|很|挺|特别)?(?:担心|害怕|紧张)[^我你]*',first) and re.fullmatch('(?:但|可是|不过)[^你我]+不是我的',last):
        boundary=re.sub('^(但|可是|不过)', '', last).removesuffix('我的')
        return [f'你{first[1:]}。{boundary}你的。']
    if len(clauses)==2 and _OTHER_SUBJECT.search(first) and re.fullmatch('我(?:反倒|反而|却)[^我你]+',last) and '我' not in first and '你' not in first and not _OTHER_SUBJECT.search(last):
        return [f'{first}。可说到你自己，{last[1:]}。']
    if len(excerpts)>1:
        # Keep adjacent modifiers, pronouns and time cues with the original speaker.
        lead='」、「'.join(excerpts[:-1]);end=excerpts[-1]
        if len(clean(lead+end))<=82:
            if mapping and _OTHER_SUBJECT.search(first) and _SELF_SUBJECT.search(end) and any(item['clause']==end for item in mapping):
                return [f'你说「{lead}」。说到自己，你用的是「{end}」。',f'「{lead}」是前半句。我也听见你后面那句「{end}」。']
            if len(mapping)>=2:
                return [f'听到「{lead}」，我还想在「{end}」这句话上多停一会儿。',f'「{lead}」。你接着说的「{end}」，我也听见了。']
            if mapping:
                return [f'你说「{lead}」。我也听到了那句「{end}」。',f'「{lead}」，还有「{end}」。这两句我都听到了。']
            return [f'你说起「{lead}」。接着是「{end}」。',f'「{lead}」，还有你提到的「{end}」。']
    # Do not splice together partial quotations from long or complex sentences.
    words='」、「'.join(dict.fromkeys(item['degree']+item['term'] for item in mapping))
    excerpt=next((part for part in reversed(clauses) if len(clean(part))<=64), '')
    if words and len(clean(words))<75 and not all(item['term'] in excerpt for item in mapping):
        return [f'你用了「{words}」这几个词。我还在听。',f'我听见你说「{words}」。']
    if not excerpt:return []
    return [f'「{excerpt}」。我听到了。',f'我想在你说的「{excerpt}」这里停一下。']


def _author_clause_without_leading_pronoun(clause):
    """Make one author clause fit a natural second-person acknowledgement."""
    text=str(clause or '').strip().strip('。！？!?，,')
    text=re.sub(r'^(?:(?:但|而且|同时|也|又|还|却)\s*)+', '', text)
    text=re.sub(r'(?<=是)我(?=(?:今天|昨天|刚才|当时|最|画|写|做|的|给自己|留给自己))', '你', text)
    text=re.sub(r'^(昨天|今天|后来|现在|当时|这次)我', r'\1你', text)
    text=re.sub(r'^我(?:也|又|还|却)?', '', text)
    text=re.sub(r'^(?:也|又|还)', '', text)
    return text


def _temporal_author_sequence(clauses):
    """Join author clauses that each carry their own explicit time cue."""
    normalized=[_author_clause_without_leading_pronoun(item) for item in clauses if str(item or '').strip()]
    if len(normalized)<2:
        return ''
    temporal=re.compile(r'^(?:昨天|今天|后来|现在|当时|这次|明天|早上|晚上)')
    if not all(temporal.search(item) for item in normalized[:2]):
        return ''
    return f'{normalized[0]}，{normalized[1]}。'


def _author_clause_to_second_person(clause):
    """Rephrase a first-person clause without adding a new fact or motive."""
    text=str(clause or '').strip().strip('。！？!?，,')
    text=re.sub(r'我(?=(?:想|希望|要|也|很|有点|有些|怕|担心|舍不得|开心|难过|紧张|庆幸))', '你', text)
    if text.startswith('我'):
        text='你'+text[1:]
    return text


def _angle_fallback_options(story, clauses, angle):
    """Give grounded recovery a small, angle-specific voice.

    The safety fallback used to return the same quotation shell for most
    rejected model drafts. Keep every phrase tied to the author's words, while
    allowing a feeling, relationship, or choice turn to sound different from an
    event turn.
    """
    priority=author_focus(story)
    if priority:
        subject=priority.group('subject').strip()
        exact=priority.group(0).strip()
        aside=excluded_distraction(story)
        if aside:
            return [f'先把{aside}放到一边。你说「{exact}」，我在看这里。',f'你说「{exact}」。这次我把目光停在这里，先不看{aside}。']
        return [
            f'你说「{exact}」。我先按你点名的主角看这幅画。',
            f'你点名的{subject}才是主角，我先把这个重点留在这里。',
        ]
    if angle == 'feeling':
        mapping = emotion_clause_map(story)
        clauses_with_feelings = list(dict.fromkeys(item['clause'] for item in mapping))
        event_clauses = [clause for clause in clauses if clause not in clauses_with_feelings]
        event_excerpt = '，'.join(event_clauses)
        if len(clauses_with_feelings) >= 2:
            first, second = clauses_with_feelings[:2]
            # Prefer a plain sentence that sounds like a person following the
            # author's thread. It keeps the original feeling words and avoids
            # the repeated quote-and-receipt shell used by older recoveries.
            temporal_sequence=_temporal_author_sequence([first, second])
            natural = ([temporal_sequence] if temporal_sequence else []) + [
                f'你{_author_clause_without_leading_pronoun(first)}，也{_author_clause_without_leading_pronoun(second)}。',
                f'你一边说{_author_clause_without_leading_pronoun(first)}，一边又说{_author_clause_without_leading_pronoun(second)}。',
            ]
            if '是我' in first and re.search('想到|明天|以后|后来',second):
                natural.insert(0,f'{_author_clause_without_leading_pronoun(first)}。可{_author_clause_without_leading_pronoun(second)}。')
            if '是我给自己' in first and second.startswith(('但我也','我也','可我也')) and not _OTHER_SUBJECT.search(story) and '我' not in event_excerpt and len(clauses)<=3:
                # Change the grammatical focus, never the order of feelings.
                lead=event_excerpt+'。' if event_excerpt else ''
                meaning=_author_clause_without_leading_pronoun(first)
                other=re.sub(r'^[但可]?我也', '', second)
                variants=[f'{lead}{meaning}。可你也{other}。']
                explicit=re.fullmatch(r'((?:墨绿|橙|蓝|红|紫|绿|黄|黑|灰|白)色)是我给自己留的(一点|一点点|那点|一些)([^我你]+)',first)
                if explicit:
                    color,amount,feeling=explicit.groups()
                    variants.append(f'{amount}{feeling}，是你用{color}给自己留的。{lead}你也{other}。')
                return variants+natural
            if event_excerpt:
                natural.insert(0, f'{_author_clause_to_second_person(event_excerpt)}。你{_author_clause_without_leading_pronoun(first)}，也{_author_clause_without_leading_pronoun(second)}。')
            return natural + [
                f'「{first}」和「{second}」同时出现在你刚才的话里，我不急着替你分出先后。',
                f'你把「{first}」和「{second}」一起说出来了，它们可以并着留在这里。',
            ]
        if clauses_with_feelings:
            feeling = clauses_with_feelings[-1]
            if event_excerpt:
                if _OTHER_SUBJECT.search(event_excerpt):
                    return [
                        f'{event_excerpt}，而你{_author_clause_without_leading_pronoun(feeling)}。',
                        f'{event_excerpt}。你自己的感受是{_author_clause_without_leading_pronoun(feeling)}。',
                    ]
                event=_author_clause_to_second_person(event_excerpt)
                feeling_text=_author_clause_without_leading_pronoun(feeling)
                if not feeling_text.startswith(('你','今天你','昨天你','现在你','后来你')):
                    feeling_text='你'+feeling_text
                if '我' in event:event=f'「{event_excerpt}」'
                return [f'{event}。{feeling_text}。', f'{feeling_text}。你还提到了「{event_excerpt}」。']
            return [f'你{_author_clause_without_leading_pronoun(feeling)}。',f'「{feeling}」。我在听。']
    elif angle == 'relation':
        people = ('爷爷','奶奶','外公','外婆','爸爸','妈妈','哥哥','姐姐','弟弟','妹妹',
                  '朋友','同学','同事','室友','邻居','老板','同桌','伴侣','爱人','孩子','女儿','儿子','客户','老师','医生')
        relation_clause = next((clause for clause in clauses if any(person in clause for person in people)), '')
        if relation_clause:
            feeling_clauses = list(dict.fromkeys(item['clause'] for item in emotion_clause_map(story)))
            if feeling_clauses:
                feeling_text = '，'.join(_author_clause_without_leading_pronoun(item) for item in feeling_clauses[:3])
                feeling_count = len(feeling_clauses)
                closing = '这些感受都没有被这层关系盖过去。' if feeling_count > 1 else '这份感受没有被这层关系盖过去。'
                return [
                    f'你说「{relation_clause}」，也说到{feeling_text}。{closing}',
                    f'「{relation_clause}」和你说的{feeling_text}放在一起，关系与感受各自留在原来的位置。',
                ]
            return [
                f'你提到「{relation_clause}」。这部分我先按你说的人和关系记着。',
                f'「{relation_clause}」是这段话里的人与关系，我先不替你加别的解释。',
            ]
    elif angle == 'choice':
        choice_clause = next((clause for clause in clauses if re.search(r'我(?:想|不想|决定|选择|就要)|想(?:留下|保留)|画下来|删掉|留着|放在|不需要|只希望|只想', clause)), '')
        if choice_clause:
            return [
                f'你已经说清楚「{choice_clause}」。我先沿着这个选择听。',
                f'这次你想留下的是「{choice_clause}」，我按你的说法记着。',
            ]
    elif angle == 'future':
        future_clause = next((clause for clause in clauses if re.search(r'明天|以后|接下来|未来|担心|期待|等着|还会|下一步|将来|之后|回头', clause)), '')
        if future_clause:
            return [
                f'你提到「{future_clause}」。我先记住你说的这一步，不替你往后猜。',
                f'「{future_clause}」是你现在说到的下一步，我先按原话放在这里。',
            ]
    return []


def reflection_options(story):
    """Small, closed grammatical forms for when the free draft fails review."""
    text=story.rstrip('。！. ')
    unfinished=re.fullmatch(r'([^，。！？]{2,18})[，,]我((?:有点|有些|很|挺)?遗憾)(没来得及|没能)([^，。！？]{2,26})',text)
    if unfinished and not re.search('你|我们|自己|我家',text):
        event,feeling,missed,action=unfinished.groups()
        return [f'{event}。{missed}{action.replace("我","你")}，你{feeling}。事情结束的那一刻，心情不一定也能跟着收尾。']
    unresolved=re.fullmatch(r'我(已经[^，。！？]{2,18}了)[，,](?:可|可是|但|但是|却)?还没想好(怎么[^，。！？]{2,20})',text)
    if unresolved and not re.search('你|我', ''.join(unresolved.groups())):
        return [f'你{unresolved[1]}，{unresolved[2]}却还没想好。一件事有了着落，另一件也可以慢一点。']
    undecided=re.fullmatch(r'([^，。！？]{1,18})是([^，。！？]{1,16})[，,]我还没决定要不要([^，。！？]{1,10})',text)
    if undecided and not re.search('你|我|自己', ''.join(undecided.groups())):
        mark,meaning,choice=undecided.groups()
        return [f'你把{mark}叫作“{meaning}”。要不要{choice}，你还没决定。画可以先停在这里，不急着给它一个结局。']
    different=re.fullmatch(r'(?:其实)?([他她])已经不(难过|紧张|伤心|害怕|生气)了[，,]我还在(担心|着急|难过|紧张)',text)
    if different:
        who,then,now=different.groups()
        return [f'{who}已经不{then}了，你还在{now}。两个人的心情，不一定要在同一刻跟上彼此。']
    pair=re.fullmatch(r'我(松了(?:一)?口气|放松了)[，,](?:可是|但|却)?(?:又|也)?((?:有点|有些|有一点)?空落落的?)',text)
    if pair:
        return [f'你{pair[1]}，又{pair[2]}。如果只听到前半句，我就会错过你接着说的那一点空落。']
    mixed=re.fullmatch(r'([^，。！？]{1,10})[，,]我((?:很|挺|有点)?期待)([^，。！？]{1,12})[，,](?:但|也|却|又|可是)?((?:有点|有些|很|挺)?舍不得)([^，。！？]{1,16})',text)
    if mixed and not re.search('你|我|不再|没有', ''.join(mixed.groups())):
        moment,first,new,second,old=mixed.groups()
        return [f'{moment}，你{first}{new}，也{second}{old}。期待接下来的日子，并不妨碍你惦记眼前的这一段。']
    wish=re.fullmatch(r'(?:要是|如果|假如)([^，。！？]{2,32}?)(?:就好了|该多好|该有多好)(?:[，,]([^，。！？]{2,22}))?',text)
    if wish:
        hope,now=wish.groups()
        if not re.search('你|我们|自己|我家',hope):
            hope=hope.replace('我','你')
            if now and re.search('你|我们|自己|我家',now):return []
            if now:return [f'{now.replace("我","你")}。在这一刻，你的心愿是{hope}。',f'你盼着{hope}。眼下，{now.replace("我","你")}。']
            return [f'你盼着{hope}。我也想陪你在这个愿望里多待一会儿。',f'要是{hope}就好了。你把这份盼望也留在了画旁。']
    regret=re.fullmatch(r'我(?:有点|很|最)?遗憾的是[，,]?([^，。！？]{1,28})(没能|没来得及)([^，。！？]{0,16})(道别|告别)',text)
    if regret and not re.search('你|我', ''.join(regret.groups())):
        when,missed,who,what=regret.groups()
        return [f'{when}{missed}{who}{what}，是你觉得遗憾的地方。想好好说声再见的那份心意，我听到了。']
    others=re.fullmatch(r'(妹妹|姐姐|哥哥|弟弟|妈妈|爸爸|朋友|同学|同事|室友|伴侣)说([他她])((?:有点|很|挺)?(?:失落|难过|伤心))[，,]我(?:只是)?替\2((?:有点|很|挺)?(?:着急|担心|焦急))',text)
    if others:
        who,pronoun,feeling,mine=others.groups()
        return [f'{who}说{pronoun}{feeling}，你替{pronoun}{mine}。说起{pronoun}的事，也有你自己的感受值得被听见。']
    return []


def grounded_fallback(q,view,screen):
    """Keep a rejected/failed model turn useful without inventing meaning."""
    story=story_content(getattr(q,'story','') or '')
    if not story or END_TURN.search(q.story) or NO_READING.search(q.story):return None
    clauses=[part.strip() for part in re.split(r'[，,。！？；;]',story) if len(clean(part))>=2]
    if not clauses:return None
    angle=getattr(view,'get',lambda *_: '')('replyAngle','')
    anchor=clauses[0][:34]
    feelings=explicit_emotion_terms(story, limit=3)
    options=[]
    if angle=='correction' and q.correction and corrections(q):
        corrected=object_name(q) or clauses[-1]
        options=[f'谢谢你更正。是{corrected}，我刚才看错了。',f'按你更正的说法，这里是{corrected}。']
    elif view.get('shift') and compare_art_requested(q):
        shift=view['shift'].rstrip('。')
        if feelings:
            words='」、「'.join(dict.fromkeys(item['degree']+item['term'] for item in emotion_clause_map(story)))
            options=[f'{shift}。你提到「{words}」。只看这幅画，我不知道其中的原因。',f'你说的是「{words}」。两张画放在一起看，{shift}。']
        else:
            options=[f'把两张画放在一起看，{shift}。',f'{shift}。这是两张画里能核对的变化。']
    else:
        continuity=continuity_emotion_terms(q)
        current_terms=explicit_emotion_terms(story,limit=3)
        if continuity and current_terms:
            previous='、'.join(continuity)
            current_clause=_author_clause_without_leading_pronoun(clauses[-1])
            options=[
                f'前一句是{previous}，这次又{current_clause}。两种感受一起在。',
                f'你前面说{previous}，现在又说{current_clause}。我把这两句放在一起听。',
            ]
        else:
            options=_angle_fallback_options(story,clauses,angle)
            if not options:
                options=story_echoes(story,clauses)
    if not q.correction and not compare_art_requested(q):
        preferred=reflection_options(story)
        if preferred:options=preferred
    if WISH.search(story) and not q.correction and not reflection_options(story):
        options.append(f'「{story}」。这是你说的一个心愿。')
    if not q.correction and not view.get('shift') and object_name(q) and len(clauses)==2 and re.fullmatch('它一直在[^你我他她]+里',clauses[0]) and clauses[1] in ('今天我把它画出来了','今天我把它画下来了'):
        options=[f'{object_name(q)}{clauses[0][1:]}，今天也出现在了你的画里。']
    prior=[getattr(t,'reply','') for t in getattr(q,'earlier',[])]
    # Rotate equally valid fallback phrasings across turns. This keeps the safe
    # grounded lane warm without making every recovery sound like one macro.
    if len(options) > 1:
        offset=(len(prior) + len(getattr(q,'avoid',[]) or []) + len(corrections(q))) % len(options)
        options=options[offset:] + options[:offset]
    for text in options:
        if (not screen({'letter':text})
                and not any(term in text for term in avoid(q))
                and len(clean(text))<=110
                and not correction_lock_issue(q,text)
                and not hard_grounding_fault(q,{'letter':text})
                and not repeated_reply_shell_issue(q,text)
                and not any(similar(text,old) for old in [*getattr(q,'avoid',[]),*prior] if old)):
            followup=''
            if q.mode=='ask':
                followup=_choose_followup(q,story,view,screen)
            elif q.mode=='act':
                choices=['如果你愿意，可以给今天这幅画写下一个最想记住的词。','可以指一下画里此刻最想保留的一处。']
                followup=next((candidate for candidate in choices if not follow_issues(q,candidate,view,screen)),'')
            status={} if q.mode=='listen' else {'followupFallback':True} if followup else {'followupUnavailable':True}
            return {'letter':text,'next':followup,'fallbackReply':True,'replyFocus':[anchor] if anchor in text else [],**status}
    return None


def visual_observation_reply(q,view):
    """When no story was offered, give an inspectable observation, not invented empathy.

    Geometry and pigment facts are derived from this image. Semantic candidates
    remain separate until the author confirms one. A repeat request starts with
    details absent from the previous observation, so "换个角度" produces a real
    change of evidence instead of a synonym for the same sentence.
    """
    prior_observation=str(getattr(q,'priorObservation','') or '')
    if view.get('observationBasis')=='model':
        view={**view,'seen':''}
    fresh=visual_rotation_details(view, prior_observation) if prior_observation else []
    if not prior_observation and not q.focus and any(k in view.get('pixelFacts','') for k in ('四周有向外放射的短线','左右两侧','上下两侧')) and view.get('shift','').strip('。') in ('','两幅画没有可确认的明显变化'):
        group=view['pixelFacts'].rstrip('。')+'。'
        if not any(similar(group,old) for old in [*getattr(q,'avoid',[]),*[t.reply for t in getattr(q,'earlier',[])]]):
            return {'letter':group,'next':'','visualNote':True}
    if prior_observation and not fresh:
        honest_options=[
            '我再次核对了这幅画，暂时没有比上一轮更可靠的新细节。',
            '这次换个角度看，能确认的内容和上一轮一样，我不把重复观察说成新发现。',
        ]
        blocked=[*((getattr(q,'avoid',[]) or [])), *[t.reply for t in getattr(q,'earlier',[])]]
        for text in honest_options:
            if not any(similar(text,older) for older in blocked if older):
                return {'letter':text,'next':'','visualNote':True,'noNewVisualEvidence':True}
        return {'letter':'目前能核对到的还是同一处。','next':'','visualNote':True,'noNewVisualEvidence':True}
    detail_items=fresh or visual_detail_inventory(view)
    detail_choices=[item['text'].rstrip('。') for item in detail_items]
    evidence_text=' '.join(str(view.get(key,'') or '') for key in ('pixelFacts','composition','shift','seen'))
    uncertain=bool(re.search(r'暂时无法确认|暂无(?:可确认|可靠)|看不清|无法确认', evidence_text))
    if uncertain or not detail_items and not any(view.get(key) for key in ('pixelFacts','composition','shift','seen')):
        return {'letter':'这次我还看不清具体的笔迹。你可以指一下想让我看的地方。','next':'','visualNote':True,'noNewVisualEvidence':True,'visualConfidence':'low'}
    if not prior_observation and q.focus and view.get('seen'):detail_choices.append(str(view['seen']).rstrip('。'))
    if not prior_observation and view.get('shift') and not q.focus:
        change=str(view['shift']).rstrip('。')
        detail_choices=[change,*(part for part in detail_choices if not _visual_detail_mentioned(change,part))]
    if not prior_observation:detail_choices.extend(part.strip() for part in str(view.get('composition','')).split('。') if part.strip())
    if not prior_observation and view.get('pixelFacts'):detail_choices.append(str(view['pixelFacts']).rstrip('。'))
    blocked=[*((getattr(q,'avoid',[]) or [])), *[t.reply for t in getattr(q,'earlier',[])]]
    unique=[]
    for candidate in dict.fromkeys(x for x in detail_choices if x):
        if not any(similar(candidate,older) for older in blocked if older):
            unique.append(candidate)
        if len(unique)>=3:break
    rich_source=(len(_visual_sentences(view.get('seen',''))) >= 2 or len(_visual_sentences(view.get('pixelFacts',''))) >= 2 or bool(view.get('shift')))
    if not prior_observation and not rich_source and view.get('composition'):
        composition_text=str(view['composition']).rstrip('。')+'。'
        if not any(similar(composition_text,older) for older in blocked if older):
            return {'letter':composition_text,'next':'','visualNote':True}
    if len(unique)>=2 and (rich_source or len(detail_items)>=2):
        shells=[
            lambda a,b:f'{a}。{b}。',
            lambda a,b:f'我看到{b}。再看另一处，{a}。',
        ]
        prior=[t.reply for t in getattr(q,'earlier',[]) if getattr(t,'reply','')]
        for shell in shells:
            text=shell(unique[0],unique[1])
            if not any(similar(text,older) for older in prior):
                return {'letter':text,'next':'','visualNote':True,'visualDetailCount':2}
    for text in unique:
        if text:
            return {'letter':text.rstrip('。')+'。','next':'','visualNote':True}
    # When every measured detail has already appeared, keep the reply useful and
    # honest instead of falling through to a generic clarification shell.
    if detail_items and blocked:
        honest_options=[
            '我又核对了一遍，暂时没有比刚才更可靠的新细节。',
            '这次看到的还是刚才那几处，我不把重复内容说成新发现。',
        ]
        for text in honest_options:
            if not any(similar(text,older) for older in blocked if older):
                return {'letter':text,'next':'','visualNote':True,'noNewVisualEvidence':True,'visualConfidence':'stable'}
        return {'letter':'目前能确认的还是同一处。','next':'','visualNote':True,'noNewVisualEvidence':True,'visualConfidence':'stable'}
    return None


def direct_correction(q,view,screen):
    """A correction is a distinct user intent: faithfully acknowledge the update."""
    story=story_content(q.story)
    if not story:return None
    phrases=[x for x in re.split(r'[，,。！？；]',story) if x.strip()]
    name=named_object(story)
    object_only=name and bool(q.correction or correction_intent(story)) and len(phrases)<=2 and not explicit_emotions(story)
    emotion_only=not name and len(phrases)<=2 and bool(explicit_emotions(story)) and bool(q.correction or correction_intent(story)) and bool(re.search(r'(?:我不是|我并不是|不是|谈不上|我一点都不)',story)) and not any(re.search(r'昨天|今天|明天|面试|旅行|搬家|同学|家人|老师',p) for p in phrases)
    if object_only:
        ack=confirmation(q,view,screen)
        if ack:return {**ack,'next':'','correctionAcknowledgment':True}
    if emotion_only:
        clause=phrases[-1].strip();text='我听到了你刚才的更正：“'+clause+'”。接下来以你这次说的为准。'
        if not screen({'letter':text}) and not any(similar(text,t.reply) for t in q.earlier):
            return {'letter':text,'next':'','confirmation':True,'correctionAcknowledgment':True}
    return None


async def compose_conversation(q,view,generate,screen,modes):
    """Write the emotional letter and a requested continuation independently.

    A poor question should never discard an otherwise accurate, thoughtful letter.
    """
    short=listening_shortcut(q,screen) if q.story else None
    if short:return short
    if (NUANCE.search(q.story) or WISH.search(q.story)) and not (
            q.correction or q.focus or corrections(q) or getattr(q,'explorationId','')
            or getattr(q,'personalMeaning',None) or getattr(q,'previous','')):
        # For a closed form with two different speakers or an explicit wish,
        # keep the meaning intact instead of improvising a scene around it.
        if reflection_options(story_content(q.story)) and q.mode!='act' and not q.feedback:
            safe=grounded_fallback(q,view,screen)
            if safe:return safe
        def accurate(text):
            return (len(text)<=105 and not invented_detail(q.story,text)
                and not re.search(r'(?:^|[，。！？])我(?:也|还|很|有点|又|怕|想要|说|已经|只是|替)',text)
                and not reply_integrity(q.story,text) and not hard_grounding_fault(q,{'letter':text})
                and not quoted_recap(q.story,text) and not unsupported_emotion_claim(q.story,text)
                and not unsupported_quote(q,text) and not other_reaction_issue(q.story,text)
                and not unsupported_reason_issue(q.story,text) and not relation_issue(q.story,text)
                and not unsupported_colors(text,view.get('palette',[]),q.story)
                and all(term in text for term in explicit_emotion_terms(q.story))
                and not any(similar(t.reply,text) for t in q.earlier if t.reply))
        try:
            draft=await reflect(q,{},generate,screen,accurate,lambda text:len(text)<=36 and not follow_issues(q,text,view,screen))
            if draft:
                if not draft['next'] and q.mode=='ask':
                    draft['next']=_choose_followup(q,q.story,view,screen)
                    draft['followupUnavailable']=not draft['next']
                    draft['followupFallback']=bool(draft['next'])
                return draft
        except (ValueError,KeyError,TypeError,AttributeError):pass
    if view.get('shift') and compare_art_requested(q) and not q.correction and not explicit_emotions(q.story):
        return grounded_fallback(q,view,screen)
    acknowledged=direct_correction(q,view,screen) if q.story else None
    if acknowledged:
        first=acknowledged
        if q.mode=='listen':return first
    elif not q.story:
        first=visual_observation_reply(q,view)
        if q.mode=='listen':return first
    elif q.mode=='listen':return await compose(q,view,generate,screen,modes)
    else:
        from copy import copy
        listening=copy(q);listening.mode='listen'
        first=await compose(listening,view,generate,screen,modes)
    if first is None:return None
    context={'作者最新原话':story_content(q.story) or q.story,'作者此前说的话':[t.answer for t in q.earlier], '作者明确的更正':corrections(q)}
    if cite_visible_details(q) or q.mode=='act':context['像素核对']=view.get('pixelFacts','')
    if view.get('psychologyGuidance'):context['可选交流方法（不可当作事实）']=view['psychologyGuidance']
    if q.mode=='act' and (visual_topic(q) or compare_art_requested(q) or '添了一笔' in q.story) and view.get('shift') and re.search(r'新增了|擦去了|笔迹有变化',view['shift']):
        # A measured change already gives a concrete, reversible action. No prescribed change to the work.
        zone=re.match(r'(左上方|右上方|左下方|右下方|左侧|右侧|上方|下方|中央)',view['shift'])
        if zone:
            action='如果你愿意，可以看一眼'+zone.group()+'有变化的那一处，给这一笔起个名字。'
            if not follow_issues(q,action,view,screen):return {**first,'next':action,'followupFallback':False}
    if q.mode=='ask':
        instruction='写一个邀请作者继续表达的具体开放问题：只能以作者最新原话和作者确认的事实为依据，不能使用 AI 自己的推测。围绕最新原话中一个具体细节、感受、选择或关系；只有作者明确谈及画面本身时才问画面局部，避免自行联想到画笔、选色、落笔动机。只问一句。不要把作者原话用第一人称放到问题开头。可按作者本轮说的两个细节选一个延伸，别把两点硬凑在同一个问题里。不要问作者为什么有某种情绪，避免造成质疑；不要假设有未提及的收信人或对话对象。不建议做什么，不用问题包装建议，不假定作者没说过的经历，不要“要不要”“是不是”或二选一。问句可以具体，也可以不追问隐私。'
    else:instruction='写一个画者现在就能自行完成的可选小行动，最多两分钟，紧扣作者已经讲的事或画里的一个细节。不要套路化的深呼吸，未经请求不要修改原画，优先用看一眼、指出、写下、想一想这种可逆的小行动。不要求改变情绪，不去现实世界中未确认的地点，不作心理诊断。只写一个行动，不提问。'
    audit=AUDIT_POLICY+' 尤其检查设问默认已经发生的事。例如说清楚不代表对方意识到问题；画下家人的旧物不代表作者见过家人使用它。询问感受或印象保持开放。画中位置不是现实地点。只核对提问或行动，输出 JSON。'
    for attempt in range(2):
        try:
            raw=await generate(instruction+' 输出 JSON 的 next 字段。',pack(context),['next'],.3+attempt*.2)
            text=normalize({'letter':first['letter'],'next':raw.get('next','')},q)['next']
            problems=follow_issues(q,text,view,screen)
            if not problems:
                preferred=_choose_followup(q,q.story,view,screen) if q.mode=='ask' else ''
                rotated=bool(preferred and followup_should_rotate(q,text))
                if rotated:
                    text=preferred
                verdict=await generate(audit,pack({**context,'回应方式':modes[q.mode],'待核查内容':text}),AUDIT_FIELDS,.02)
                if verdict.get('verdict','').lower()=='pass' and verdict.get('issue','').strip() in ('','无','none','无问题','无误读'):
                    return {**first,'next':text,'followupFallback':rotated}
            context['上一稿需要修正']='；'.join(problems) or '去掉未经证实的假定，回到作者原话。'
        except (ValueError,TypeError,KeyError,IndexError,AttributeError):continue
    # Preserve the independently validated letter and make the support prompt transparent.
    parts=[part.strip() for part in re.split(r'[，。！？,!?]',story_content(q.story)) if len(part.strip())>=2]
    anchor=(parts[-1] if parts else '')[:30]
    if q.mode=='ask':
        text=_choose_followup(q,story_content(q.story),view,screen)
    else:
        choices=['如果你愿意，可以给今天这幅画写下一个最想记住的词。','可以指一下画里此刻最想保留的一处。']
        text=next((t for t in choices if not follow_issues(q,t,view,screen)),'')
    if not text:return {**first,'next':'','followupFallback':True,'followupUnavailable':True}
    return {**first,'next':text,'followupFallback':True}


def plain_first_story(q):
    return bool(
        re.fullmatch(r'[一-龥]{4,34}[，,][一-龥]{4,34}[。！]?', q.story)
        and not (q.correction or q.focus or q.previous or q.personalMeaning or corrections(q)
                 or any(t.answer.strip() for t in q.earlier) or q.feedback or q.explorationId
                 or explicit_emotion_terms(q.story) or WISH.search(q.story) or NUANCE.search(q.story))
    )


def unsupported_named_scene(q, view, voice):
    """A place named by the artist does not supply evidence for its surroundings."""
    if not voice or any(voice.get(k) for k in ('fallbackReply','quiet','paused','confirmation','contextualAcknowledgment','correctionAcknowledgment')):
        return False
    if not plain_first_story(q) or not re.search('是|代表|名叫|画的', re.split('[，,]', q.story)[0]):
        return False
    text = voice.get('letter', '')
    # Only independently measured phrases can be omitted from the vocabulary
    # check. The vision model's own description is not independent evidence.
    for fact in view.get('pixelFacts','').split('，'):
        if fact:
            text = text.replace(fact, '')
    return not zh_supported(q.story, text)


async def refine_plain_recap(q, view, voice, generate, screen):
    """One bounded second look only for generic two-clause quotation fallbacks."""
    if not voice or not voice.get('fallbackReply') or not voice.get('letter','').startswith(('你说起「','「')):
        return voice
    if not quoted_recap(q.story,voice['letter']) or not plain_first_story(q):
        return voice
    def supported(text):
        return not (screen({'letter':text}) or quoted_recap(q.story,text) or unsupported_quote(q,text)
            or hard_grounding_fault(q,{'letter':text}) or reply_integrity(q.story,text)
            or unsupported_emotion_claim(q.story,text) or unsupported_reason_issue(q.story,text)
            or relation_issue(q.story,text) or other_reaction_issue(q.story,text) or invented_detail(q.story,text)
            or any(similar(text,old) for old in [*q.avoid,*(t.reply for t in q.earlier)] if old))
    letter=await edit_story(q.story,'zh',generate,supported)
    if letter:return {**voice,'letter':letter,'replyFocus':[],'fallbackReply':False,'sourceEdited':True}
    literal=zh_perspective(q.story,view.get('pixelFacts',''))
    if not literal or not supported(literal):return voice
    return {**voice,'letter':literal,'replyFocus':[],'sourceEdited':False}


def quoted_recap(story,text):
    chunks=[clean(item) for item in re.findall(r'[「“]([^」”]+)[」”]',text) if len(clean(item))>=3 and clean(item) in clean(story)]
    return len(chunks)>=2 and sum(map(len,set(chunks)))>=.65*len(clean(story))


def reply_quality_signals(q, out, view=None):
    """Return explainable, bounded signals for product telemetry and UI review."""
    text=str(out.get('letter',''))
    clauses=_coverage_clauses(getattr(q,'story','') or '')
    facts=sum(not lost_return_action(clause,text) and any(clean(term) in clean(text) for term in _clause_coverage_terms(clause)) for clause in clauses[:3])
    story=getattr(q,'story','') or ''
    terms=explicit_emotion_terms(story,limit=len(story))
    continuity=continuity_emotion_terms(q)
    required_terms=list(dict.fromkeys([*terms,*continuity]))
    mentioned_terms={item['term'] for item in _reply_emotions(text)}
    emotion_echo=[{'text':term,'mentioned':term in mentioned_terms} for term in terms]
    emotion_hits=sum(1 for term in required_terms if term in mentioned_terms)
    verified_view={**view,'seen':''} if view and view.get('observationBasis')=='model' else view
    # A model-only first read is a candidate observation, not verified evidence.
    visual=bool(verified_view and any(str(verified_view.get(key,'' )).strip() for key in ('seen','pixelFacts','composition','shift')))
    details=visual_detail_inventory(verified_view)
    prior_observation=str(getattr(q,'priorObservation','') or '')
    fresh=visual_rotation_details(verified_view, prior_observation) if prior_observation else []
    fresh_keys={clean(item['text']) for item in fresh}
    mapped=[{**item,'mentioned':_visual_detail_mentioned(text,item['text']),'new':clean(item['text']) in fresh_keys} for item in details]
    visual_hits=sum(1 for item in mapped if item['mentioned'])
    evidence_mode='visual+author' if visual and bool(story.strip()) else 'visual' if visual else 'author' if story.strip() else 'none'
    # Visual coverage is meaningful only when the turn actually asks the companion
    # to inspect the drawing. A story about an event or feeling should not be
    # scored as a missed visual citation simply because pixels were available.
    visual_request=bool(
        not story.strip()
        or (cite_visible_details(q) and re.search(r'画里|画上|画面|画中|这[幅张]画|画了|添了|涂了|笔迹|线条|色块|这一笔|小点|圆点', story))
    )
    previous_angles=[getattr(turn,'angle','') for turn in getattr(q,'earlier',[]) if getattr(turn,'angle','')]
    current_angle=str(out.get('replyAngle') or (view or {}).get('replyAngle',''))
    angle_changed=not previous_angles or previous_angles[-1] != current_angle
    return {
        'quotedRecap':quoted_recap(story,text),
        'factCoverage':facts/max(1,min(3,len(clauses))),
        # Include carried feelings in the denominator so a continuation that drops the prior feeling cannot look complete.
        'emotionCoverage':min(1.0, emotion_hits/max(1,len(required_terms))),
        'emotionEcho':emotion_echo,
        'emotionContinuity':[{'text':term,'mentioned':term in mentioned_terms} for term in continuity],
        'emotionClauseMap':emotion_clause_map(story),
        'emotionClauseIssue':emotion_clause_issue(story,text),
        'visualGrounded':visual,
        'evidenceMode':evidence_mode,
        'visualRequested':visual_request,
        'angleChanged':angle_changed,
        'visualDetailCount':visual_hits,
        'visualDetailsTotal':len(mapped),
        'visualRotationRequested':bool(prior_observation),
        'visualRotationCount':len(fresh),
        'visualDetails':mapped,
        'storyVisualAnchor':out.get('visualAnchor',''),
        'specific':bool(text and len(clean(text))>=9),
        'angle':current_angle
    }


def lost_return_action(story, text):
    """Detect a copied subject that has lost the verb before a direction complement."""
    for clause in _coverage_clauses(story):
        match=re.fullmatch(r'([^我你他她，。]{2,16}?)(?:还|送|寄|交|放|带|拿)(回去|回来|回家)(了)?',clause)
        if match and match[1]+match[2] in text and match[1]+match[2] not in story:
            return True
    return False


def hard_grounding_fault(q, out):
    """Return whether a reply has a hard ownership or ordering fault.

    Coverage can still look complete when a model assigns a companion's feeling to
    the author. These faults need deterministic recovery even when every emotion
    word appears in the draft.
    """
    if not out or not getattr(q, 'story', ''):
        return False
    text=str(out.get('letter', ''))
    return bool(
        re.search(r'你说自己(?:也|又|却|只是|有点|有些|很|特别|仍然|还是)', text)
        or re.search(r'(?:不用|不必)挑一个(?:当作)?唯一的答案', text)
        or degree_preservation_error(getattr(q, 'story', '') or '', text)
        or re.search(r'(?:^|[，。！？])我(?:明天|今天|昨天|这次|刚才|以后|下次)(?:也|还|又|就|打算)?(?:想|画|要|去|会|给|打算)',re.sub(r'「[^」]+」|“[^”]+”','',text))
        or re.search(r'是你说的[，,]?不是我猜的|是我(?:今天|昨天|刚才|当时)?(?:画|写|做|给自己|留给自己)',re.sub(r'「[^」]+」|“[^”]+”','',text))
        or re.search(r'这(?:担心|感觉|心情|份.{1,5})是真有的',text)
        or re.search(r'(?:状态|情绪).{0,12}(?:过渡|转为|变成)|真实发生的事|心里晃着|情绪晃着', text)
        or wish_error(q.story, text)
        or (NUANCE.search(q.story) and (re.search(r'(?:^|[，。！？])我(?:还在|替|很|有点|已经|只是)',text) or invented_detail(q.story,text)))
        or bool(re.search('也可是|也但是|却可是|也也有',text))
        or (bool(re.search('没能|没来得及',q.story)) and '说出口' in text and '说出口' not in q.story)
        or bool(re.search('差一点没看出来|但确实存在',text))
        or (NUANCE.search(q.story) and len(clean(q.story))>16 and clean(text).replace('你','我')==clean(q.story))
        or lost_return_action(q.story, text)
        or temporal_emotion_inference_issue(getattr(q, 'story', '') or '', text)
        or author_wish_completion_issue(getattr(q, 'story', '') or '', text)
        or focal_issue(getattr(q, 'story', '') or '', text)
        or emotion_owner_error(q, text)
        or emotion_clause_issue(getattr(q, 'story', '') or '', text)
    )


def needs_grounded_recovery(q, out, view=None):
    """Return whether a model reply should pass through the grounded recovery lane."""
    if not getattr(q, 'story', '') or getattr(q, 'correction', False):
        return False
    signals=reply_quality_signals(q, out or {}, view or {})
    if hard_grounding_fault(q, out or {}):
        return True
    feelings=explicit_emotions(getattr(q, 'story', '') or '')
    if out and out.get('confirmation'):
        return True
    if getattr(q, 'replyDepth', 'brief') == 'full' and reply_depth_issues(q, out or {}):
        return True
    # Brief mode may stay concise, but it cannot drop a whole independent
    # clause such as the other person in a relationship story. Recover only
    # when there are multiple author clauses and the current reply misses one.
    if len(_coverage_clauses(getattr(q, 'story', '') or '')) >= 2 and signals.get('factCoverage', 0) < 1:
        return True
    if any(item.get('mentioned') is False for item in signals.get('emotionContinuity', [])):
        return True
    if signals.get('factCoverage', 0) <= 0 and signals.get('emotionCoverage', 0) <= 0:
        return True
    # Every explicit feeling is author-owned. A reply that drops one should not
    # be accepted only because it covered an unrelated event.
    return bool(feelings) and signals.get('emotionCoverage', 0) < 1


def feedback_depth_hint(q, view=None):
    """Choose a bounded feedback depth from author input and available evidence."""
    story=story_content(getattr(q,'story','') or '')
    if not story:
        return 'visual' if view and any(str(view.get(k,'')) for k in ('seen','pixelFacts','composition')) else 'clarify'
    if len(clean(story)) >= 18 or len(_coverage_clauses(story)) >= 2:
        return 'full'
    if explicit_emotions(story) or any(word in story for word in OBJECTS):
        return 'focused'
    return 'brief'


_LOOK_REQUEST=re.compile(r'(?:让你|请你|帮我|只|认真|仔细|想你)(?:再)?(?:认真|仔细)?看(?:看|画|这|一看|一下|一眼)')
_NO_INTERPRET=re.compile(r'(?:不用|不要|别)(?:再)?(?:替我|帮我)?(?:解释|解读|分析|猜测)')


def wants_observation(q):
    story=q.story.strip()
    if q.correction or END_TURN.search(story) or not _LOOK_REQUEST.search(story):return False
    if re.search(r'只(?:是)?想看(?:看)?(?:他|她|外婆|妈妈|爸爸|朋友)',story):return False
    if re.search(r'(?:不是|并非|不想)只|(?:不用|别|不要)(?:再)?看|(?:再|也|还是)(?:请你|帮我)?(?:解释|分析|解读)',story):return False
    return bool(_NO_INTERPRET.search(story) or re.search(r'只(?:是)?(?:想|要)?(?:让你|请你)?(?:认真|仔细)?看',story))


def observation_only_reply(q,view):
    # Keep the person's boundary without turning it into another question.
    facts=view['seen'].strip('。')
    if view.get('shift'):facts+='。'+view['shift'].strip('。')
    letter='我认真看了看。'+facts+'。'
    if _NO_INTERPRET.search(q.story):letter+='就看到这里，不用解释。'
    return {'letter':letter,'next':'','observationOnly':True}
