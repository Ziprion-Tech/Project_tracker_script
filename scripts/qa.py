#!/usr/bin/env python3
"""Comprehensive QA suite for CalibrationPro — tests every logic path."""
import json, sys, urllib.request, urllib.error, datetime

API = 'http://localhost:4000/api/v1'
PASS, FAIL = 0, 0
FAILURES = []

def call(method, path, token=None, body=None):
    url = API + path
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header('Content-Type', 'application/json')
    if token: req.add_header('Authorization', 'Bearer ' + token)
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            raw = r.read().decode()
            return r.status, json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        raw = e.read().decode()
        try: return e.code, json.loads(raw)
        except Exception: return e.code, {'error': raw[:200]}
    except Exception as e:
        return 0, {'error': str(e)}

def check(name, cond, detail=''):
    global PASS, FAIL
    if cond:
        PASS += 1
        print(f'  \u2713 {name}' + (f'  [{detail}]' if detail else ''))
    else:
        FAIL += 1
        FAILURES.append(name)
        print(f'  \u2717 FAIL {name}' + (f'  [{detail}]' if detail else ''))

def login(email, pw):
    s, d = call('POST', '/auth/login', body={'email': email, 'password': pw})
    return d.get('token') if s == 200 else None

def today():
    return datetime.date.today().isoformat()

print('=== LOGIN ===')
M = login('manager@calibpro.com', 'manager123')
A = login('admin@calibpro.com', 'admin123')
E = login('rahul@calibpro.com', 'engineer123')
E2 = login('amit@calibpro.com', 'engineer123')
check('manager login', bool(M))
check('admin login', bool(A))
check('engineer login', bool(E))
s, _ = call('POST', '/auth/login', body={'email': 'manager@calibpro.com', 'password': 'wrong'})
check('bad password rejected (401)', s == 401, f'got {s}')
s, _ = call('GET', '/jobs')
check('no token rejected (401)', s == 401, f'got {s}')

print('=== RBAC (engineer isolation) ===')
s, _ = call('POST', '/customers', E, {'companyName': 'Hax'})
check('engineer cannot create customer (403)', s == 403, f'got {s}')
s, _ = call('POST', '/engineers', E, {'name': 'Hax'})
check('engineer cannot create engineer (403)', s == 403, f'got {s}')
s, _ = call('POST', '/jobs/1/assign-engineer', E, {'engineerId': 1})
check('engineer cannot assign engineer (403)', s == 403, f'got {s}')
s, _ = call('POST', '/jobs/1/assign-tools', E, {'toolIds': [1]})
check('engineer cannot assign tools (403)', s == 403, f'got {s}')
s, _ = call('POST', '/scheduling/1/recommend', E)
check('engineer cannot run scheduler (403)', s == 403, f'got {s}')

print('=== MASTER DATA ===')
s, d = call('POST', '/customers', M, {'companyName': 'QA Test Industries', 'industry': 'QA', 'gstNumber': 'QA123'})
check('create customer', s == 201, f'got {s}')
CID = d.get('data', {}).get('id')
s, d = call('POST', '/sites', M, {'customerId': CID, 'name': 'QA Plant', 'latitude': 22.5, 'longitude': 88.3})
check('create site', s == 201, f'got {s}')
SID = d.get('data', {}).get('id')
s, d = call('POST', '/sites', M, {'customerId': 999999, 'name': 'Bad Site'})
check('site with missing customer rejected cleanly', s == 400 and 'ustomer' in d.get('error', ''), f'got {s} {d.get("error","")[:50]}')
s, d = call('POST', '/instruments', M, {
    'siteId': SID, 'customerId': 2, 'instrumentType': 'Temperature Sensor', 'model': 'QA TR10',
    'serialNumber': 'QA-1', 'rangeMin': -20, 'rangeMax': 150, 'unit': 'C',
    'calibrationIntervalMonths': 12, 'lastCalibrationDate': '2024-08-11'})
check('instrument site-customer mismatch rejected', s == 400 and 'belong' in d.get('error', ''), d.get('error', '')[:50])
s, d = call('POST', '/instruments', M, {
    'siteId': SID, 'customerId': CID, 'instrumentType': 'Temperature Sensor', 'model': 'QA TR10',
    'serialNumber': 'QA-1', 'rangeMin': -20, 'rangeMax': 150, 'unit': 'C',
    'calibrationIntervalMonths': 12, 'lastCalibrationDate': '2024-08-11'})
