"""Independent checks on the submitted pixels, before language generation."""
from io import BytesIO
import base64,re
import numpy as np
from PIL import Image

def rgb(src):
    with Image.open(BytesIO(base64.b64decode(src.split(',',1)[1]))) as im:
        return np.asarray(im.convert('RGB').resize((720,480)),dtype=np.int16)

COLORS=np.array([[34,60,54],[238,112,73],[255,190,49],[54,149,107],[84,140,216],[163,132,201],[25,25,25],[215,45,60],[142,103,75],[128,128,128]],dtype=float)
NAMES=['墨绿','橙','黄','绿','蓝','紫','黑','红','棕','灰']


def pigment_mask(img):
    # Include neutral strokes; discard nearly white paper and light JPEG noise.
    return (img.min(2)<196)&((img.max(2)-img.min(2)>25)|(img.max(2)<156))


def pigment_groups(samples):
    """Achromatic shades must never map to the dark-green palette entry."""
    groups=np.argmin(((samples[:,None,:]-COLORS)**2).sum(2),axis=1)
    neutral=np.ptp(samples,axis=1)<=13
    groups[neutral]=np.where(samples[neutral].mean(1)<105,6,9)
    # Muted blue and violet ink can be nearer to grey than the bright swatch.
    # Require chroma and a clear hue before moving a sample out of neutral.
    r,g,b=samples.astype(float).T
    chromatic=((groups==9)|(groups==5))&(b-np.minimum(r,g)>=32)&(b>np.maximum(r,g)+12)
    groups[chromatic & (r>g+7)]=5
    groups[chromatic & (g>=r)]=4
    # Light neutral pixels surrounding dark ink are antialiasing, not a second pigment.
    if (groups==6).sum()>=max(4,(groups==9).sum()*.5):groups[(groups==9)&neutral]=6
    return groups


def visible_colors(q):
    arr=rgb(q.image);samples=arr[pigment_mask(arr)]
    if len(samples)<12:return []
    groups=pigment_groups(samples)
    return [NAMES[i]+'色' for i,n in enumerate(np.bincount(groups,minlength=len(NAMES))) if n>=max(8,len(groups)*.007)]


def unsupported_colors(text,palette,author=''):
    """Reject explicit pigment names unsupported by the pixels or the author's own words."""
    # Longer names first so 墨绿 is not accidentally read as a second green.
    names=re.findall(r'(墨绿|黑|红|黄|蓝|紫|绿|橙|灰|棕)(?:色|线|点|块|笔迹|圆|条)',text)
    return [name for name in names if not (name+'色' in palette or name in author or (name=='绿' and '墨绿色' in palette))]


# Descriptions of shapes are kept separate from recognition candidates. The
# vision model may describe a cloud as part of the geometry even when uncertain.
_GEOMETRY_TERMS=(
    '墨绿色','深绿色','浅绿色','深蓝色','浅蓝色','深紫色','浅紫色','深灰色','浅灰色','橙红色',
    '圆形轮廓','矩形轮廓','圆角矩形','长方形','正方形','三角形','半圆形','矩形框','方形框','多边形','不规则形状','封闭轮廓','开放轮廓',
    '实心圆','空心圆','椭圆形','折线路径','波浪状','锯齿状','弯曲线条','平行线','交叉线','连接线','不规则折线',
    '圆弧','弧形','波浪线','锯齿线','竖线','竖直线','纵线','横线','横向线','线段','折线','斜线','直线','曲线','弧线','轮廓','圆环','圆形','椭圆','圆点','小点','圆圈','色点','直角','菱形','方框','方形','方块','矩形','色块','线条','笔画','笔迹','线框','弯钩','形状','心形','交叉','交叠','重叠','相连','伸出','分开','围绕','相交','连接','相接','并列','叠加','环绕','靠近','环形','转折','中空','粗细','边缘','边线','竖向','横向','水平','垂直','朝向','粗线','细线','构图','留白','空白','内侧','外侧','里面','外面','外部','内部','左半部','右半部','上半部','下半部','右上角','右下角','左上角','左下角','右上方','右下方','左上方','左下方','左侧','右侧','左边','右边','上方','下方','中央','中心','中间','居中','边上','上边','下边','整体','画面','分布','集中','延伸','相对','包围','端点','尖端','附近','底部','顶部','排列','呈现','形如','呈','实心','空心','闭合','开放','大约','较短','较长','较宽','较细','较粗','墨绿','橙色','黄色','绿色','蓝色','紫色','黑色','红色','棕色','灰色','白色',
)
_GEOMETRY_TOKEN=re.compile('|'.join(map(re.escape,sorted(_GEOMETRY_TERMS,key=len,reverse=True))))
_GEOMETRY_CONNECTORS=re.compile(r'[零一二两三四五六七八九十几数多大小较宽窄厚薄长短粗细个条根道段处块点笔圈形上下左右方中内外前后底顶从向到的之为以有可见是呈在并与和及或各同约沿而中间周围其位于接着包含成由也都略直弯横纵竖斜相伴看见组对上端下端靠以及LVTU0-9\s，。！？；、：,.!?;:()（）—\-]+')


