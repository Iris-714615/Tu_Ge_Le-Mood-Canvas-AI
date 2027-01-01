"""Summarize exported blind-review choices without reading, printing, or retaining free-text notes."""
import argparse,json
from collections import Counter,defaultdict
from pathlib import Path

AXES=('vision','emotion','natural')


def aggregate(ballots):
    axes=defaultdict(lambda:defaultdict(Counter))
    serious=defaultdict(Counter)
    pair_votes=Counter()
    answered=Counter()
    seen=set();duplicates=0;pair=None;declared_ballots=0
    for ballot in ballots:
        if ballot.get('type')!='synthetic-pair-review' or not isinstance(ballot.get('results'),list):
            raise ValueError('expected an exported synthetic-pair review')
        rows=[];ids=set()
        declared = ballot.get('reviewerDeclared') is True
        for row in ballot['results']:
            id=row['id'];answers=row['answers'];pref=row['preference']
            if id in ids or len(answers)!=2 or pref not in ('0','1','neither','tie'):
                raise ValueError('malformed or repeated pair in a ballot')
            ids.add(id)
            versions={}
            for item in answers:
                version=item['source'];rating=item['rating']
                if version in versions or not isinstance(version,str) or not version:
                    raise ValueError('invalid pair source')
                if any(axis not in (*AXES,'serious') for axis in rating) or any(rating.get(axis) not in ('1','2','3','4','5') for axis in ('vision','natural')) or rating.get('serious') not in ('yes','no') or ('emotion' in rating and rating['emotion'] not in ('1','2','3','4','5')):
                    raise ValueError('invalid review ratings')
                versions[version]=rating
            candidate_pair=tuple(sorted(versions))
            if pair is None:pair=candidate_pair
            if candidate_pair!=pair:raise ValueError('combine only exports for the same two versions')
            if ('emotion' in answers[0]['rating'])!=('emotion' in answers[1]['rating']):
                raise ValueError('emotion has to apply to both answers or neither')
            choice=answers[int(pref)]['source'] if pref in ('0','1') else pref
            rows.append((id,versions,choice))
        signature=json.dumps(sorted(rows,key=lambda r:r[0]),sort_keys=True,ensure_ascii=False)
        if not rows or signature in seen:
            duplicates+=int(bool(rows));continue
        seen.add(signature)
        declared_ballots += int(declared)
        for id,versions,choice in rows:
            answered[id]+=1
            pair_votes[choice]+=1
            for version,rating in versions.items():
                for axis in AXES:
                    if axis in rating:axes[version][axis][int(rating[axis])]+=1
                serious[version][rating['serious']]+=1
    def show(scores):
        return {'rated':sum(scores.values()),'rated_4_or_5':scores[4]+scores[5],'distribution':{n:scores[n] for n in range(1,6)}}
    return {'type':'synthetic-review-summary','unique_nonempty_exports':len(seen),'duplicate_exports_ignored':duplicates,
            'pair':list(pair or ()),'cases_rated':len(answered),'case_rating_counts':dict(sorted(answered.items())),
            'declared_ballots':declared_ballots,
            'paired_preference':dict(pair_votes),
            'versions':{v:{**{axis:show(vals[axis]) for axis in AXES},'serious':{'marked':serious[v]['yes'],'rated':sum(serious[v].values())}} for v,vals in sorted(axes.items())},
            'scope':'Export counts only. Files are not proof of distinct human participants. No real-use or retention outcome is inferred.'}


if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('exports',type=Path,nargs='+');args=p.parse_args()
    print(json.dumps(aggregate(json.loads(path.read_text(encoding='utf-8-sig')) for path in args.exports),ensure_ascii=False,indent=2))