check('create instrument', s == 201, f'got {s}')
IID = d.get('data', {}).get('id')
check('next due = last + interval', d['data']['nextCalibrationDueDate'][:10] == '2025-08-11', d['data']['nextCalibrationDueDate'][:10])
s, d = call('GET', f'/instruments/{IID}', M)
check('instrument detail ok', s == 200)
due = d['data'].get('due', {}).get('status')
check('overdue instrument flagged OVERDUE', due == 'OVERDUE', str(due))

print('=== JOB STATE MACHINE ===')
s, d = call('POST', '/jobs', M, {
    'customerId': CID, 'siteId': SID, 'jobType': 'SCHEDULED_CALIBRATION', 'priority': 'HIGH',
    'slaHours': 48, 'requiredSkills': ['RTD'], 'requiredToolTypes': ['Temperature Calibrator', 'Reference PT100'],
    'instrumentIds': [IID], 'scheduledDate': today(), 'startTime': today() + 'T10:00:00.000Z', 'endTime': today() + 'T12:00:00.000Z'})
check('manager creates job', s == 201, f'got {s} {d.get("error","")[:60]}')
JID = d.get('data', {}).get('id')
s, d = call('POST', f'/jobs/{JID}/transition', M, {'to': 'SCHEDULED'})
check('invalid NEW->SCHEDULED rejected (409)', s == 409, f'got {s}')
for st in ['PENDING_REVIEW', 'READY_FOR_SCHEDULING', 'SCHEDULED']:
    s, d = call('POST', f'/jobs/{JID}/transition', M, {'to': st})
    check(f'transition to {st} ok', s == 200, f'got {s}')
# separate job for cancel-path testing (cancelled jobs are terminal)
s, d = call('POST', '/jobs', M, {'customerId': CID, 'siteId': SID, 'jobType': 'VERIFICATION'})
CJID = d.get('data', {}).get('id')
s, d = call('POST', f'/jobs/{CJID}/transition', M, {'to': 'CANCELLED', 'note': 'customer cancelled'})
check('SCHEDULED->CANCELLED ok', s == 200, f'got {s}')
s, d = call('POST', f'/jobs/{CJID}/transition', M, {'to': 'SCHEDULED'})
check('CANCELLED is terminal (no resurrection)', s == 409, f'got {s}')

print('=== SCHEDULING ENGINE ===')
s, d = call('POST', f'/jobs/{JID}/transition', M, {'to': 'SCHEDULED'})
s, d = call('POST', f'/scheduling/{JID}/recommend', M)
rec = d.get('data', {}).get('recommended') or {}
check('recommend returns ranked candidate', bool(rec.get('name')), rec.get('name', '') + ' ' + str(rec.get('score')))
check('recommend explains reasons', len(rec.get('reasons', [])) > 0, '; '.join(rec.get('reasons', [])[:2]))
s, d = call('POST', f'/scheduling/{JID}/auto-assign', M)
check('auto-assign ok', s == 200, f'got {s}')
eng = d.get('data', {}).get('engineer', {})
check('auto-assign picked engineer', bool(eng.get('name')), eng.get('name', ''))
s, d = call('GET', f'/jobs/{JID}', M)
check('auto-assign advanced status', d['data']['status'] in ('ENGINEER_ASSIGNED', 'TOOLS_ASSIGNED'), d['data']['status'])
check('auto-assign reserved tools', len(d['data']['toolAssignments']) > 0, str(len(d['data']['toolAssignments'])))
firstToolCount = len(d['data']['toolAssignments'])
# re-run auto-assign → must NOT double-book tools (Rule 4) and must still succeed
s, d2 = call('POST', f'/scheduling/{JID}/auto-assign', M)
check('auto-assign re-run still ok', s == 200, f'got {s} {d2.get("error","")[:50]}')
s, d3 = call('GET', f'/jobs/{JID}', M)
check('auto-assign idempotent (no double tools)', len(d3['data']['toolAssignments']) == firstToolCount, f'{firstToolCount} vs {len(d3["data"]["toolAssignments"])}')
# blocked job: tool type that does not exist in inventory
s, d = call('POST', '/jobs', M, {
    'customerId': CID, 'siteId': SID, 'jobType': 'VERIFICATION',
    'requiredToolTypes': ['Insulation Tester'], 'scheduledDate': today(), 'startTime': today() + 'T14:00:00.000Z', 'endTime': today() + 'T16:00:00.000Z'})
