"""Local HTTP workflows and measured load. Never uses the reference workbook's people."""
import concurrent.futures
import json
import re
import statistics
import sys
import time
from datetime import date, timedelta
from urllib.parse import urljoin, urlparse, parse_qs
from pathlib import Path

import requests
from bs4 import BeautifulSoup

sys.stdout.reconfigure(encoding='utf-8')
ROOT = Path(__file__).resolve().parents[1]
BASE = 'http://localhost:8000'
FIXTURE = json.loads((ROOT / '.review/internship-fixture.json').read_text())
CHECKS = []


def check(ok, label):
    if not ok:
        raise AssertionError(label)
    CHECKS.append(label)
    print('PASS:', label, flush=True)


def login(user):
    s = requests.Session()
    page = s.get(BASE + '/login/index.php', timeout=60)
    token = re.search(r'name="logintoken" value="([^"]+)"', page.text)[1]
    page = s.post(BASE + '/login/index.php', data={'username': user['username'], 'password': FIXTURE['password'], 'logintoken': token}, timeout=60)
    assert 'ssi-app' in page.text and 'errorcode' not in page.text
    return s


def get(s, path):
    r = s.get(BASE + path, timeout=60)
    check(r.status_code == 200 and 'errorcode' not in r.text, 'Renders ' + path)
    return r


def form_values(page):
    form = BeautifulSoup(page.text, 'html.parser').select_one('form.mform')
    assert form, 'Native Moodle form exists'
    data = {}
    for t in form.select('input[name],select[name],textarea[name]'):
        if t.has_attr('disabled') or t.get('type') in ('button', 'submit', 'file', 'reset'):
            continue
        if t.get('type') in ('checkbox', 'radio') and not t.has_attr('checked'):
            continue
        if t.name == 'select':
            o = t.select_one('option[selected]') or t.select_one('option')
            data[t['name']] = o.get('value', o.text) if o else ''
        else:
            data[t['name']] = t.text if t.name == 'textarea' else t.get('value', '')
    return data


def post_form(s, path, values):
    page = get(s, path)
    data = form_values(page)
    data.update(values)
    data['submitbutton'] = 'Lưu thay đổi'
    action = BeautifulSoup(page.text, 'html.parser').select_one('form.mform')['action']
    r = s.post(urljoin(page.url, action), data=data, timeout=60)
    check(r.status_code == 200 and 'errorcode' not in r.text, 'POST completes ' + path)
    return r


mid, othermid = FIXTURE['members'][0], FIXTURE['members'][-1]
bid, otherbid = FIXTURE['batches']
student = login(FIXTURE['users'][0])
mentor = login(FIXTURE['mentor'])
manager = login(FIXTURE['manager'])
outsider = login(FIXTURE['outsider'])
env = dict(line.split('=', 1) for line in (ROOT / '.env').read_text(encoding='utf-8-sig').splitlines() if '=' in line and not line.startswith('#'))
admin = requests.Session()
page = admin.get(BASE + '/login/index.php', timeout=30)
token = re.search(r'name="logintoken" value="([^"]+)"', page.text)[1]
page = admin.post(BASE + '/login/index.php', data={'username': 'admin', 'password': env['MOODLE_ADMIN_PASSWORD'], 'logintoken': token}, timeout=60)
check('ssi-app' in page.text, 'Local admin signs in without exposing credentials')
check(requests.get(BASE + '/local/ssi/portal.php', allow_redirects=False, timeout=30).status_code == 303, 'Anonymous portal requires login')
for tab in ['overview', 'training', 'roadmap', 'journal', 'checklist', 'mentoring', 'baseline', 'history']:
    r = get(student, f'/local/ssi/portal.php?mid={mid}&tab={tab}')
    check('SSI-PRIVATE-NOTE-NOT-FOR-LEARNER' not in r.text, 'Private notes absent in learner ' + tab)
