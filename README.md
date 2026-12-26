# TTS — Trainee Tracking System (Bed Check)

A biometric bed check and attendance management system for a military
training camp, built per the accompanying Software Engineering Report and
Project Proposal. Two main actors: **Duty Officer** (admin console) and
**Trainee** (kiosk scan window).

This project is split into two services, with the fingerprint bridge inside the backend:

```
tts-project/
  frontend/            Next.js app — Duty Officer Console + Trainee Kiosk (UI only)
  backend/              Express + TypeScript API — all business logic and the database
    fingerprint-bridge/ Python/FastAPI service for the USB reader, started by the backend
```

The frontend talks to the backend entirely over HTTP (`fetch`, with
`credentials: 'include'` so the Duty Officer's session cookie travels
cross-origin). Nothing in the frontend touches the database directly.

## What's implemented

- **Duty Officer Console** (`frontend`, `/highmoraleHQ`, `/admin/*`) — trainee
  registration with Rank/Room dropdowns, biometric enrollment (both
  options below), status flags (Guard/Pass/Sick/On Mission/On Recess), bed
  check schedule override, SITREP report generation.
- **Trainee Kiosk window** (`frontend`, `/`) — the scan-in screen,
  offering **two fingerprint options**:
  1. **This device's own sensor** — via WebAuthn (Windows Hello, Touch ID,
     Android fingerprint, or any platform authenticator already built into
     the kiosk PC/phone). No extra hardware required.
  2. **External USB scanner** — via the local Python bridge
     (`backend/fingerprint-bridge/`), for a ZK4500-class USB fingerprint reader.
- **Business logic** (`backend`), matching the design's patterns exactly:
  - `SessionScheduler` — default weekday (22:30–23:00) / weekend
    (23:00–23:30) schedule with a 30-minute late window, plus Duty Officer
    overrides (`backend/src/lib/services/sessionScheduler.ts`).
  - `WindowedTimingStrategy` / `AwolEvaluationStrategy` — Strategy
    pattern for Present/Late/Guard/Pass/Sick/Mission/Recess/Absent/AWOL (3 days absent in a row)/Deserter (21 days)
    (`backend/src/lib/strategies/`).
  - `AttendanceNotifier` — Observer pattern for AWOL (3 days) and Deserter (21 days) escalation
    (`backend/src/lib/services/attendanceNotifier.ts`).
  - `ReportFactory` — Factory pattern generating the exact SITREP text
    format (`backend/src/lib/services/reportFactory.ts`).
  - `DatabaseConnection` — Singleton Postgres pool
    (`backend/src/lib/db/connection.ts`).
  - `TraineeRepository`, `SessionRepository`, `AttendanceRepository`,
    `StatusFlagRepository`, `WebAuthnCredentialRepository`,
    `ExternalFingerprintRepository` — Repository pattern
    (`backend/src/lib/repositories/`).

## Stack

| Service | Tech |
|---|---|
| `frontend` | Next.js 14 (App Router, TypeScript, Tailwind v3) — UI only |
| `backend` | Express + TypeScript, `pg` (node-postgres) direct to Supabase, no ORM |
| `backend/fingerprint-bridge` | Python + FastAPI + `pyzkfp`, external USB scanner only |

Biometric enrollment/scan-in for the **built-in device sensor** uses
`@simplewebauthn/server` (backend) + `@simplewebauthn/browser` (frontend) —
this needs no Python bridge at all.

**Why these specific versions**: this project deliberately runs on
well-established, broadly-compatible releases rather than bleeding-edge
ones — Next.js 14 (stable webpack bundler, not the newer Turbopack, which
can be picky about CPU features on older hardware) with React 18,
Tailwind v3, and Express 4 on plain Node.js. All of this is intended to
install and run without issues on a normal Windows PC with modest specs
and a standard Node LTS install — no exotic toolchains, no exotic native
compilation. `npm audit` is clean on the backend; the frontend has a
handful of residual advisories tied to Next.js features this app doesn't
use at all (Server Actions, Middleware, Image Optimization — this app is
pure client-rendered pages calling the Express API), left as-is rather
than chasing the newest major version and reintroducing the
compatibility trade-offs above.

## Setup

### 1. Database (Supabase)

Create a free Supabase project, then in `backend/`:

