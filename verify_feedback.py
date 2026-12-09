"""HTTP regression suite using a separate fictitious employee and temporary course."""
import concurrent.futures
import json
import re
import sys
from pathlib import Path
import requests
from bs4 import BeautifulSoup

sys.stdout.reconfigure(encoding='utf-8')
ROOT = Path(__file__).resolve().parent
BASE = 'http://localhost:8000'
env = dict(line.split('=', 1) for line in (ROOT / '.env').read_text(encoding='utf-8-sig').splitlines() if '=' in line and not line.startswith('#'))
fixture = json.loads((ROOT / '.review/fixture.json').read_text())
checks = []

def check(ok, label):
    if not ok:
        raise AssertionError(label)
    checks.append(label)
    print('PASS:', label)

def get(session, path):
    page = session.get(BASE + path, timeout=30)
    check(page.status_code == 200 and 'errorcode' not in page.text, 'HTTP page renders: ' + path)
    return page

def login(username, password):
    session = requests.Session()
    page = session.get(BASE + '/login/index.php', timeout=30)
    token = re.search(r'name="logintoken" value="([^"]+)"', page.text)[1]
    page = session.post(BASE + '/login/index.php', data=dict(username=username, password=password, logintoken=token), timeout=30)
    check('ssi-app' in page.text and 'SSI Training' in page.text, username + ' signs in to SSI Training')
    return session

def form_data(page, selector):
    form = BeautifulSoup(page.text, 'html.parser').select_one(selector)
    assert form, selector
    values = {}
    for tag in form.select('input[name],textarea[name],select[name]'):
        if tag.has_attr('disabled') or tag.get('type') in ('submit', 'button', 'file', 'reset'):
            continue
        if tag.get('type') in ('checkbox', 'radio') and not tag.has_attr('checked'):
            continue
        if tag.name == 'textarea':
            value = tag.text
        elif tag.name == 'select':
            if tag.has_attr('multiple'):
                selected = tag.select('option[selected]')
                if not selected:
                    continue
                values[tag['name']] = [option.get('value', option.text) for option in selected]
                continue
            option = tag.select_one('option[selected]') or tag.select_one('option')
            value = option.get('value', option.text) if option else ''
        else:
            value = tag.get('value', '')
        values[tag['name']] = value
    return values

anonymous = requests.get(BASE + '/local/ssi/', allow_redirects=False, timeout=30)
check(anonymous.status_code == 303 and 'login' in anonymous.headers.get('Location', ''), 'Anonymous visitor is redirected to sign in')
student = login(fixture['username'], fixture['password'])
other_session = login(fixture['username'], fixture['password'])
for path in ('/local/ssi/?view=manage', '/local/ssi/schedule.php', '/local/ssi/workforce.php', '/local/ssi/report.php', '/local/ssi/clockdemo.php', f"/local/ssi/course.php?id={fixture['courseid']}"):
    page = student.get(BASE + path, timeout=30)
    check('errorcode' in page.text or page.status_code == 403, 'Learner denied protected endpoint: ' + path)
page = get(student, '/local/ssi/?view=courses')
check('ssi-qa-cover.png' in page.text, 'Course card uses the uploaded native Moodle image')
check('HỌC TẬP & PHÁT TRIỂN' not in page.text and '<span>Training</span>' in page.text, 'Brand is SSI Training without the old subtitle')
page = get(student, '/local/ssi/?view=courses&q=zzzz-no-course')
check('Chưa có khóa học phù hợp' in page.text and '<article class="ssi-card">' not in page.text, 'Course search filters actual enrolments')
page = get(student, '/local/ssi/?view=clock')
check('Bắt đầu ca' in page.text, 'Fresh fixture has no daily record')
bad = student.post(BASE + '/local/ssi/?view=clock', data=dict(sesskey='invalid', clockaction='in'), timeout=30)
page = get(student, '/local/ssi/?view=clock')
check('Bắt đầu ca' in page.text, 'Invalid CSRF token cannot check in')
tokens = [re.search(r'name="sesskey" value="([^"]+)"', s.get(BASE + '/local/ssi/?view=clock', timeout=30).text)[1] for s in (student, other_session)]
def clock(pair):
    session, token = pair
    return session.post(BASE + '/local/ssi/?view=clock', data=dict(sesskey=token, clockaction='in'), timeout=30)
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as executor:
    results = list(executor.map(clock, zip((student, other_session), tokens)))