for who, session, path in [
    ('learner cross profile', student, f'/local/ssi/portal.php?mid={othermid}'),
    ('mentor cross batch', mentor, f'/local/ssi/portal.php?mid={othermid}'),
    ('manager detail', manager, f'/local/ssi/portal.php?mid={mid}'),
    ('manager cross batch', manager, f'/local/ssi/portal.php?bid={otherbid}'),
    ('unassigned outsider', outsider, f'/local/ssi/portal.php?mid={mid}'),
    ('learner CSV', student, f'/local/ssi/export.php?bid={bid}'),
    ('manager CSV', manager, f'/local/ssi/export.php?bid={bid}'),
    ('learner import', student, f'/local/ssi/import.php?bid={bid}'),
    ('learner create intake', student, '/local/ssi/portal.php?form=batch'),
    ('learner attendance', student, f'/local/ssi/portal.php?mid={mid}&form=attendance'),
]:
    page = session.get(BASE + path, timeout=30)
    check('errorcode' in page.text or page.status_code == 403, 'Denied ' + who)
r = get(manager, f'/local/ssi/portal.php?bid={bid}')
check('Hồ sơ & hàng đợi xử lý' not in r.text and 'chỉ được xem tổng hợp' in r.text, 'Manager receives aggregates without learner list')
r = get(mentor, f'/local/ssi/portal.php?mid={mid}&tab=mentoring')
check('SSI-PRIVATE-NOTE-NOT-FOR-LEARNER' in r.text, 'Author mentor can access own private note')
r = mentor.get(BASE + f'/local/ssi/export.php?bid={bid}', timeout=60)
check(r.status_code == 200 and 'text/csv' in r.headers.get('Content-Type', '') and 'SSI-PRIVATE' not in r.text, 'Scoped CSV excludes private notes')
check('no-store' in r.headers.get('Cache-Control', ''), 'CSV is private and not cached')
path = f'/local/ssi/portal.php?mid={mid}&form=check&tab=checklist&item=task1'
page = get(student, path)
data = form_values(page)
data.update({'sesskey': 'forged', 'evidence': 'CSRF-MUST-NOT-PERSIST', 'operation': 'submit', 'submitbutton': 'Lưu'})
student.post(urljoin(page.url, BeautifulSoup(page.text, 'html.parser').select_one('form.mform')['action']), data=data, timeout=30)
check('CSRF-MUST-NOT-PERSIST' not in get(student, f'/local/ssi/portal.php?mid={mid}&tab=checklist').text, 'Forged CSRF cannot save checklist')
payload = '<script>alert("qa")</script> minh chứng QA'
r = post_form(student, path, {'evidence': payload, 'operation': 'submit'})
check('&lt;script&gt;' in r.text and '<script>alert("qa")</script>' not in r.text, 'Stored evidence is escaped against XSS')
r = post_form(mentor, path, {'operation': 'confirm'})
check('Đã xác nhận' in r.text, 'Mentor confirms submitted checklist via native form')
path = f'/local/ssi/portal.php?mid={mid}&tab=journal&form=journal'
r = post_form(mentor, path, {'feedback': 'HTTP-QA yêu cầu bổ sung', 'operation': 'changes'})
check('Cần chỉnh sửa' in r.text, 'Mentor requests changes through HTTP')
page = get(student, path)
data = form_values(page)
data.update({'metric_video': '0', 'metric_followers': '0', 'summary': 'HTTP-QA báo cáo không phát sinh', 'evidence': 'Dữ liệu giả', 'operation': 'submit', 'submitbutton': 'Lưu'})
stale = dict(data)
r = student.post(urljoin(page.url, BeautifulSoup(page.text, 'html.parser').select_one('form.mform')['action']), data=data, timeout=30)
check('Chờ duyệt' in r.text, 'Zero video journal submits via real Moodle form')
r = student.post(urljoin(page.url, BeautifulSoup(page.text, 'html.parser').select_one('form.mform')['action']), data=stale, timeout=30)
check('errorcode' not in r.text, 'HTTP duplicate submit does not create server exception')
r = post_form(mentor, path, {'feedback': 'HTTP-QA đã đối chiếu', 'operation': 'approve'})
check('Đã duyệt' in r.text, 'Mentor approves journal via HTTP')
r = get(student, path)
soup = BeautifulSoup(r.text, 'html.parser')
check(soup.select_one('details[open]') is not None and 'được khóa chỉnh sửa' in r.text, 'Approved journal opens its read-only detail with an explicit lock reason')
path = f"/local/ssi/portal.php?mid={mid}&tab=mentoring&form=taskupdate&task={FIXTURE['task']}"
r = post_form(student, path, {'evidence': 'HTTP-QA kết quả', 'operation': 'submit'})
check('HTTP-QA kết quả' in r.text, 'Learner submits assigned task result')
r = post_form(mentor, path, {'evidence': 'HTTP-QA đã xác nhận', 'operation': 'confirm'})
check('Đã xác nhận' in r.text, 'Mentor confirms task completion')
r = get(student, f'/local/ssi/portal.php?mid={mid}&tab=mentoring')
check(f'&amp;task={FIXTURE["task"]}' not in r.text, 'Completed task does not offer an invalid learner edit action')