def literal_shape_description(text):
    """Allow familiar geometry words. Unknown nouns fall back to measured pixels."""
    if not text or not _GEOMETRY_TOKEN.search(text):return False
    return not _GEOMETRY_CONNECTORS.sub('',_GEOMETRY_TOKEN.sub('',text))

def color(img,mask):
    samples=img[mask]
    if len(samples)<5:return ''
    samples=samples[::max(1,len(samples)//2000)]
    d=((samples[:,None,:]-COLORS)**2).sum(2)
    idx=int(np.bincount(pigment_groups(samples)).argmax())
    return NAMES[idx]+'色' if np.median(d.min(1))<11000 else ''

def position(x,y):
    return ('左上方','上方','右上方','左侧','中央','右侧','左下方','下方','右下方')[min(2,int(y*3))*3+min(2,int(x*3))]

def measure(q):
    img=rgb(q.image)
    ink=img.min(2)<196
    hints=[]
    region=None
    if q.focus:
        x,y=q.focus
        ys,xs=np.ogrid[:480,:720]
        disc=((xs/720-x)/.067)**2+((ys/480-y)/.1)**2<=1
        local=disc&ink
        region=[round(x,4),round(y,4)]
        if local.sum()<6:hints.append('标注中心附近是留白。不要把远处物体说成在此处。')
        else:hints.append('标注在'+position(x,y)+'，附近笔迹主要是'+(color(img,local) or '混合颜色')+'。优先说这里。')
    change=''
    if q.first:
        old=rgb(q.first)
        diff=np.abs(img-old).max(2)>65
        if diff.sum()<8:change='两幅画没有可确认的明显变化。'
        else:
            y,x=np.nonzero(diff)
            zone=position(x.mean()/720,y.mean()/480)
            if diff.sum()>.24*diff.size or np.ptp(x)>520 or np.ptp(y)>360:zone='多处'
            added=diff&ink&(old.min(2)>215)
            erased=diff&(~ink)&(old.min(2)<196)
            if added.sum()>diff.sum()*.55:change=zone+'新增了'+color(img,added)+'笔迹。'
            elif erased.sum()>diff.sum()*.55:change=zone+'擦去了部分笔迹。'
            else:change=zone+'的笔迹有变化。'
            if region is None and zone!='多处':region=[round(float(x.mean()/720),4),round(float(y.mean()/480),4)]
        hints.append('前后像素比对：'+change)
    return hints,change,region


def compact_mark(x,y):
    """Name only filled, compact dots. Reject rings, squares and separated specks."""
    if len(x)<32:return '笔迹'
    x0,x1=x.min(),x.max();y0,y1=y.min(),y.max()
    w,h=x1-x0+1,y1-y0+1
    if max(w,h)>66 or not .86<=w/h<=1.16:return '笔迹'
    radius=((2*x-x0-x1)/w)**2+((2*y-y0-y1)/h)**2
    edge_limit=1.20 if max(w,h)<=10 else 1.12
    if .68<len(x)/(w*h)<.86 and (radius>edge_limit).mean()<.025 and (radius<.25).sum()>.16*w*h:
        return '圆点'
    return '笔迹'


def location_conflict(text,basic):
    """Veto contradictory absolute locations, ignoring relative descriptions."""
    positions=dict((color,place) for place,color in re.findall(r'([左右上下侧方中央]+)有(墨绿|[橙黄绿蓝紫黑红棕灰])色',basic))
    for clause in re.split(r'[，,。；;]',text):
        colors=re.findall(r'(墨绿|[橙黄绿蓝紫黑红棕灰])色',clause)
        if len(colors)!=1 or colors[0] not in positions:continue
        place=positions[colors[0]]
        stated=re.findall(r'左上|左下|右上|右下|左侧|右侧|左边|右边|上方|下方',clause)
        if len(stated)==1 and any(a in place and b in stated[0] for a,b in [('左','右'),('右','左'),('上','下'),('下','上')]):return True
    return False


def radial_group(x,y):
    """Identify an isolated filled disc with several separated radial strokes.

    Use the dense centre, then check disc fill, empty moat, angular gaps,
    principal stroke direction and coverage. Abstain on busy/ambiguous ink.
    """
    if not 1600<=len(x)<=120000:return ''
    dx=x-np.median(x);dy=y-np.median(y)
    r=np.hypot(dx,dy)
    radius=np.sqrt(len(x)/np.pi)
    if np.count_nonzero(r<.9*radius)<.975*np.pi*(.9*radius)**2:return ''
    if np.count_nonzero((r>1.02*radius)&(r<1.07*radius))>len(x)*.001:return ''
    outer=r>=1.07*radius
    if outer.sum()<90 or outer.mean()>.18 or r.max()>3.1*radius:return ''
    a=np.arctan2(dy[outer],dx[outer]);order=np.argsort(a);a=a[order]
    gaps=np.diff(np.r_[a,a[0]+2*np.pi]);cuts=np.flatnonzero(gaps>.19)
    if not 3<=len(cuts)<=12 or gaps.max()>=np.pi-.1:return ''
    points=np.column_stack((dx[outer],dy[outer]))[order]
    for start,end in zip(cuts,np.roll(cuts,-1)):
        group=points[start+1:end+1] if start<end else np.vstack((points[start+1:],points[:end+1]))
        if len(group)<24:return ''
        eigen,axes=np.linalg.eigh(np.cov(group.T));center=group.mean(axis=0)
        if eigen[1]<max(6,eigen[0]*6) or abs(center@axes[:,1])<.96*np.linalg.norm(center):return ''
        projected=np.sort(group@axes[:,1])
        if np.ptp(projected)<.18*radius or np.diff(projected).max()>2.5:return ''
    return '实心圆，圆的四周有向外放射的短线'


def separated_marks(xs,ys):
    # A median can land on blank paper between two distant clusters. Require
    # substantial ink on both sides with a real gap across the middle third.
    for values, size, labels in ((xs,720,'左右两侧'),(ys,480,'上下两侧')):
        if len(values)<64:continue
        lower=values < size/3
        upper=values >= 2*size/3
        if min(lower.mean(),upper.mean())>=.21 and (~(lower|upper)).mean()<.005:
            return labels
    return ''


def visual_facts(q):
    """Low-level color locations, independent of semantic recognition."""
    img=rgb(q.image)
    # Ignore white/paper and light JPEG noise. Palette matched to the drawing tool.
    mask=pigment_mask(img)
    ys,xs=np.nonzero(mask)
    if len(xs)<12:return '画面暂无可确认的明显笔迹',('你标出的附近没有明显笔迹' if q.focus else '')
    pixels=img[mask]
    groups=pigment_groups(pixels)
    facts=[]
    for idx,num in sorted(enumerate(np.bincount(groups,minlength=len(NAMES))),key=lambda t:-t[1]):
        if num<32 or len(facts)>=3:continue
        X=xs[groups==idx];Y=ys[groups==idx]
        shape=radial_group(X,Y) or compact_mark(X,Y)
        if num<max(70,len(xs)*.045) and shape!='圆点' and num<len(xs)*.8:continue
        x,y=np.median(X)/720,np.median(Y)/480
        spread=((np.quantile(X,.97)-np.quantile(X,.03))/720,(np.quantile(Y,.97)-np.quantile(Y,.03))/480)
        loc='画面多处' if spread[0]>.59 and spread[1]>.49 else position(x,y)
        loc=separated_marks(X,Y) or loc
        facts.append(loc+'有'+NAMES[idx]+'色'+shape)
    basic='，'.join(facts[:2])
    focus=''
    if q.focus:
        x,y=q.focus
        disc=((xs/720-x)/.067)**2+((ys/480-y)/.1)**2<=1
        if disc.sum()<6:focus='你标出的'+position(x,y)+'附近没有明显笔迹'
        else:
            idx=int(np.bincount(groups[disc],minlength=len(NAMES)).argmax())
            focus='你标出的'+position(x,y)+'附近有'+NAMES[idx]+'色笔迹'
            # If a small isolated cluster is selected, distinguish it from larger marks.
            same=groups==idx
            if same.sum()/len(groups)<.25 and disc.sum()/same.sum()>.8:
                focus='你标出的'+position(x,y)+'有一小处'+NAMES[idx]+'色'+compact_mark(xs[same],ys[same])
    if focus and len(facts)>1:
        # The focused color is already named, keep only the other color as surrounding context.
        focus_color=NAMES[idx]+'色' if disc.sum()>=6 else ''
        if focus_color:basic='，'.join(fact for fact in facts if focus_color not in fact)
    return basic,focus


def compare_works(current,previous):
    """Compare independent works through their visible pigment distribution, never through psychology."""
    def shares(src):
        arr=rgb(src);mask=pigment_mask(arr);samples=arr[mask]
        if len(samples)<12:return None
        groups=pigment_groups(samples)
        return np.bincount(groups,minlength=len(NAMES))/len(groups)
    a,b=shares(current),shares(previous)
    if a is None or b is None:return '其中一幅作品没有明显笔迹，暂时只比较实际画面。'
    delta=a-b
    idx=int(np.argmax(np.abs(delta)))
    direction='更多' if delta[idx]>0 else '更少'
    if abs(delta[idx])>=.12:return '和旧画相比，这张画里'+NAMES[idx]+'色笔迹的占比'+direction+'。'
    return '和旧画相比，主要笔迹颜色的占比接近。'


def composition_fact(q):
    """Describe a spatial relationship only when pigment samples separate clearly.

    Use robust quantiles instead of interpreting line crossings or symbolic shapes.
    Never derive the author’s feelings from geometry.
    """
    arr=rgb(q.image)
    mask=pigment_mask(arr)
    ys,xs=np.nonzero(mask)
    if len(xs)<70:return ''
    sample=arr[mask]
    group=pigment_groups(sample)
    colors=[]
    for idx,n in sorted(enumerate(np.bincount(group,minlength=len(NAMES))),key=lambda x:-x[1]):
        if n<max(70,len(xs)*.035):continue
        x,y=xs[group==idx]/720,ys[group==idx]/480
        colors.append((NAMES[idx]+'色',n,np.quantile(x,[.05,.95]),np.quantile(y,[.05,.95]),np.median(x),np.median(y)))
    for i,a in enumerate(colors[:3]):
        for b in colors[i+1:3]:
            # Distinct hues with a gap between the main pigment ranges.
            for axis,labels in ((2,('左侧','右侧')),(3,('上方','下方'))):
                left,right=sorted((a,b),key=lambda c:c[axis+2])
                gap=right[axis][0]-left[axis][1]
                if gap>.10:
                    if left[axis+2]<1/3 and right[axis+2]>2/3:
                        return f'{left[0]}笔迹主要在{labels[0]}，{right[0]}笔迹主要在{labels[1]}，两种颜色的主要分布区域分开。'
                    return f'{left[0]}笔迹主要分布在{right[0]}笔迹的{labels[0]}，两种颜色的主要分布区域分开。'
    if len(colors)>1 and colors[0][1]>=colors[1][1]*3:
        return f'{colors[0][0]}笔迹占比较大，{colors[1][0]}笔迹占比较小。'
    # Only report open space when the bulk of the pigments occupy a small area.
    bounds=np.quantile(xs,[.05,.95])/720,np.quantile(ys,[.05,.95])/480
    if separated_marks(xs,ys):return ''
    if np.ptp(bounds[0])*np.ptp(bounds[1])<.18 and mask.mean()<.06:
        return '主要笔迹集中在'+position(float(np.median(xs)/720),float(np.median(ys)/480))+'，周围有较多留白。'
    return ''


def geometry_fact(q):
    """A secondary composition observation from the measured ink bounds and density."""
    arr=rgb(q.image);mask=pigment_mask(arr);ys,xs=np.nonzero(mask)
    if len(xs)<100:return ''
    x0,x1=np.quantile(xs,[.025,.975])/720;y0,y1=np.quantile(ys,[.025,.975])/480
    margins=[x0,1-x1,y0,1-y1]
    # Require an unmistakably open margin; use robust bounds, not exact edges.
    labels=['左侧','右侧','上方','下方']
    open_sides=[labels[i] for i,v in enumerate(margins) if v>=.14]
    if len(open_sides)==4 and (x1-x0)*(y1-y0)<.48:
        return '主要笔迹周围都有明显留白。'
    if max(margins)>=.30 and max(margins)-min(margins)>=.16:
        return labels[int(np.argmax(margins))]+'留白较多。'
    dx=max(.001,x1-x0)*720;dy=max(.001,y1-y0)*480
    if dx/dy>1.65:return '主要笔迹横向展开。'
    if dx/dy<.61:return '主要笔迹纵向延伸。'
    for axis,values,labels in ((0,xs/720,('左半部','右半部')),(1,ys/480,('上半部','下半部'))):
        ratio=(values<.5).mean()
        if ratio>=.78:return labels[0]+'的主要笔迹更多。'
        if ratio<=.22:return labels[1]+'的主要笔迹更多。'
    return ''
