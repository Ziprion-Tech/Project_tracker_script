# Database ER Diagram

Relational design (normalized). In dev the provider is `sqlite`; production
swaps to `postgresql` by changing one line in `schema.prisma`.

## Entities & Relationships

```
┌────────────┐ 1      N ┌────────────┐ 1     N ┌───────────────┐
│  Customer  ├──────────┤    Site    ├─────────┤  Instrument   │
└─────┬──────┘          └─────┬──────┘         └───────┬───────┘
      │ 1                     │ 1                     │ 1
      │ N                     │ N                     │ N
┌─────▼─────────┐     ┌───────▼────────┐      ┌───────▼───────────┐
│CustomerContact│     │  SiteContact   │      │CalibrationHistory │
└───────────────┘     └────────────────┘      └───────────────────┘
                                                       │ 1
                                                       │ N
┌──────────────┐ 1   N ┌────────────┐ N      1 ┌───────▼────┐
│  Engineer    ├───────┤ ServiceJob ├──────────┤ Instrument │
└──────┬───────┘       └─────┬──────┘          └────────────┘
       │ N                   │ N
┌──────▼─────────┐    ┌──────▼────────────────┐
│EngineerSkill   │    │JobStatusHistory       │
│EngineerCert    │    │JobItem (instruments)  │
│EngineerAvail   │    └──────┬───────────────┘
└────────────────┘           │ N
                   ┌─────────▼──────────────────────────┐
                   │ToolAssignment  N────1  Tool        │
                   │CalibrationReading                   │
                   │CalibrationResult                    │
                   │Certificate   ────────────► PDF file │
                   └─────────────────────────────────────┘

┌──────────┐ 1   N ┌──────────┐       ┌──────────┐ 1   N ┌────────────┐
│   User   ├───────┤  Audit   │       │  Tool    ├───────┤ToolCalHist │
└──────────┘       │   Log    │       └──────────┘       │ToolMaint   │
                   └──────────┘                          └────────────┘

Instrument ──► CalibrationReading ──► CalibrationResult ──► Certificate
  1                        N                   1                  1
```

## Core Tables

| Table | Key fields | Purpose |
|---|---|---|
| `User` | id, name, email, passwordHash, role | Auth + RBAC (ADMIN / SERVICE_MANAGER / SERVICE_ENGINEER / CUSTOMER) |
| `Customer` | id, customerId (CUST-0001), companyName, industry, gstNumber, status | Customer master |
| `CustomerContact` | customerId, name, phone, email, isPrimary | Customer contacts |
| `Site` | id, siteId, customerId, name, address, lat, lng, workingHours, accessRequirements, safetyRequirements, priority | Customer sites |
| `Instrument` | id, instrumentId (TEMP-001), siteId, type, manufacturer, model, serial, rangeMin/Max, unit, intervalMonths, lastCalDate, nextDueDate, status | Instruments + due tracking |
| `InstrumentCalibrationHistory` | instrumentId, jobId, calibratedAt, nextDueDate, result, certificateId | Immutable calibration history |
| `ServiceJob` | id, jobNumber (JOB-2026-0001), customerId, siteId, jobType, priority, slaHours, requestedDate, scheduledDate, startTime, endTime, status, engineerId | Calibration visits |
| `JobItem` | jobId, instrumentId, procedure | Instruments per job |
| `JobStatusHistory` | jobId, from, to, changedBy, note | State machine audit |
| `Engineer` | id, employeeId, name, phone, email, branch, status, lat, lng | Engineers |
| `SkillCategory` / `Skill` | name, category | Configurable skill matrix (Temperature→RTD…) |
| `EngineerSkill` | engineerId, skillId, level (EXPERT/INTERMEDIATE/BEGINNER), expiry | Engineer capability |
| `EngineerAvailability` | engineerId, date, from, to, status | Availability slots |
| `Tool` | id, toolId, assetNumber, type, model, serial, rangeMin/Max, accuracy, status, calDate, calDueDate | Reference standards |
| `ToolType` | name | Tool categories |
| `ToolAssignment` | toolId, jobId, assignedAt, returnedAt | Reservations (prevents double-booking) |
| `ToolCalibrationHistory` | toolId, calibratedAt, dueDate, certificate | Tool calibration validity |
| `CalibrationProcedure` | instrumentType, name, testPoints (JSON), tolerance | Procedures for readings |
| `CalibrationReading` | jobId, instrumentId, engineerId, referenceValue, dutValue, error, correction, tolerance, result, unit, ts | Measurement data |
| `CalibrationResult` | jobId, instrumentId, overallResult, uncertainty, notes | Per-instrument verdict |
| `Certificate` | id, certificateNumber (unique), jobId, instrumentId, result, issuedAt, pdfPath, engineerId, reviewerId | Certificates |
| `Notification` | userId, type, title, message, read | Notification inbox |
| `AuditLog` | userId, entity, entityId, action, before, after, ts | Append-only audit trail |
| `Attachment` | entityType, entityId, filename, path | Photos/attachments |

## Key Constraints (mirrored in the app layer)

- Instrument belongs to exactly one Site; Site belongs to one Customer.
- Job belongs to one Customer + one Site; JobItem lists the instruments.
- `ToolAssignment` is unique per (toolId) while open → a tool can't be double-booked.
- Engineer overlap detection lives in the scheduling service (Rule 5).
- Completed readings/results are append-only; status changes always append to `JobStatusHistory` (Rule 10).
- Foreign keys are indexed for the 10k+ instruments / 100k+ history scale targets.