page = get(student, '/local/ssi/?view=clock')
check('Kết thúc ca' in page.text, 'Concurrent requests leave one open shift')
rows = BeautifulSoup(page.text, 'html.parser').select('table.generaltable tbody tr')
check(len(rows) == 1, 'Two independent sessions produce exactly one daily row')
page = student.post(BASE + '/local/ssi/?view=clock', data=dict(sesskey=tokens[0], clockaction='out'), timeout=30)
check('Đã kết thúc ca hôm nay' in page.text and 'name="clockaction"' not in page.text, 'Clock out locks today and removes the repeat check-in control')
check('Đã chấm công hôm nay' in page.text and 'ssi-clock-locked' in page.text and 'Thử chấm công' not in page.text, 'Finished workday shows an explicit disabled control without admin-only demo actions')
page = student.post(BASE + '/local/ssi/?view=clock', data=dict(sesskey=tokens[0], clockaction='in'), timeout=30)
check('Ngày này đã được ghi nhận' in page.text and 'Đã kết thúc ca hôm nay' in page.text, 'Forged repeat check-in after clock out is rejected')
admin = login('admin', env['MOODLE_ADMIN_PASSWORD'])
clockpage = get(admin, '/local/ssi/?view=clock')
check('Thử chấm công' in clockpage.text and 'Đặt giờ ca & ngưỡng trễ' in clockpage.text, 'Admin has working schedule and demo links on the clock screen')
real_records_before = admin.get(BASE + '/local/ssi/report.php', timeout=30).content
demo = get(admin, '/local/ssi/clockdemo.php')
token = re.search(r'name="sesskey" value="([^"]+)"', demo.text)[1]
demo = admin.post(BASE + '/local/ssi/clockdemo.php', data=dict(sesskey=token, action='reset'), timeout=30)
admin.post(BASE + '/local/ssi/clockdemo.php', data=dict(sesskey='invalid', action='in'), timeout=30)
demo = get(admin, '/local/ssi/clockdemo.php')
check('Chưa bắt đầu ca thử' in demo.text, 'Invalid CSRF token cannot start the admin demo')
demo = admin.post(BASE + '/local/ssi/clockdemo.php', data=dict(sesskey=token, action='in'), timeout=30)
check('Kết thúc ca thử' in demo.text and 'Ca thử đang mở' in demo.text, 'Admin can interactively start a test shift')
demo = admin.post(BASE + '/local/ssi/clockdemo.php', data=dict(sesskey=token, action='in'), timeout=30)
check('Ca thử đã được ghi nhận' in demo.text, 'Repeated demo check-in cannot overwrite the open test shift')
demo = admin.post(BASE + '/local/ssi/clockdemo.php', data=dict(sesskey=token, action='out'), timeout=30)
check('Ca thử đã kết thúc' in demo.text and 'name="action" value="out"' not in demo.text, 'Admin can close a test shift')
demo = admin.post(BASE + '/local/ssi/clockdemo.php', data=dict(sesskey=token, action='reset'), timeout=30)
check('Chưa bắt đầu ca thử' in demo.text and 'Bắt đầu ca thử' in demo.text, 'Admin can reset the demo and test again on the same day')
check(admin.get(BASE + '/local/ssi/report.php', timeout=30).content == real_records_before, 'Demo interactions leave all actual work records unchanged')
page = get(admin, '/local/ssi/?view=manage')
check('Dashboard đợt' in page.text and 'Sửa tên & ảnh' in BeautifulSoup(page.text, 'html.parser').get_text(), 'Admin sees course dashboards and edit-image actions')
page = get(admin, f"/local/ssi/course.php?id={fixture['courseid']}&group={fixture['groupid']}")
check('QA HTTP Fixture' in page.text and 'Tổng quan nhân sự' in page.text, 'Course dashboard reports the correct enrolled group')
page = get(admin, f"/local/ssi/course.php?id={fixture['courseid']}")
check(re.search(r'0?1/0?1/2030', page.text) and re.search(r'0?1/0?4/2030', page.text), 'Course dashboard displays the training-period dates')
bad = admin.get(BASE + f"/local/ssi/course.php?id={fixture['courseid']}&group=999999", timeout=30)
check('errorcode' in bad.text, 'Foreign or missing group cannot be queried through another course')
page = get(admin, f"/course/edit.php?id={fixture['courseid']}")
values = form_data(page, 'form.mform')
with (ROOT / 'local_ssi/assets/ssi-official-hero.png').open('rb') as image:
    upload = admin.post(BASE + '/repository/repository_ajax.php?action=upload', data={
        'repo_id':fixture['uploadrepo'], 'ctx_id':fixture['contextid'], 'itemid':values['overviewfiles_filemanager'],
        'sesskey':values['sesskey'], 'savepath':'/', 'title':'ssi-qa-cover.png', 'overwrite':1,
        'accepted_types[]':'.png', 'maxbytes':10485760,
    }, files={'repo_upload_file':('ssi-qa-cover.png',image,'image/png')}, timeout=30)
