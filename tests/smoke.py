"""Offline browser smoke test. All group names and IDs below are fictional."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os

SOURCE = (Path(__file__).resolve().parents[1] / 'facebook-group-remover.js').read_text(encoding='utf-8')
# Use a synthetic local origin; replace only the origin guard in the in-memory test copy.
URL = 'http://127.0.0.1:8765/groups/joins/'
SOURCE = SOURCE.replace('location.origin !== "https://www.facebook.com"', 'location.origin !== "http://127.0.0.1:8765"', 1)
FIXTURE = '''<!doctype html><html><body>
<aside><h2>Groups you manage</h2><a href="/groups/mock-admin/">Mock managed</a><h2>Groups you've joined</h2></aside>
<main role="main"><h1>All groups you've joined (4)</h1><div role="list" id="groups"></div></main>
<script>
window.actions=[];
let count=4;
const cards=[['mock-leave','Mock leave!', 'View group'],['mock-keep','Mock keep','View group'],['mock-admin','Mock managed','View group'],['mock-pending','Mock pending','Answer questions']];
for(const [id,name,action] of cards){
 const row=document.createElement('div');row.setAttribute('role','listitem');row.dataset.id=id;
 row.innerHTML=`<a href="/groups/${id}/">${name}</a> <a aria-label="${action}" href="/groups/${id}/">${action}</a> <button aria-label="More">...</button>`;
 row.querySelector('button').onclick=()=>{
  const menu=document.createElement('div');menu.setAttribute('role','menu');menu.setAttribute('aria-label','Additional group options');
  menu.innerHTML='<button role="menuitem">Your content</button><button role="menuitem">Report group</button><button role="menuitem">Leave group</button>';
  menu.lastElementChild.onclick=()=>{
   menu.remove();const d=document.createElement('div');d.setAttribute('role','dialog');
   d.innerHTML=`<h2>Are you sure?</h2><p>Are you sure you want to leave ${name}</p><p>Prevent people from inviting you to join this group again</p><button>Cancel</button><button aria-label="Leave group">Leave group</button>`;
   d.lastElementChild.onclick=()=>{
    window.actions.push(id);d.remove();row.remove();document.querySelector('h1').textContent=`All groups you've joined (${--count})`;
    const r=document.createElement('div');r.setAttribute('role','dialog');r.innerHTML='<h2>Left group</h2><p>Do you want to report this group?</p><button aria-label="Close">Close</button><button>Report</button>';
    r.querySelector('[aria-label="Close"]').onclick=()=>r.remove();r.lastElementChild.onclick=()=>window.actions.push('REPORT');document.body.append(r);
   }; document.body.append(d);
  };document.body.append(menu);
 };document.querySelector('#groups').append(row);
}
</script></body></html>'''

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None, args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1400,'height':1000})
    # Fulfill the synthetic page locally; abort every other request.
    page.route('**/*',lambda route: route.fulfill(status=200,content_type='text/html',body=FIXTURE) if route.request.url==URL else route.abort())
    page.on('dialog',lambda dialog: dialog.accept())
    page.goto(URL)
    page.evaluate(SOURCE)
    page.evaluate('fbGroupRemover.scan()')
    report=page.evaluate('fbGroupRemover.report()')
    assert report['scanComplete'] and len(report['inventory'])==4
    assert not any(x['selected'] for x in report['inventory'])
    assert page.locator('[data-run]').is_disabled()
    print('PASS: complete scan; no default removal selection')
    page.locator('[data-all]').click()
    report=page.evaluate('fbGroupRemover.report()')
    assert {g['id'] for g in report['inventory'] if g['selected']}=={'mock-leave','mock-keep'}
    print('PASS: bulk selection excludes managed and pending groups')
    page.locator('[data-list] label').filter(has_text='Mock keep').locator('input').uncheck()
    page.locator('[data-run]').click()
    page.wait_for_function("document.querySelector('[data-status]').textContent.includes('Audit pending.')",timeout=20000)
    assert page.evaluate('window.actions')==['mock-leave']
    assert page.locator('[data-id="mock-keep"]').count()==1
    assert page.locator('[data-id="mock-admin"]').count()==1
    assert page.locator('[data-id="mock-pending"]').count()==1
    assert page.evaluate('fbGroupRemover.log()[0].result')=='left_group_prompt_pending_audit'
    print('PASS: approved departure, punctuated name, optional report dismissal, protected groups untouched')
    page.reload()
    page.evaluate(SOURCE)
    assert len(page.evaluate('fbGroupRemover.log()'))==1
    assert page.locator('[data-run]').is_disabled()
    print('PASS: same-tab refresh restores journal and prevents duplicate submission')
    page.evaluate('fbGroupRemover.scan()')
    assert not any(g['selected'] for g in page.evaluate('fbGroupRemover.report()')['inventory'])
    assert len(page.evaluate('fbGroupRemover.log()'))==1
    print('PASS: audit clears selections but preserves journal')
    browser.close()