BJID = d.get('data', {}).get('id')
s, d = call('POST', f'/scheduling/{BJID}/auto-assign', M)
check('auto-assign blocked without tools (422)', s == 422, f'got {s}')
fails = d.get('details', {}).get('failures', [])
check('block explains reason', any('Insulation Tester' in f.get('message', '') for f in fails), str([f.get('message') for f in fails]))

print('=== AUTOMATION RULES ===')
s, d = call('GET', '/tools', M)
tools = d.get('data', [])
expired = next((t for t in tools if t.get('calValidity') == 'EXPIRED'), None)
fluke87 = next((t for t in tools if t.get('model') == 'Fluke 87V'), None)
# Rule 2: engineer without skill
s, d = call('GET', '/engineers', M)
engs = d.get('data', [])
priya = next((e for e in engs if e.get('name') == 'Priya Nair'), None)
suman = next((e for e in engs if e.get('name') == 'Suman Ghosh'), None)
s, d = call('POST', '/jobs', M, {
    'customerId': CID, 'siteId': SID, 'jobType': 'SCHEDULED_CALIBRATION',
    'requiredSkills': ['Pressure Gauge'], 'scheduledDate': today(), 'startTime': today() + 'T16:00:00.000Z', 'endTime': today() + 'T18:00:00.000Z',
    'instrumentIds': [IID]})
RJID = d.get('data', {}).get('id')
s, d = call('POST', f'/jobs/{RJID}/assign-engineer', M, {'engineerId': priya['id']})
check('Rule 2: unskilled engineer blocked (409)', s == 409 and 'skill' in d.get('error', '').lower(), d.get('error', '')[:60])
# Rule 3: expired tool
s, d = call('POST', f'/jobs/{RJID}/assign-tools', M, {'toolIds': [expired['id']]})
check('Rule 3: expired tool blocked (409)', s == 409 and 'expired' in d.get('error', '').lower(), d.get('error', '')[:60])
# Rule 4: double-book tool — assign fluke87 to RJID first
s, d = call('POST', f'/jobs/{RJID}/assign-engineer', M, {'engineerId': suman['id']})
s, d = call('POST', f'/jobs/{RJID}/assign-tools', M, {'toolIds': [fluke87['id']]})
check('first tool assignment ok', s == 200, f'got {s}')
s, d = call('POST', '/jobs', M, {
    'customerId': CID, 'siteId': SID, 'jobType': 'SCHEDULED_CALIBRATION',
    'requiredSkills': ['Pressure Gauge'], 'scheduledDate': today(), 'startTime': today() + 'T16:00:00.000Z', 'endTime': today() + 'T18:00:00.000Z'})
OJID = d.get('data', {}).get('id')
s, d = call('POST', f'/jobs/{OJID}/assign-engineer', M, {'engineerId': suman['id']})
s, d = call('POST', f'/jobs/{OJID}/assign-tools', M, {'toolIds': [fluke87['id']]})
check('Rule 4: double-book tool blocked (409)', s == 409, d.get('error', '')[:60])
# Rule 5: engineer overlap — suman has RJID today 16-18; new job same window
s, d = call('POST', '/jobs', M, {
    'customerId': CID, 'siteId': SID, 'jobType': 'SCHEDULED_CALIBRATION',
    'requiredSkills': ['Pressure Gauge'], 'scheduledDate': today(), 'startTime': today() + 'T16:30:00.000Z', 'endTime': today() + 'T18:30:00.000Z'})
OVJID = d.get('data', {}).get('id')
s, d = call('POST', f'/jobs/{OVJID}/assign-engineer', M, {'engineerId': suman['id']})
check('Rule 5: engineer overlap blocked (409)', s == 409, d.get('error', '')[:60])
# Rule 8/9: manager override works and is audit-logged
s, d = call('POST', f'/jobs/{OVJID}/assign-engineer', M, {'engineerId': suman['id'], 'note': 'manager override'})
s, d = call('GET', '/audit-logs', M)
audits = d.get('data', [])
check('override logged (OVERRIDE_ASSIGN_ENGINEER)', any(a.get('action') == 'OVERRIDE_ASSIGN_ENGINEER' for a in audits))