check(upload.status_code == 200 and not upload.json().get('error') and upload.json().get('url'), 'Admin uploads a course cover through the real Moodle upload endpoint')
values['fullname'] = 'QA Đợt đào tạo đã chỉnh sửa'
values['saveanddisplay'] = 'Save and display'
page = admin.post(BASE + f"/course/edit.php?id={fixture['courseid']}", data=values, timeout=30)
check(page.status_code == 200 and 'errorcode' not in page.text and '/course/view.php' in page.url, 'Native course edit finishes successfully and redirects to the course')
page = get(student, '/local/ssi/?view=courses')
check('QA Đợt đào tạo đã chỉnh sửa' in page.text and 'ssi-qa-cover.png' in page.text, 'Admin edits persist and learner cards show the new name with uploaded cover')
page = get(admin, '/local/ssi/schedule.php')
values = form_data(page, 'form.mform')
valid_schedule = dict(values)
values.update(shiftstart='25:00', submitbutton='Lưu lịch chấm công')
bad = admin.post(BASE + '/local/ssi/schedule.php', data=values, timeout=30)
check('Nhập giờ hợp lệ' in bad.text, 'Admin schedule form rejects invalid time over HTTP')
valid_schedule['submitbutton'] = 'Lưu lịch chấm công'
saved = admin.post(BASE + '/local/ssi/schedule.php', data=valid_schedule, timeout=30)
check(saved.status_code == 200 and 'Đã lưu lịch chấm công' in saved.text, 'Admin can save a valid shift schedule over HTTP')
saved_values = form_data(saved, 'form.mform')
check(all(saved_values[key] == valid_schedule[key] for key in ('shiftstart','shiftend','latefrom')), 'Saved shift settings round-trip without changing the branch schedule')
page = get(admin, '/local/ssi/workforce.php')
check('ssiqa-http@example.invalid' in page.text and 'Bảng công theo ngày' in page.text, 'Admin workforce report reads the persisted HTTP check-in')
page = get(admin, '/local/ssi/report.php')
csv = page.content.decode('utf-8-sig')
check('text/csv' in page.headers.get('Content-Type', '') and 'ssiqa-http' in csv and 'Ngưỡng trễ' in csv, 'CSV exports the new daily schedule and arrival fields')
bad = admin.get(BASE + '/local/ssi/report.php?from=2030-02-30&to=2030-03-01', timeout=30)
check('text/csv' not in bad.headers.get('Content-Type', ''), 'CSV rejects an invalid calendar date')
for path in ('/admin/user.php', '/course/management.php', '/cohort/index.php'):
    page = admin.get(BASE + path, timeout=30)
    if '/mod/quiz/' not in path:
        check(page.status_code == 200 and 'errorcode' not in page.text, 'Native Moodle management remains usable: ' + path)
result = dict(passed=checks, count=len(checks))
(ROOT / 'feedback-verification.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
print(f'ALL {len(checks)} FEEDBACK HTTP CHECKS PASSED')
