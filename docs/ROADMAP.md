# MVP Scope & Roadmap

## MVP (implemented in this build)

- Auth + RBAC (Admin / Service Manager / Service Engineer)
- Customer → Site → Instrument management
- Calibration due status engine + auto next-due rollover
- Service jobs with full state machine + audit history
- Engineer skill matrix, availability, workload
- Tool tracking with calibration validity + maintenance
- Automatic scheduling engine (rule-based scoring + conflict detection + explainable results)
- Engineer mobile-first execution flow (check-in, readings, pass/fail, complete)
- Certificate generation (unique numbers, PDF download)
- Manager dashboard with DB-derived KPIs
- Exceptions center
- Reports with CSV export
- Notifications + audit log
- Realistic demo data

## Phase 2 (architecture-ready)

- Customer portal (view instruments, download certificates, raise requests)
- Email/SMS/WhatsApp notification channels
- Map view (sites, engineers, today's jobs) — GPS + route optimization extension points
- Billing / invoice integration
- PDF certificate templates per company brand
- PostgreSQL migration (`prisma generate` + one provider line)

## Phase 3

- AI-assisted scheduling recommendations (ranked alternatives, predictive workload)
- Predictive calibration demand
- Multi-branch operations
- Offline-first engineer app (local storage, sync queue, conflict handling)
- Native mobile application

## Scalability strategy

- Indexed FKs + pagination everywhere (10k+ instruments, 100k+ records)
- Server-side filtering; no full-dataset loads in the browser
- Background jobs for certificate generation and due-date scanning (seam exists)
- Cache-friendly query design; add Redis at the API layer when needed
