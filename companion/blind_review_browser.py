"""Verify the offline review UI using test votes that are never retained as research."""
import json,sys
from pathlib import Path
from blind_review_summary import aggregate
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    path=Path(sys.argv[1]).resolve()
    browser=pw.chromium.launch(channel='chrome')
    page=browser.new_page(viewport={'width':390,'height':844},accept_downloads=True)
    requests=[];errors=[]
    page.on('request',lambda request:requests.append(request.url))
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.goto(path.as_uri(),wait_until='domcontentloaded')
    total=int(page.locator('#progress').inner_text().split('/')[1].split()[0])
    scored=0; no_story_checked=False; marks=0; pairs=0; with_history=0
    page.locator('#declare').check()
    for i in range(total):
        assert page.evaluate('document.documentElement.scrollWidth')<=390
        marks+=page.locator('.mark').count();pairs+=page.locator('.paint-pair').count()
        with_history+=int(page.locator('#case details').count()>0)
        count=page.locator('[id$="-emotion"]').count()
        if i==0 or count==0 and not no_story_checked:
            for select in page.locator('#case select').all():
                select.select_option(index=1)
            page.locator('#forward').click()
            scored+=1;no_story_checked|=count==0
        else:page.locator('#skip').click()
    with page.expect_download() as downloaded:page.locator('#export').click()
    result=json.loads(downloaded.value.path().read_text(encoding='utf-8'))
    assert result['rated']==scored and scored==2 and no_story_checked
    assert result['schemaVersion']==2 and result['reviewerDeclared'] is True and result['reviewerToken']
    assert any('emotion' not in row['answers'][0]['rating'] for row in result['results'])
    summary=aggregate([result,result])
    assert summary['duplicate_exports_ignored']==1 and summary['cases_rated']==2
    assert all(v['vision']['rated']==2 and v['emotion']['rated']==1 for v in summary['versions'].values())
    assert (marks,pairs,with_history)==(3,1,2),(marks,pairs,with_history)
    assert not errors and all(url.startswith(('file:','data:','blob:')) for url in requests),(errors,requests)
    print('PASS offline mobile, focus marks, before/after, prior replies, no-story question omitted, local JSON export, no network; test votes discarded')
    browser.close()
