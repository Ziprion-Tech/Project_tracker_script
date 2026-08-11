# System & Module Architecture

## 1. High-Level Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        FRONTEND (React SPA)                  │
│  Manager UI (desktop-optimized)  │  Engineer UI (mobile-first)│
│  React Router · Tailwind · Recharts · Vite                   │
└──────────────────────────┬──────────────────────────────────┘
                           │  REST / JSON  (JWT Bearer)
┌──────────────────────────▼──────────────────────────────────┐
│                      BACKEND (Node + Express + TS)           │
│  ├── Auth & RBAC middleware          ├── Validation (zod)    │
│  ├── Route modules (customers, sites, instruments, jobs,     │
│  │     engineers, tools, calibration, certificates, reports, │
│  │     exceptions, notifications, audit)                     │
│  ├── Service layer (business rules)                          │
│  │     ├── CalibrationDueEngine                              │
│  │     ├── SchedulingEngine (rule-based scoring)             │
│  │     ├── ToolAllocator                                     │
│  │     ├── ConflictDetector                                  │
│  │     ├── CertificateService (PDF via pdfkit)               │
│  │     └── NotificationService                               │
│  └── Repository layer (Prisma Client)                        │
└──────────────────────────┬──────────────────────────────────┘
                           │  Prisma ORM
                 ┌─────────▼──────────┐
                 │   SQLite (dev)     │   → swap provider to  │
                 │   PostgreSQL (prod)│     postgresql in one │
                 └────────────────────┘     schema.prisma line│
```

## 2. Design Principles

- **Workflow-first, not dashboard-first** — every module hangs off the core pipeline
  `Customer → Site → Instrument → Due → Job → Schedule → Allocate → Dispatch → Execute → Measure → Certify → Invoice → Next Due`
- **Layered architecture** — routes (HTTP) → services (business rules) → repository (Prisma)
- **Configurable rules, not hard-coded** — calibration due thresholds, skill weightings, and match-score weights live in a settings/config module
- **Deterministic & explainable scheduling** — the engine explains *why* an engineer/tool was chosen, or exactly why assignment failed
- **Immutability** — completed calibration records and status changes are append-only (history tables); completed readings are never silently overwritten
- **Simple → reliable → explainable → scalable** (AI is an extension point, never a dependency)

## 3. Module Map

| Module | Responsibility |
|---|---|
| **auth** | Login, JWT issue/verify, password hashing, RBAC guard |
| **customers** | Customer + contacts CRUD |
| **sites** | Site + contacts CRUD, GPS, access/safety requirements |
| **instruments** | Instrument CRUD, calibration interval, due-status engine, history |
| **jobs** | Service job CRUD, state machine, job items, status history |
| **engineers** | Engineer CRUD, skill matrix, availability, workload |
| **tools** | Tool CRUD, calibration validity, maintenance, compatibility check |
| **scheduling** | Engineer matching + scoring, tool allocation, conflict detection, explainable results |
| **calibration** | Readings entry, error/pass-fail computation, results |
| **certificates** | Unique numbering, PDF generation, history rollover |
| **exceptions** | Computed operational exceptions with severity + suggested actions |
| **reports** | Aggregations (jobs, engineers, customers, pass/fail, SLA, tool expiry), CSV export |
| **notifications** | In-app notifications, templates for future email/SMS/WhatsApp |
| **audit** | Append-only audit log for status changes, overrides, approvals |

## 4. API Design

REST under `/api/v1`:

```
POST   /auth/login
GET    /dashboard                     # manager KPIs (all derived from DB)
GET    /customers | POST /customers
GET    /sites | POST /sites
GET    /instruments | POST /instruments
GET    /instruments/due-status        # calibration due engine output
GET    /jobs | POST /jobs
POST   /jobs/:id/schedule             # run scheduling engine → recommendations
POST   /jobs/:id/assign-engineer      # (auto-accept or manual override, logged)
POST   /jobs/:id/assign-tools
POST   /jobs/:id/transition           # state machine transition
POST   /jobs/:id/check-in | /start | /pause | /complete
POST   /jobs/:id/readings             # measurement data
GET    /engineers | GET /engineers/availability | GET /engineers/workload
GET    /tools | GET /tools/availability | GET /tools/calibration-due
GET    /calibration/results
GET    /certificates | GET /certificates/:id/download
GET    /exceptions
GET    /reports/...
GET    /notifications | POST /notifications/:id/read
GET    /audit-logs
```

All endpoints validate input (zod), authorize by role, and return consistent
`{ data }` / `{ error }` envelopes.

## 5. Error Handling

- Errors carry **actionable messages**, never "Something went wrong."
- Examples: `"Unable to assign Fluke 729 because its calibration certificate expired on 05-Aug-2026."`
- A centralized error middleware maps thrown domain errors → proper HTTP status + structured JSON.

## 6. Performance & Scale Targets

| Metric | Target |
|---|---|
| Engineers | 100+ |
| Instruments | 10,000+ |
| Historical calibrations | 100,000+ |
| Audit records | millions |

Measures: indexed FK columns, pagination on all list endpoints, server-side
filtering (never load full datasets into the browser), lazy route splitting in
the frontend, and a clean seam to add caching + background jobs later.