# Follow the HTML form action, without preserving the original query URL by hand.
# This catches the browser-only bug where Moodle stripped form/bid/mid/item/task.
path = '/local/ssi/portal.php?form=batch'
page = get(admin, path)
soup = BeautifulSoup(page.text, 'html.parser')
check(soup.select_one('input[name=form]')['value'] == 'batch', 'Real form preserves operation as a hidden parameter')
check(soup.select_one('input[name=enddate]')['type'] == 'date', 'Intake dates use a native date picker')
start = date.today().isoformat()
end = (date.today() + timedelta(days=90)).isoformat()
values = {'code':'SSI-QA-HTTP-FORM','name':'DỮ LIỆU GIẢ • tạo đợt qua nút Lưu',
          'programid':str(FIXTURE['formprogramid']),'trainingstart':start,'enddate':end,'status':'active'}
r = post_form(admin, path, values | {'enddate':'2000-01-01'})
check('Ngày kết thúc phải' in r.text and BeautifulSoup(r.text,'html.parser').select_one('form.mform') is not None, 'Invalid end date stays on the form with a field error')
r = post_form(admin, path, values)
formbid = int(parse_qs(urlparse(r.url).query)['bid'][0])
check('DỮ LIỆU GIẢ • tạo đợt qua nút Lưu' in r.text and formbid > 0, 'Browser-action POST creates a real intake and opens it')
r = post_form(admin, path, values)
check('Mã đợt đã được sử dụng' in r.text and 'errorcode' not in r.text, 'Duplicate intake code gives a recoverable error')
r = post_form(admin, f'/local/ssi/portal.php?bid={formbid}&form=batch', {'name':'DỮ LIỆU GIẢ • đã sửa qua form'})
check('DỮ LIỆU GIẢ • đã sửa qua form' in r.text, 'Intake edit preserves its target ID through the form action')
r = post_form(admin, f'/local/ssi/portal.php?bid={formbid}&form=member', {
    'userid':str(FIXTURE['users'][0]['id']),'internstart':start,'trainingstart':start,'roadmapstart':start,'enddate':end,'status':'active'})
check('Hồ sơ #' in r.text and 'DỮ LIỆU GIẢ • đã sửa qua form' in r.text, 'Add-member browser action retains the selected intake')
r = post_form(admin, f'/local/ssi/portal.php?bid={formbid}&form=scope', {'userid':str(FIXTURE['mentor']['id']),'role':'mentor','operation':'assign'})
check('Đã lưu thay đổi' in r.text, 'Mentor assignment submits through its actual action')
path = f'/local/ssi/portal.php?bid={formbid}&form=policy'
page = get(admin, path)
soup = BeautifulSoup(page.text, 'html.parser')
check(len(soup.select('details.ssi-policy-section')) == 7 and len(soup.select('details.ssi-policy-section[open]')) == 1,
      'Program form starts with seven compact sections and only general settings open')
check(len(soup.select('details.ssi-policy-subsection')) == 16, 'Seven sessions and nine stages have independent disclosures')
r = post_form(admin, path, {'name':'DỮ LIỆU GIẢ • phiên bản form đã lưu','pass':'92','improve':'71'})
check('Đã lưu thay đổi' in r.text and 'errorcode' not in r.text, 'Program settings save through the actual browser action')
r = get(admin, '/local/ssi/portal.php?form=batch')
check('DỮ LIỆU GIẢ • phiên bản form đã lưu' in r.text, 'Saved isolated program version is available to intake selection')

