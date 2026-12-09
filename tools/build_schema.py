"""Developer-only XMLDB generator; never reads or changes application records."""
from pathlib import Path
import xml.etree.ElementTree as E

root = Path(__file__).resolve().parents[1] / 'local_ssi'
tree = E.parse(root / 'db/install.xml')
tables = tree.getroot().find('TABLES')
spec = {
 'program': ('Immutable effective-dated training and KPI policy versions', 'code:c80,version:i,effective:c10,name:c200,config:t,timecreated:i', [('code-version', 'code,version')]),
 'batch': ('Internship intake; separate from a Moodle course', 'code:c80,name:c200,programid:i,trainingstart:c10,enddate:c10,status:c20,timecreated:i', [('code', 'code')]),
 'member': ('Stable learner membership and three independent start dates', 'batchid:i,userid:i,internstart:c10,trainingstart:c10,roadmapstart:c10,enddate:c10,status:c20,timecreated:i', [('batch-user','batchid,userid')]),
 'scope': ('Explicit mentor and aggregate manager assignment', 'batchid:i,userid:i,role:c20,timecreated:i', [('batch-user-role','batchid,userid,role')]),
 'journal': ('One versioned weekly journal per membership and calendar period', 'memberid:i,period:c10,weeknum:i,stagekey:c40,programid:i,status:c30,revision:i,data:t,score:t,submitted:i,approved:i,timecreated:i,timemodified:i', [('member-period','memberid,period')]),
 'check': ('Checklist evidence and mentor confirmation', 'memberid:i,itemkey:c80,status:c20,evidence:t,confirmedby:i,timemodified:i', [('member-item','memberid,itemkey')]),
 'meeting': ('Mentoring meeting; private notes are separately permission checked', 'memberid:i,mentorid:i,occurred:i,shared:t,private:t,timecreated:i', []),
 'task': ('Assigned follow-up task and result', 'memberid:i,ownerid:i,title:c255,duedate:c10,status:c20,evidence:t,createdby:i,timecreated:i,timemodified:i', []),
 'baseline': ('Dated raw baseline with provenance; excluded from journal totals', 'memberid:i,asof:c10,source:c255,raw:t,normalized:t,timecreated:i', []),
 'attend': ('Training session confirmation or linked makeup; not a clock record', 'memberid:i,sessionkey:c80,status:c20,makeupfor:c80,evidence:t,confirmedby:i,occurred:c10,timemodified:i', [('member-session','memberid,sessionkey')]),
 'correction': ('Clock correction request retaining original record and decision', 'userid:i,dailyid:i,proposedin:i,proposedout:i,reason:t,status:c20,reviewerid:i,response:t,timecreated:i,timemodified:i', []),
 'audit': ('Append-only application revisions and historical snapshots', 'batchid:i,memberid:i,actorid:i,entity:c30,entityid:i,action:c40,payload:t,timecreated:i', []),
 'notice': ('Idempotent notification delivery ledger', 'eventkey:c160,userid:i,timecreated:i', [('event-user','eventkey,userid')]),
 'case': ('Support observation or explicitly verified incident; no automated HR decision', 'memberid:i,status:c20,reason:t,evidence:t,verifiedby:i,timecreated:i,timemodified:i', []),
}
for name, (comment, fieldspec, indexes) in spec.items():
    table_name = 'local_ssi_' + name
    if tables.find(f"TABLE[@NAME='{table_name}']") is not None:
        continue
    table = E.SubElement(tables, 'TABLE', NAME=table_name, COMMENT=comment)
    fields = E.SubElement(table, 'FIELDS')
    E.SubElement(fields, 'FIELD', NAME='id', TYPE='int', LENGTH='10', NOTNULL='true', SEQUENCE='true')
    for part in fieldspec.split(','):
        name, typ = part.split(':')
        attrs = dict(NAME=name, TYPE={'i':'int','c':'char','t':'text'}[typ[0]], NOTNULL='true', SEQUENCE='false')
        if typ[0] == 'i': attrs.update(LENGTH='10', DEFAULT='0')
        if typ[0] == 'c': attrs.update(LENGTH=typ[1:])
        E.SubElement(fields, 'FIELD', **attrs)
    keys = E.SubElement(table, 'KEYS')
    E.SubElement(keys, 'KEY', NAME='primary', TYPE='primary', FIELDS='id')
    for field, ref in [('userid','user'),('memberid','local_ssi_member'),('batchid','local_ssi_batch'),('programid','local_ssi_program')]:
        if fields.find(f"FIELD[@NAME='{field}']") is not None:
            E.SubElement(keys, 'KEY', NAME=field, TYPE='foreign', FIELDS=field, REFTABLE=ref, REFFIELDS='id')
    if indexes:
        ix = E.SubElement(table, 'INDEXES')
        for key, names in indexes: E.SubElement(ix, 'INDEX', NAME=key, UNIQUE='true', FIELDS=names)
tree.getroot().set('VERSION','20261209')
E.indent(tree, space='  ')
tree.write(root / 'db/install.xml', encoding='UTF-8', xml_declaration=True)
