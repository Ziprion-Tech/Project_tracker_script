# CalibrationPro — Calibration Service Management & Field Operations Platform

A production-quality web application for calibration service companies. Manages the complete lifecycle:

**Customer → Site → Instrument → Calibration Due → Service Job → Scheduling → Engineer + Tool Allocation → Field Visit → Calibration → Measurement Data → Certificate → Job Completion → Billing → Next Calibration Due**

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18 + Vite + Tailwind CSS + Recharts + React Router |
| Backend | Node.js + Express + TypeScript |
| Database | Prisma ORM — SQLite (dev, zero-config) → PostgreSQL (production, swap 1 line) |
| Auth | JWT + bcrypt, role-based access control |
| Certificates | PDF generated server-side (pdfkit) |

## Quick Start

```bash
# 1. Backend
cd backend
npm install
npx prisma db push        # create SQLite database from schema
npm run seed              # load realistic demo data
npm run dev               # API on http://localhost:4000

# 2. Frontend (new terminal)
cd frontend
npm install
npm run dev               # app on http://localhost:5173
```

### Demo accounts (seeded)

| Role | Email | Password |
|---|---|---|
| Admin | admin@calibpro.com | admin123 |
| Service Manager | manager@calibpro.com | manager123 |
| Engineer | rahul@calibpro.com | engineer123 |

## Repo Layout

```
calibration-platform/
├── backend/
│   ├── prisma/schema.prisma    # full relational schema
│   ├── prisma/seed.ts          # realistic demo data
│   └── src/
│       ├── index.ts            # Express app entry
│       ├── routes/             # REST API modules
│       ├── services/           # business logic (scheduling engine, calibration due, certificates)
│       └── middleware/         # auth, RBAC, validation, error handling
├── frontend/
│   └── src/
│       ├── pages/              # manager + engineer views
│       ├── components/         # design system, sidebar, data tables
│       └── lib/                # API client, auth context
└── docs/
    ├── ARCHITECTURE.md         # system + module architecture
    ├── ER_DIAGRAM.md           # database design
    ├── WORKFLOWS.md            # user roles, job state machine, scheduling algorithm
    └── ROADMAP.md              # MVP scope + future roadmap
```

## What's Implemented (MVP)

- **Auth & RBAC** — Admin / Service Manager / Service Engineer roles, JWT sessions
- **Customer → Site → Instrument** hierarchy with calibration due status engine (UPCOMING / DUE SOON / URGENT / CRITICAL / OVERDUE)
- **Service Jobs** — full state machine with audit history (NEW → SCHEDULED → DISPATCHED → IN PROGRESS → COMPLETED → INVOICED)
- **Engineers** — skills matrix (category + level), availability, workload
- **Tools** — calibration validity tracking; expired tools are blocked from assignment (Rule 3)
- **Automatic Scheduling Engine** — deterministic rule-based scoring (skill 30 / tools 20 / distance 20 / availability 15 / workload 10 / preference 5), conflict detection, explainable recommendations and failures
- **Engineer mobile-first workflow** — today's jobs, check-in, readings entry with automatic error/pass-fail calculation, remarks, complete job
- **Calibration readings** — auto error, correction, tolerance, pass/fail per instrument
- **Certificates** — unique numbering, PDF download, calibration history update, next due date rollover
- **Manager Dashboard** — all KPIs derived from real database data
- **Exceptions Center** — unassigned jobs, expired tools, overloaded engineers, SLA risk
- **Reports** — jobs by month/engineer/customer, pass-fail stats, tool expiry, SLA performance, CSV export
- **Audit Log** — every status change and override recorded

See `docs/` for full architecture, ER diagram, and the scheduling algorithm design.

---

## Credits

**Developed by [Ziprion](https://ziprion.com)** — Kolkata, India  
📩 support@ziprion.com · 🌐 [ziprion.com](https://ziprion.com)
