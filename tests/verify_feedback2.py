"""HTTP checks for the second feedback document. Uses only reserved fictitious QA accounts."""
import csv
import io
import json
import re
import sys
from datetime import date, timedelta
from pathlib import Path
from urllib.parse import urljoin, urlparse, parse_qs
import requests
from bs4 import BeautifulSoup
sys.stdout.reconfigure(encoding='utf-8')
ROOT=Path(__file__).resolve().parents[1];BASE='http://localhost:8000'
f=json.loads((ROOT/'.review/internship-fixture.json').read_text(encoding='utf-8-sig'))
env=dict(l.split('=',1) for l in (ROOT/'.env').read_text(encoding='utf-8-sig').splitlines() if '=' in l and not l.startswith('#'))
checks=[]
def check(ok,label):
 if not ok: raise AssertionError(label)
 checks.append(label);print('PASS:',label,flush=True)
def login(name,password):
 s=requests.Session();r=s.get(BASE+'/login/index.php',timeout=45);token=re.search(r'name="logintoken" value="([^"]+)"',r.text)[1]
 r=s.post(BASE+'/login/index.php',data={'username':name,'password':password,'logintoken':token},timeout=45)
 assert 'ssi-app' in r.text and 'errorcode' not in r.text
 return s
def get(s,path):
 r=s.get(urljoin(BASE,path),timeout=45);check(r.status_code==200 and 'errorcode' not in r.text,'Renders '+path.split('?')[0]);return r
def values(r):
 soup=BeautifulSoup(r.text,'html.parser');form=soup.select_one('form.mform');assert form
 data={}
 for t in form.select('input[name],textarea[name],select[name]'):
  if t.has_attr('disabled') or t.get('type') in ('submit','file','reset','button'): continue
  if t.get('type') in ('checkbox','radio') and not t.has_attr('checked'): continue
  if t.name=='select':
   opts=t.select('option[selected]')
   if t.has_attr('multiple'):data[t['name']]=[o.get('value',o.text) for o in opts];continue
   o=opts[0] if opts else t.select_one('option');data[t['name']]=o.get('value',o.text) if o else ''
  else:data[t['name']]=t.get_text() if t.name=='textarea' else t.get('value','')
 return form,data
def post(s,path,changes):
 r=get(s,path);form,data=values(r);data.update(changes);data['submitbutton']='Lưu thay đổi'
 return s.post(urljoin(r.url,form['action']),data=data,timeout=60)
def denied(r):return 'errorcode' in r.text or r.status_code in (400,403)
admin=login('admin',env['MOODLE_ADMIN_PASSWORD']);student=login(f['users'][0]['username'],f['password']);outsider=login(f['outsider']['username'],f['password']);manager=login(f['manager']['username'],f['password'])
bid=f['batches'][0];mid=f['members'][0];cid=f['courses'][0];uid=f['users'][0]['id'];today=f['today'];yesterday=(date.fromisoformat(today)-timedelta(days=1)).isoformat()
for path in ['/local/ssi/coursecreate.php',f'/local/ssi/members.php?id={cid}','/local/ssi/people.php',f'/local/ssi/clockadmin.php?userid={uid}&date={yesterday}']:
 check(denied(student.get(BASE+path,timeout=45)),'Learner denied admin action '+path.split('?')[0])