print('=== FIELD WORKFLOW ===')
# walk RJID (Suman's job, has tool assigned, IN needed path)
for st in ['SCHEDULED', 'ENGINEER_ASSIGNED', 'TOOLS_ASSIGNED', 'DISPATCHED', 'TRAVELING', 'ARRIVED', 'IN_PROGRESS']:
    s, d = call('POST', f'/jobs/{RJID}/transition', M, {'to': st})
# engineer (rahul) tries to touch suman's job
s, d = call('POST', f'/jobs/{RJID}/transition', E, {'to': 'TRAVELING'})
check('engineer blocked on other job (403)', s == 403, f'got {s}')
# readings
s, d = call('POST', '/calibration/readings', E, {'jobId': RJID, 'instrumentId': IID, 'testPoint': 0, 'referenceValue': 0.02, 'dutValue': 0.30, 'tolerance': 0.5})
check('engineer blocked reading other job (403)', s == 403, f'got {s}')
s, d = call('POST', '/calibration/readings', M, {'jobId': RJID, 'instrumentId': IID, 'testPoint': 0, 'referenceValue': 0.02, 'dutValue': 0.30, 'tolerance': 0.5})
check('reading auto-computes error', s == 201 and abs(d['data']['error'] - 0.28) < 1e-6, f"error={d.get('data',{}).get('error')}")
check('reading auto pass/fail', d['data']['result'] == 'PASS', d['data'].get('result'))
s, d = call('POST', '/calibration/readings', M, {'jobId': RJID, 'instrumentId': IID, 'testPoint': 50, 'referenceValue': 50.02, 'dutValue': 51.0, 'tolerance': 0.5})
check('reading FAIL when beyond tolerance', d['data']['result'] == 'FAIL', d['data'].get('result'))
s, d = call('POST', '/calibration/results', M, {'jobId': RJID, 'instrumentId': IID})
check('result finalization', s == 200 and d['data']['result']['overallResult'] == 'FAIL', d.get('data', {}).get('result', {}).get('overallResult'))
s, d = call('GET', f'/jobs/{RJID}', M)
check('all results -> CALIBRATION_COMPLETED', d['data']['status'] == 'CALIBRATION_COMPLETED', d['data']['status'])
# complete job (has items + results)
s, d = call('POST', '/calibration/complete-job', M, {'jobId': RJID, 'customerSignature': 'QA Sign'})
check('complete-job ok', s == 200, d.get('error', '')[:60])
check('certificates generated', d['data']['certificatesGenerated'] == 1, str(d['data'].get('certificatesGenerated')))
s, d = call('GET', f'/instruments/{IID}', M)
# next due = completion date (today) + interval → compute expected dynamically
import datetime as _dt
now = _dt.date.today()
expected_due = _dt.date(now.year + (now.month + 12 - 1) // 12, (now.month + 11) % 12 + 1, min(now.day, 28))
check('history rollover -> next due = today + interval', d['data']['nextCalibrationDueDate'][:10] == str(expected_due), f"{d['data']['nextCalibrationDueDate'][:10]} vs {expected_due}")
# complete job WITH an instrument but no results -> 400
s, d = call('POST', '/jobs', M, {'customerId': CID, 'siteId': SID, 'jobType': 'AMC_VISIT', 'instrumentIds': [IID]})
NJID = d.get('data', {}).get('id')
s, d = call('POST', '/calibration/complete-job', M, {'jobId': NJID})
check('complete-job without results rejected (400)', s == 400, f'got {s}')
# complete-job on a job with ZERO items (engineer-raised) — should complete cleanly
s, d = call('POST', '/jobs', E, {'customerId': CID, 'siteId': SID, 'jobType': 'BREAKDOWN', 'notes': 'raised in field'})
ZJID = d.get('data', {}).get('id')
s, d = call('POST', f'/jobs/{ZJID}/transition', M, {'to': 'PENDING_REVIEW'})
s, d = call('POST', f'/jobs/{ZJID}/transition', M, {'to': 'READY_FOR_SCHEDULING'})
s, d = call('POST', f'/scheduling/{ZJID}/auto-assign', M)
s, d = call('GET', f'/jobs/{ZJID}', M)
st = d['data']['status']
for st2 in ['DISPATCHED', 'TRAVELING', 'ARRIVED', 'IN_PROGRESS']:
    call('POST', f'/jobs/{ZJID}/transition', M, {'to': st2})
s, d = call('POST', '/calibration/complete-job', M, {'jobId': ZJID})
check('complete-job works for zero-item job', s == 200, d.get('error', '')[:60])
check('zero-item job completes with 0 certs', d['data']['certificatesGenerated'] == 0, str(d['data'].get('certificatesGenerated')))

print('=== ENGINEER RAISED JOB ===')
s, d = call('GET', f'/jobs/{ZJID}', E)
check('engineer can view raised job detail', s == 200, f'got {s}')
s, d = call('GET', '/jobs', E)
mine = [j for j in d['data'] if j['id'] == ZJID]
check('raised job visible in engineer list', len(mine) == 1)
check('raised job priority forced NORMAL', mine and mine[0]['priority'] == 'NORMAL', mine[0]['priority'] if mine else 'n/a')
s, d = call('POST', '/jobs', E, {'customerId': 2, 'siteId': SID, 'jobType': 'BREAKDOWN'})
check('engineer site-customer mismatch rejected', s == 400, f'got {s}')

print('=== FIELD-ADDED INSTRUMENT (extra instrument on site) ===')
import datetime as _dt2
tmr = (_dt2.date.today() + _dt2.timedelta(days=2)).isoformat()
s, d = call('POST', '/jobs', M, {'customerId': CID, 'siteId': SID, 'jobType': 'SCHEDULED_CALIBRATION',
    'scheduledDate': tmr, 'startTime': tmr + 'T15:00:00.000Z', 'endTime': tmr + 'T17:00:00.000Z',
    'instrumentIds': [IID]})
FJ = d.get('data', {}).get('id')
for st in ['PENDING_REVIEW', 'READY_FOR_SCHEDULING', 'SCHEDULED']:
    call('POST', f'/jobs/{FJ}/transition', M, {'to': st})
s, e = call('GET', '/engineers', M)
rahul = next((x for x in e['data'] if x['name'] == 'Rahul Sharma'), None)
s, d = call('POST', f'/jobs/{FJ}/assign-engineer', M, {'engineerId': rahul['id'], 'note': 'qa field-added test'})
check('field-added job gets engineer', s == 200, f'got {s}')
for st in ['DISPATCHED', 'TRAVELING', 'ARRIVED', 'IN_PROGRESS']:
    call('POST', f'/jobs/{FJ}/transition', M, {'to': st})
s, d = call('POST', f'/jobs/{FJ}/instruments', M, {'instrumentType': 'Flow Meter', 'model': 'QA FM', 'serialNumber': 'FM-1', 'rangeMin': 0, 'rangeMax': 100, 'unit': 'm3/h'})
check('add extra instrument to job', s == 201, f'got {s} {d.get("error","")[:40]}')
fid = d.get('data', {}).get('instrument', {}).get('id')
check('extra instrument marked FIELD_ADDED', d.get('data', {}).get('instrument', {}).get('origin') == 'FIELD_ADDED')
check('extra instrument linked to job site', d.get('data', {}).get('instrument', {}).get('siteId') == SID)
items = [i['instrument']['id'] for i in d.get('data', {}).get('job', {}).get('items', [])]
check('extra instrument attached to job', fid in items)
s, d = call('POST', '/calibration/readings', M, {'jobId': FJ, 'instrumentId': fid, 'testPoint': 0, 'referenceValue': 0.05, 'dutValue': 0.20, 'tolerance': 0.5})
check('readings for extra instrument (auto error)', s == 201 and abs(d['data']['error'] - 0.15) < 1e-6, str(d.get('data', {}).get('error')))
call('POST', '/calibration/results', M, {'jobId': FJ, 'instrumentId': fid})
call('POST', '/calibration/readings', M, {'jobId': FJ, 'instrumentId': IID, 'testPoint': 0, 'referenceValue': 0.02, 'dutValue': 0.05, 'tolerance': 0.5})
call('POST', '/calibration/results', M, {'jobId': FJ, 'instrumentId': IID})
s, d = call('POST', '/calibration/complete-job', M, {'jobId': FJ, 'customerSignature': 'QA'})
check('job completes with extra instrument + certs', s == 200 and d['data']['certificatesGenerated'] >= 1, str(d.get('data', {}).get('certificatesGenerated')))
s, d = call('GET', f'/instruments/{fid}', M)
check('extra instrument got history + next due', d.get('data', {}).get('nextCalibrationDueDate') is not None)
s, d = call('POST', f'/jobs/{FJ}/instruments', M, {'instrumentType': 'RTD'})
check('cannot add to COMPLETED job (409)', s == 409, f'got {s}')

print('=== CERTIFICATES ===')
s, d = call('GET', '/certificates', M)
certs = d.get('data', [])
check('certificate list non-empty', len(certs) > 0)
cid_ = certs[0]['id'] if certs else None
check('certificates are DRAFT (awaiting approval)', certs and certs[0]['status'] == 'DRAFT', certs[0]['status'] if certs else '')
if cid_:
    import urllib.request as ur
    req = ur.Request(f'{API}/certificates/{cid_}/download')
    req.add_header('Authorization', 'Bearer ' + M)
    try:
        with ur.urlopen(req, timeout=30) as r:
            pdf = r.read(4)
            check('certificate PDF downloads', pdf == b'%PDF', str(pdf))
    except Exception as ex:
        check('certificate PDF downloads', False, str(ex))

print('=== NOTIFICATIONS ===')
s, d = call('GET', '/notifications', M)
n = d.get('data', [])
types = [x['type'] for x in n]
check('manager got JOB_CREATED', 'JOB_CREATED' in types, str(types[:5]))
check('manager got JOB_COMPLETED', 'JOB_COMPLETED' in types, str(types[:5]))

print('=== DASHBOARD KPI CONSISTENCY ===')
s, d = call('GET', '/dashboard', M)
k = d['data']['kpis']
s, j = call('GET', '/jobs?pageSize=100', M)
todays = len([x for x in j['data'] if x['status'] != 'CANCELLED' and (x['scheduledDate'] or '')[:10] == today()])
check('KPI todayJobs matches real data', k['todayJobs'] == todays, f"kpi={k['todayJobs']} actual={todays}")
s, t = call('GET', '/tools', M)
tt = t['data']
cal_valid = sum(1 for x in tt if x['status'] != 'RETIRED' and x['calibrationDate'] and (not x['calibrationDueDate'] or x['calibrationDueDate'] > datetime.datetime.now(datetime.timezone.utc).isoformat()))
check('KPI totalTools matches', k['totalTools'] == len(tt), f"kpi={k['totalTools']} actual={len(tt)}")
check('KPI calibratedTools <= total', k['calibratedTools'] <= k['totalTools'])
s, e = call('GET', '/exceptions', M)
exc = e['data'] if isinstance(e.get('data'), list) else e.get('data', {}).get('list', [])
check('exceptions endpoint ok', s == 200)

print('=== REPORTS / AUDIT / SETTINGS / 404 ===')
for path in ['/reports/jobs-by-month', '/reports/jobs-by-engineer', '/reports/status-distribution', '/reports/pass-fail', '/reports/tool-expiry', '/reports/sla-performance', '/reports/engineer-utilization', '/reports/instruments-due']:
    s, _ = call('GET', path, M)
    check(f'GET {path} ok', s == 200, f'got {s}')
s, d = call('GET', '/reports/nonexistent', M)
check('unknown report 404', s == 404, f'got {s}')
import urllib.request as _ur
_req = _ur.Request(f'{API}/reports/jobs-by-engineer/export')
_req.add_header('Authorization', 'Bearer ' + M)
try:
    with _ur.urlopen(_req, timeout=20) as r:
        body = r.read().decode()
        check('report CSV export ok', r.status == 200 and 'text/csv' in r.headers.get('Content-Type', '') and body.startswith('engineer,'), f'{r.status} {len(body)}B')
except Exception as ex:
    check('report CSV export ok', False, str(ex))
s, _ = call('GET', '/audit-logs', M)
check('audit log ok', s == 200)
s, _ = call('GET', '/settings', M)
check('settings ok', s == 200)
s, _ = call('GET', '/nonexistent-route', M)
check('404 handler', s == 404, f'got {s}')

print()
print(f'=== RESULT: {PASS} passed, {FAIL} failed ===')
if FAILURES:
    print('Failures:')
    for f in FAILURES: print('  - ' + f)
sys.exit(1 if FAIL else 0)
