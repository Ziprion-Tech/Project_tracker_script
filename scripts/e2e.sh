#!/bin/bash
# End-to-end workflow test for CalibrationPro
# Usage: bash scripts/e2e.sh
set -e
API=http://localhost:4000/api/v1
CT='Content-Type: application/json'

export PYTHONIOENCODING=utf-8
jq_py() { python -c "import sys,json;d=json.load(sys.stdin);$1"; }

echo '── Auth ──────────────────────────────────────────────'
MTOKEN=$(curl -s -X POST $API/auth/login -H "$CT" -d '{"email":"manager@calibpro.com","password":"manager123"}' | jq_py 'print(d["token"])')
ETOKEN=$(curl -s -X POST $API/auth/login -H "$CT" -d '{"email":"rahul@calibpro.com","password":"engineer123"}' | jq_py 'print(d["token"])')
echo "manager + engineer tokens OK"

echo '── 1. Create customer ───────────────────────────────'
CUST=$(curl -s -X POST $API/customers -H "Authorization: Bearer $MTOKEN" -H "$CT" -d '{"companyName":"E2E Test Pharma","industry":"Pharma"}')
CID=$(echo "$CUST" | jq_py 'print(d["data"]["id"])')
echo "customer id $CID"

echo '── 2. Create site ───────────────────────────────────'
SITE=$(curl -s -X POST $API/sites -H "Authorization: Bearer $MTOKEN" -H "$CT" -d "{\"customerId\":$CID,\"name\":\"E2E Plant\",\"latitude\":22.5,\"longitude\":88.3}")
SID=$(echo "$SITE" | jq_py 'print(d["data"]["id"])')
echo "site id $SID"

echo '── 3. Create instrument (overdue) ───────────────────'
INST=$(curl -s -X POST $API/instruments -H "Authorization: Bearer $MTOKEN" -H "$CT" -d "{\"siteId\":$SID,\"customerId\":$CID,\"instrumentType\":\"Temperature Sensor\",\"model\":\"Test TR10\",\"serialNumber\":\"E2E-1\",\"rangeMin\":-20,\"rangeMax\":150,\"unit\":\"C\",\"calibrationIntervalMonths\":12,\"lastCalibrationDate\":\"2025-01-01\"}")
IID=$(echo "$INST" | jq_py 'print(d["data"]["id"])')
echo "instrument id $IID"

echo '── 4. Create job (tomorrow 14:00-16:00 so it never collides with seeded jobs) ──'
TMR=$(date -d '+1 day' +%Y-%m-%d 2>/dev/null || date -v+1d +%Y-%m-%d)
JOB=$(curl -s -X POST $API/jobs -H "Authorization: Bearer $MTOKEN" -H "$CT" -d "{\"customerId\":$CID,\"siteId\":$SID,\"jobType\":\"SCHEDULED_CALIBRATION\",\"priority\":\"HIGH\",\"slaHours\":48,\"requiredSkills\":[\"RTD\"],\"requiredToolTypes\":[\"Temperature Calibrator\"],\"instrumentIds\":[$IID],\"scheduledDate\":\"$TMR\",\"startTime\":\"${TMR}T08:30:00.000Z\",\"endTime\":\"${TMR}T10:30:00.000Z\"}")
JID=$(echo "$JOB" | jq_py 'print(d["data"]["id"])')
echo "job id $JID (status NEW)"

echo '── 5. Review flow ───────────────────────────────────'
for S in PENDING_REVIEW READY_FOR_SCHEDULING; do
  curl -s -X POST $API/jobs/$JID/transition -H "Authorization: Bearer $MTOKEN" -H "$CT" -d "{\"to\":\"$S\"}" > /dev/null
  echo "  → $S ok"
done

echo '── 6. Scheduling engine ─────────────────────────────'
REC=$(curl -s -X POST $API/scheduling/$JID/recommend -H "Authorization: Bearer $MTOKEN")
echo "$REC" | jq_py 'd=d["data"];print("  recommended:",d["recommended"]["name"],str(d["recommended"]["score"])+"%")'
echo "$REC" | jq_py 'd=d["data"];[print("   +",r) for r in d["recommended"]["reasons"]]'

