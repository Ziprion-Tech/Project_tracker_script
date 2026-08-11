# User Roles, Workflows & Scheduling Algorithm

## 1. Role Matrix

| Capability | Admin | Service Manager | Service Engineer | Customer |
|---|---|---|---|---|
| Users, roles, settings | ✅ | ❌ | ❌ | ❌ |
| Customers / Sites / Instruments | ✅ | ✅ view+edit | view (assigned job only) | view own |
| Engineers / Skills / Availability | ✅ | ✅ | view own | ❌ |
| Tools / Calibration / Maintenance | ✅ | ✅ | view assigned | ❌ |
| Create jobs | ✅ | ✅ | ❌ | request |
| Schedule / assign / override | ✅ | ✅ | ❌ | ❌ |
| View all jobs | ✅ | ✅ | own jobs only | own jobs |
| Execute job (check-in, readings, complete) | ❌ | ❌ | ✅ | ❌ |
| Certificates | ✅ | ✅ review | submit data | download own |
| Reports / Exceptions | ✅ | ✅ | ❌ | ❌ |
| Audit log | ✅ | ✅ | ❌ | ❌ |

Backend enforces RBAC via `requireRole(...)` middleware on every route.

## 2. Calibration Due Status Engine

```
status = f(daysUntilNextDue, thresholds)
  90+ days  → UPCOMING
  30–90     → DUE SOON
   7–30     → URGENT
   0–7      → CRITICAL
  past due  → OVERDUE
```

Thresholds are configurable. Instruments whose due date passes while a job is
open generate "overdue calibration" exceptions for managers.

## 3. Job State Machine

```
NEW ─→ PENDING REVIEW ─→ READY FOR SCHEDULING ─→ SCHEDULED ─→ ENGINEER ASSIGNED
                                                            ─→ TOOLS ASSIGNED ─→ DISPATCHED
DISPATCHED ─→ TRAVELING ─→ ARRIVED ─→ IN PROGRESS ─→ CALIBRATION COMPLETED
   ─→ REPORT GENERATION ─→ CUSTOMER APPROVAL ─→ COMPLETED ─→ INVOICED
Exceptions: CANCELLED · RESCHEDULED · ON HOLD · FAILED · PARTIALLY COMPLETED
```

Every transition appends to `JobStatusHistory` (who, from, to, when, note).
Transitions are validated against an allowed-transitions map — invalid moves are rejected.

## 4. Automatic Scheduling Engine (deterministic, explainable)

### Candidate filtering (hard rules)
1. Engineer has every required skill at ≥ required level (Rule 2)
2. Engineer available in the job window (availability slots, no leave) (Rule 1)
3. No overlapping existing jobs (Rule 5)
4. All required tools available, not reserved, calibration valid (Rules 3, 4)
5. Job fits engineer working hours (8:00–20:00 default)
6. Travel time between previous job / home base and site is feasible (Rule 6)

### Match scoring (weighted, configurable)
```
Skill match       30%
Tool availability 20%
Distance          20%
Availability      15%
Workload          10%
Customer preference 5%
```

Result: ranked candidate list with per-candidate reason bullets
(e.g. `✓ Required skill · ✓ Available · ✓ All tools valid · ✓ 8.2 km from site`).

### Failure explanations (never a bare "scheduling failed")
Return structured reasons:
- `❌ No qualified engineer available`
- `❌ Required pressure reference unavailable`
- `⚠ Nearest qualified engineer: Amit, 280 km away`
- Suggested options: reschedule / transfer tool / manual assign

### Conflict detection
- Double-booked engineer (overlapping windows)
- Double-booked tool (open `ToolAssignment` exists)
- Expired tool (`tool.calibrationDueDate < now`)
- Unqualified engineer (missing skill level)
- Impossible travel times (travel time > gap between jobs)
- Outside working hours

### Overrides (Rule 8 + Rule 9)
Managers may assign any engineer/tool; every override is recorded in the audit log.

## 5. Automation Rules (implemented)

| # | Rule | Enforcement point |
|---|---|---|
| 1 | Job can't go to unavailable engineer | scheduling filter + assign endpoint |
| 2 | Job can't go to engineer without skills | skill filter |
| 3 | Expired tool can't be used | tool availability check |
| 4 | Tool can't be in two overlapping jobs | open-assignment uniqueness |
| 5 | Engineer can't have overlapping jobs | overlap check |
| 6 | Warn on impossible travel times | conflict detector |
| 7 | Critical/overdue jobs get priority | scheduling priority boost |
| 8 | Managers can override | `assign-engineer` manual mode |
| 9 | Overrides logged | audit log |
| 10 | Completed records immutable | append-only history + version notes |