# Administrative forms use the same real HTTP endpoint as the product.
for kind in ('batch', 'member', 'scope', 'policy'):
    get(admin, f'/local/ssi/portal.php?bid={bid}&form={kind}')
path = f'/local/ssi/portal.php?bid={bid}&form=policy'
r = post_form(admin, path, {'pass': '60', 'improve': '70'})
check('Ngưỡng hoặc cơ sở tuần không hợp lệ' in r.text, 'Friendly policy form rejects reversed thresholds without creating a version')
path = f'/local/ssi/portal.php?mid={mid}&form=baseline&tab=baseline'
r = post_form(mentor, path, {'asofdate': '2026-12-03', 'source': 'HTTP-QA synthetic baseline', 'raw': '30–40 follower',
                           'metric': 'followers', 'valuetype': 'range', 'unit': 'người', 'minimum': '30', 'maximum': '40'})
check('30–40' in r.text and 'HTTP-QA synthetic baseline' in r.text, 'Baseline range persists through friendly form without midpoint conversion')
path = f'/local/ssi/portal.php?mid={mid}&form=attendance&tab=training'
post_form(mentor, path, {'sessionkey': 'session1', 'status': 'absent', 'occurred': time.strftime('%Y-%m-%d'), 'evidence': 'HTTP-QA absence'})
r = post_form(mentor, path, {'sessionkey': 'session1', 'status': 'makeup', 'occurred': time.strftime('%Y-%m-%d'), 'evidence': 'HTTP-QA makeup confirmed'})
check('Đã học bù' in r.text and 'HTTP-QA makeup confirmed' in r.text, 'Linked makeup works through native form')

# Two independent sessions race to create the same learner's first journal.
mid2 = FIXTURE['members'][1]
pair = [login(FIXTURE['users'][1]), login(FIXTURE['users'][1])]
path = f'/local/ssi/portal.php?mid={mid2}&form=journal&tab=journal'
posts = []
for session in pair:
    values = form_values(get(session, path))
    values.update({'summary': 'Concurrent QA journal', 'evidence': 'Fake only', 'metric_video': '0', 'metric_followers': '0', 'operation': 'submit', 'submitbutton': 'Lưu'})
    posts.append((session, values))
def race(pair):
    session, values = pair
    return session.post(BASE + path, data=values, timeout=60)
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
    responses = list(pool.map(race, posts))
check(all('errorcode' not in r.text and r.status_code == 200 for r in responses), 'Concurrent journal writes produce success or useful stale revision message')
r = get(pair[0], f'/local/ssi/portal.php?mid={mid2}&tab=journal')
tables = BeautifulSoup(r.text, 'html.parser').select('.ssi-data-table table')
journal_table = next(t for t in tables if 'Kỳ đầu tuần' in t.get_text())
rows = journal_table.select('tbody tr')
check(len(rows) == 1, 'Concurrent first submissions leave exactly one journal')
filtered = get(mentor, f'/local/ssi/portal.php?bid={bid}&stage=conversion')
check('Thử nghiệm e2e001' not in filtered.text, 'Stage filter also restricts learner detail table')
r = mentor.get(BASE + f'/local/ssi/export.php?bid={bid}&stage=conversion', timeout=60)
check(len(r.text.strip().splitlines()) == 1, 'CSV applies the same stage filter as dashboard')

# One independently authenticated account per worker; each worker makes three requests in sequence.
load_results = []
if '--skip-load' not in sys.argv:
    from measure_load import measure
    load_results = measure(FIXTURE, BASE)
    for record in load_results:
        check(record['errors'] == 0, f"{record['sessions']} independent sessions: {record['requests']} HTTP requests, no errors")

(ROOT / '.review/internship-http-results.json').write_text(json.dumps({'checks': CHECKS, 'load': load_results, 'created': time.strftime('%Y-%m-%dT%H:%M:%S')}, ensure_ascii=False, indent=2), encoding='utf-8')
print(f'TOTAL {len(CHECKS)} HTTP assertions passed.')