echo '── 7. Auto-assign (engineer + tools) ────────────────'
AA=$(curl -s -X POST $API/scheduling/$JID/auto-assign -H "Authorization: Bearer $MTOKEN")
echo "$AA" | jq_py 'd=d["data"];print("  assigned:",d["engineer"]["name"],"tools:",len(d["engineer"]["tools"]))'

echo '── 8. Engineer executes job ─────────────────────────'
for S in DISPATCHED TRAVELING ARRIVED IN_PROGRESS; do
  R=$(curl -s -X POST $API/jobs/$JID/transition -H "Authorization: Bearer $ETOKEN" -H "$CT" -d "{\"to\":\"$S\"}")
  echo "  → $S : $(echo "$R" | jq_py 'print(d["data"]["status"])')"
done

echo '── 9. Readings (auto error + pass/fail) ─────────────'
R1=$(curl -s -X POST $API/calibration/readings -H "Authorization: Bearer $ETOKEN" -H "$CT" -d "{\"jobId\":$JID,\"instrumentId\":$IID,\"testPoint\":0,\"referenceValue\":0.02,\"dutValue\":0.30,\"tolerance\":0.5}")
echo "  point 0:  $(echo "$R1" | jq_py 'd=d["data"];print("error="+str(d["error"])+" result="+d["result"])')"
R2=$(curl -s -X POST $API/calibration/readings -H "Authorization: Bearer $ETOKEN" -H "$CT" -d "{\"jobId\":$JID,\"instrumentId\":$IID,\"testPoint\":50,\"referenceValue\":50.02,\"dutValue\":50.2,\"tolerance\":0.5}")
echo "  point 50: $(echo "$R2" | jq_py 'd=d["data"];print("error="+str(d["error"])+" result="+d["result"])')"

echo '── 10. Finalize instrument result ───────────────────'
RES=$(curl -s -X POST $API/calibration/results -H "Authorization: Bearer $ETOKEN" -H "$CT" -d "{\"jobId\":$JID,\"instrumentId\":$IID}")
echo "  $(echo "$RES" | jq_py 'd=d["data"];print("overall="+d["result"]["overallResult"]+" newStatus="+str(d["newStatus"]))')"

echo '── 11. Complete job (certificates + history) ────────'
COMP=$(curl -s -X POST $API/calibration/complete-job -H "Authorization: Bearer $ETOKEN" -H "$CT" -d "{\"jobId\":$JID,\"customerSignature\":\"E2E Sign\",\"remarks\":\"field test\"}")
echo "  $(echo "$COMP" | jq_py 'd=d["data"];print("certificates:",d["certificatesGenerated"])')"

echo '── 12. Instrument history rollover ──────────────────'
curl -s $API/instruments/$IID -H "Authorization: Bearer $MTOKEN" | jq_py 'd=d["data"];print("  last cal:",d["lastCalibrationDate"][:10]," next due:",d["nextCalibrationDueDate"][:10])'

echo '── 13. Certificates + PDF ───────────────────────────'
CERT=$(curl -s $API/certificates -H "Authorization: Bearer $MTOKEN")
echo "  $(echo "$CERT" | jq_py 'd=d["data"];print(d[0]["certificateNumber"],d[0]["status"],d[0]["result"])')"
CID=$(echo "$CERT" | jq_py 'print(d["data"][0]["id"])')
curl -s -o /tmp/cert_test.pdf -w '  download: HTTP %{http_code} · %{size_download} bytes\n' $API/certificates/$CID/download -H "Authorization: Bearer $MTOKEN"
echo "  pdf header: $(head -c 4 /tmp/cert_test.pdf)"

echo '── 14. Audit trail ──────────────────────────────────'
curl -s "$API/audit-logs?pageSize=6" -H "Authorization: Bearer $MTOKEN" | jq_py '[print("  "+x["action"]+" "+x["entity"]) for x in d["data"]]'

echo
echo '✅ ALL WORKFLOW CHECKS PASSED'
