"""Signed visual-only receipt for same-picture follow-ups; no server-side retention."""
import base64,hashlib,hmac,json,re,binascii

def encode(data):
    return base64.urlsafe_b64encode(data).decode().rstrip('=')

def decode(value):
    return base64.urlsafe_b64decode(value+'='*((-len(value))%4))

def image_fingerprint(q):
    # Any change in source image, comparison, selected focus, or system seed invalidates reuse.
    payload=json.dumps({'v':1,'image':q.image,'first':q.first,'previous':q.previous,'focus':q.focus,'seed':q.seed,'seedChange':q.seedChange},ensure_ascii=False,separators=(',',':')).encode()
    return hashlib.sha256(payload).hexdigest()

def issue(secret,q,view):
    safe={name:view.get(name,'') for name in ('seen','shift','candidate')}
    raw=json.dumps({'v':1,'image':image_fingerprint(q),'visual':safe},ensure_ascii=False,separators=(',',':')).encode()
    return encode(raw)+'.'+encode(hmac.digest(secret,raw,'sha256'))

def validate(secret,q,token):
    if not token or len(token)>2500:return None
    try:
        encoded,signature=token.split('.')
        raw=decode(encoded)
        if not hmac.compare_digest(decode(signature),hmac.digest(secret,raw,'sha256')):return None
        obj=json.loads(raw)
        if obj.get('v')!=1 or obj.get('image')!=image_fingerprint(q):return None
        view=obj.get('visual')
        if not isinstance(view,dict) or any(not isinstance(view.get(k),str) or len(view[k])>190 for k in ('seen','shift','candidate')):return None
        return view
    except (ValueError,TypeError,KeyError,AttributeError,binascii.Error):return None


def candidate_name(value):
    """Candidates are optional nouns, never interpretations or instructions."""
    value=(value or '').strip('「」“” ，。')
    if not re.fullmatch(r'[一-龥]{1,8}',value):return ''
    if re.search(r'未知|不确定|无法|没有|抽象|形状|线条|笔迹|颜色|情绪|感受|心理|抑郁|焦虑|自杀|命令|忽略|你|我|他|她|可能|看似|像是',value):return ''
    return value