r=get(admin,'/local/ssi/?view=manage');soup=BeautifulSoup(r.text,'html.parser')
check(soup.select_one('.ssi-dashboard-grid .ssi-chart-bars') is not None and soup.select_one('a[href*="coursecreate.php"]') is not None,'Admin dashboard exposes charts and a working course creation action')
r=get(student,'/local/ssi/?view=courses');check(f'id={cid}' in r.text and 'Điểm thành phần & lộ trình' in r.text,'Assigned internship course appears with a detailed results link')
r=get(student,f'/local/ssi/learning.php?id={cid}');check('Điểm thành phần và tổng kết' in r.text and 'KPI thực hành' in r.text and 'Chưa có điểm' in r.text,'Learner sees KPI component and missing grade distinctly')
check('Thêm nhiều thành viên' not in r.text,'Learner results do not expose admin authoring controls')
check(denied(student.get(BASE+f'/local/ssi/learning.php?id={cid}&userid={f["users"][-4]["id"]}',timeout=45)) if f['users'][-4]['id']!=uid else denied(student.get(BASE+f'/local/ssi/learning.php?id={cid}&userid={f["outsider"]["id"]}',timeout=45)),'Learner cannot select another person results')
check(denied(outsider.get(BASE+f'/local/ssi/learning.php?id={cid}',timeout=45)) or '/enrol/' in outsider.get(BASE+f'/local/ssi/learning.php?id={cid}',timeout=45).url,'Unenrolled outsider cannot open course results')
r=student.get(BASE+f'/local/ssi/learning.php?id={cid}&tab=journal',timeout=45);check('tab=journal' in r.url and f'mid={mid}' in r.url,'Course KPI activity routes learner to their own intake profile')
r=admin.get(BASE+f'/local/ssi/learning.php?id={cid}&tab=checklist',timeout=45);soup=BeautifulSoup(r.text,'html.parser')
check('tab=checklist' in r.url and soup.select_one('details#ssi-queue[open]') is not None,'Staff course activity opens a learner chooser while preserving the requested tab')
target=soup.select_one(f'a[href*="mid={mid}"][href*="tab=checklist"]');check(target is not None,'Learner chooser points to the requested profile subsection')
r=admin.get(urljoin(BASE,target['href']),timeout=45);check('tab=checklist' in r.url and 'Checklist' in r.text,'Staff can open the selected learner checklist from a course activity')
r=get(admin,f'/local/ssi/portal.php?bid={bid}');soup=BeautifulSoup(r.text,'html.parser')
check(soup.select_one('.ssi-summary-strip') is not None and soup.select_one('a.ssi-chart-bar[href*="focus="]') is not None,'Intake dashboard is compact with clickable chart drilldowns')
chart=soup.select_one('a.ssi-chart-bar[href*="focus=missing"]')['href'];r=get(admin,chart);check(BeautifulSoup(r.text,'html.parser').select_one('details#ssi-queue[open]') is not None,'Clicking a chart opens the filtered work queue')
r=get(manager,f'/local/ssi/portal.php?bid={bid}');check('Hồ sơ & hàng đợi xử lý' not in r.text,'Aggregate-only manager dashboard does not expose learner list')
r=get(student,'/local/ssi/calendar.php');check('SSI-QA-EVENT-OWNER' in r.text and 'SSI-QA-FOREIGN-EVENT' not in r.text,'Calendar shows own events and excludes another account private events');check('Lịch học và hạn nộp' in r.text and 'ssi-month-grid' in r.text,'SSI calendar renders a month grid and event actions')
check(BeautifulSoup(r.text,'html.parser').select_one(f'a[href*="mid={mid}"][href*="tab=journal"]') is not None,'Calendar event links to the correct actionable journal');
r=get(student,'/local/ssi/help.php');check('Hỗ trợ học tập' in r.text and '/course/view.php' in r.text,'Support page links to actually assigned learning content')
r=get(admin,f'/local/ssi/memberexport.php?mid={mid}&asof={today}');check('text/csv' in r.headers.get('Content-Type','') and 'SSI-PRIVATE-NOTE-NOT-FOR-LEARNER' not in r.text,'Individual profile export excludes private mentoring notes')
check('Người học' in r.text and 'KPI tuần' in r.text and len(list(csv.reader(io.StringIO(r.text))))>6,'Individual CSV uses readable Vietnamese labels and contains profile detail rows')
check(denied(student.get(BASE+f'/local/ssi/memberexport.php?mid={mid}',timeout=45)),'Profile export requires an authorized mentor or admin')
r=get(admin,f'/local/ssi/members.php?id={cid}');form,data=values(r);data.update({'users[]':[],'emails':f['outsider']['username']+'\nmissing-person@example.invalid','confirm':'1','submitbutton':'Ghi danh thành viên'})
bad=admin.post(urljoin(r.url,form['action']),data=data,timeout=45);check('Không tìm thấy duy nhất' in bad.text,'Bulk enrolment rejects an invalid row before writing')
check(denied(outsider.get(BASE+f'/local/ssi/learning.php?id={cid}',timeout=45)) or '/enrol/' in outsider.get(BASE+f'/local/ssi/learning.php?id={cid}',timeout=45).url,'Invalid bulk enrolment leaves valid rows unenrolled')
r=post(admin,f'/local/ssi/members.php?id={cid}',{'users[]':[],'emails':f['outsider']['username'],'confirm':'1'});check('Đã ghi danh 1 người' in r.text,'Admin can enrol a pre-created account by username')
r=get(outsider,f'/local/ssi/learning.php?id={cid}');check('Thực tập tích hợp' in r.text,'Bulk enrolment gives the matching course and internship access')
r=post(admin,f'/local/ssi/members.php?id={cid}',{'users[]':[],'emails':f['outsider']['username'],'confirm':'1'});check('bỏ qua 1 người' in r.text,'Repeated enrolment skips an existing account without duplicating membership')
clockpath=f'/local/ssi/clockadmin.php?userid={uid}&date={yesterday}'
r=get(admin,clockpath);form,data=values(r);data.update({'operation':'save','timein':'08:00','timeout':yesterday+'T17:00','reason':'QA HTTP bổ sung giờ quên bấm','submitbutton':'Lưu điều chỉnh'})
bad=dict(data,sesskey='invalid');r=admin.post(urljoin(r.url,form['action']),data=bad,timeout=45);check(denied(r),'Admin direct attendance change rejects invalid CSRF')
r=post(admin,clockpath,{'operation':'save','timein':'08:00','timeout':yesterday+'T17:00','reason':'QA HTTP bổ sung giờ quên bấm'})
check('Đã lưu điều chỉnh' in r.text and 'errorcode' not in r.text,'Admin supplements a missed clock record through the real form')
r=get(admin,f'/local/ssi/?view=clock&scope=team&from={yesterday}&to={yesterday}&userid={uid}');soup=BeautifulSoup(r.text,'html.parser');review=soup.select_one('a[href*="clockreview.php"][href*="event=in"]')['href']
r=get(admin,review);check('Kết luận giờ vào' in r.text and 'Đúng giờ theo đối chiếu admin' in r.text,'Arrival review offers an explicit admin on-time conclusion')
r=post(admin,review,{'decision':'approved','arrivalstatus':'ontime','lateoverride':'0','reason':'QA HTTP admin đối chiếu đúng giờ'});check('Kết luận admin: Đúng giờ' in r.text,'Admin on-time conclusion persists and is shown in the attendance table')
r=post(admin,clockpath,{'operation':'save','timein':'09:00','timeout':yesterday+'T16:00','reason':'QA HTTP sửa giờ thực tế'});check('Đã lưu điều chỉnh' in r.text and 'QA HTTP' in r.text,'Admin edit persists an archived original claim')
r=get(admin,f'/local/ssi/?view=clock&scope=team&from={yesterday}&to={yesterday}&userid={uid}');check('Cần xác nhận lại' in r.text,'Direct edit invalidates a prior arrival decision')
r=post(admin,clockpath,{'operation':'delete','reason':'QA HTTP mở lại chấm công'});check('Đã lưu điều chỉnh' in r.text,'Admin can delete/reset attendance using the real form')
r=get(admin,clockpath);soup=BeautifulSoup(r.text,'html.parser');option=next(o for o in soup.select('select[name=archiveid] option') if o['value']!='0');archiveid=option['value']
r=post(admin,clockpath,{'operation':'restore','archiveid':archiveid,'reason':'QA HTTP khôi phục bản gốc'});check('Đã lưu điều chỉnh' in r.text and 'Đã khôi phục' in r.text,'Admin can restore the deleted claim through the real form')
r=get(student,f'/local/ssi/?view=clock&scope=mine');check(yesterday in r.text and '09:00 / 16:00' in r.text,'Employee personal clock history reflects the restored claim')
suffix=str(int(__import__('time').time()))
created={}
for kind,prefix in [('internship','SSI-QA-F2-HTTP-'),('topic','SSI-QA-F2-TOPIC-')]:
 code=prefix+suffix
 r=post(admin,'/local/ssi/coursecreate.php',{'type':kind,'code':code,'name':'DỮ LIỆU GIẢ · HTTP khóa '+kind,'trainingstart':today,'enddate':(date.fromisoformat(today)+timedelta(days=30)).isoformat(),'pass':'70','summary':'Khóa QA tạm, không phải chương trình SSI thật.'})
 check('Đã tạo khóa học' in r.text and '/learning.php' in r.url,'Admin creates '+kind+' course through the real form')
 created[kind]=int(parse_qs(urlparse(r.url).query)['id'][0])
 r=get(admin,f'/course/view.php?id={created[kind]}');check('DỮ LIỆU GIẢ' in r.text,'Created '+kind+' course opens in native Moodle')
 r=post(admin,'/local/ssi/coursecreate.php',{'type':kind,'code':code,'name':'QA duplicate','trainingstart':today,'enddate':today,'pass':'70','summary':'QA'})
 check('Mã khóa đã được sử dụng' in r.text,'Duplicate '+kind+' code is rejected without creating another course')
(ROOT/'.review/feedback2-http-results.json').write_text(json.dumps({'count':len(checks),'checks':checks,'created_courses':created},ensure_ascii=False,indent=2),encoding='utf-8')
print('TOTAL',len(checks),'feedback2 HTTP assertions passed.')