```bash
cd backend
cp .env.example .env
# fill in DATABASE_URL (Project Settings → Database → Connection string,
# use the "Transaction" pooler string), AUTH_SECRET (openssl rand -base64 32),
# and leave FRONTEND_ORIGIN / WEBAUTHN_* as their local-dev defaults.
npm install
npm run db:migrate   # creates all tables
npm run db:seed      # seeds ranks, rooms, and the first administrator login
```

The seed script prints the administrator username/password it created —
**change this password after first login** under *My account* (or set
`SEED_DUTY_OFFICER_PASSWORD` before seeding). Administrators add further
accounts, administrators or duty officers, on the console's *Users* page.
If no administrator exists, the oldest active account becomes one when the
backend starts.

### 2. Backend

```bash
cd backend
npm run dev
# → http://localhost:4000  (health check: GET /health)
```

### 3. Frontend

```bash
cd frontend
cp .env.example .env.local   # defaults already point at localhost:4000
npm install
npm run dev
# → http://localhost:3000
```

- Duty Officer Console: http://localhost:3000/highmoraleHQ (not linked anywhere in the app)
- Trainee Kiosk: http://localhost:3000

### 4. (Optional) External USB scanner

If you're using a ZK4500-class scanner in addition to built-in device
sensors, see `backend/fingerprint-bridge/README.md` to set that up on the kiosk
PC. Skip this entirely if you're only using device sensors (WebAuthn) —
the kiosk's "This Device" option works with no extra setup.

You'll be running **two processes** during development: the backend
(`:4000`) and the frontend (`:3000`). The backend starts the fingerprint
bridge (`:8001`) itself and stops it when it closes; set
`FINGERPRINT_BRIDGE_AUTOSTART=false` in `backend/.env` to turn that off.

## Notes on WebAuthn (built-in device fingerprint)

- Requires HTTPS in production (localhost is exempt, for development).
- `WEBAUTHN_RP_ID` (backend) must exactly match the domain the **frontend**
  is served from, and `WEBAUTHN_ORIGIN` must match the full origin the
  browser reports — update both when you deploy somewhere other than
  localhost.
- Enrollment uses a **resident/discoverable key**, which is what lets the
  kiosk identify *which* trainee scanned without asking for a name first —
  the browser/OS shows a picker of whichever fingerprint credentials are
  registered on that device.

## Notes on the frontend/backend split

- **CORS + cookies**: the backend sets `Access-Control-Allow-Credentials`
  and an explicit `FRONTEND_ORIGIN`, and the frontend's `api()` helper
  (`frontend/src/lib/api.ts`) always sends `credentials: 'include'`. Since
  `localhost:3000` and `localhost:4000` share the same host, the session
  cookie (`SameSite=Lax`) travels correctly between them without needing
  `SameSite=None`. If you deploy frontend and backend to genuinely
  different domains, switch the cookie to `SameSite=None; Secure`.
- **Env vars to keep in sync**: `backend/.env`'s `FRONTEND_ORIGIN` must
  match wherever the frontend is actually served from, and
  `frontend/.env.local`'s `NEXT_PUBLIC_API_URL` must match wherever the
  backend is actually served from.

## Project structure

```
backend/
  src/
    index.ts             Express app entry point
    routes/               One router per resource (auth, trainees, webauthn, ...)
    lib/
      db/                  Singleton connection + schema.sql
      repositories/        Repository pattern classes
      services/            SessionScheduler, BedCheckService, ReportFactory, Notifier
      strategies/           Strategy pattern (status determination)
      auth/                 Session cookies, WebAuthn challenge cookies, guard middleware
  scripts/
    migrate.mjs             One-time schema setup against Supabase
    seed.mjs                 Reference data + the first administrator account

frontend/
  src/
    app/
      admin/                Duty Officer Console pages
      kiosk/                 Trainee scan window
      login/                 Duty Officer login
    lib/api.ts              Thin fetch client for calling the backend

backend/fingerprint-bridge/
  main.py                  FastAPI service for the USB reader (run by the backend)
```

## Relationship to the design documents

This implementation follows the Software Engineering Report and Project
Proposal produced earlier: same two actors, same default/override
schedule rules, same status rules, same SITREP format, and the same five
design patterns (Singleton, Strategy, Observer, Factory Method,
Repository) mapped one-to-one onto the files listed above — now split
across `frontend` and `backend` along the same lines the layered
architecture diagram already drew (Presentation Layer vs. Application/
Business Logic + Data Access Layer).
