# TTS Backend

Standalone Express + TypeScript API for the Trainee Tracking System. Owns
all business logic and the database connection — the frontend never talks
to Postgres directly, only to this service.

See the top-level `README.md` for full setup instructions. Quick start:

```bash
cp .env.example .env    # fill in DATABASE_URL and AUTH_SECRET at minimum
npm install
npm run db:migrate
npm run db:seed
npm run dev              # http://localhost:4000
```

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start the API with hot reload (`tsx watch`) |
| `npm run build` | Type-check and compile to `dist/` |
| `npm start` | Run the compiled build (`node dist/index.js`) |
| `npm run db:migrate` | Apply `src/lib/db/schema.sql` to your Supabase database |
| `npm run db:seed` | Seed ranks, rooms, and one Duty Officer login |

## API surface

All routes are prefixed `/api`. Routes marked 🔒 require a Duty Officer
session cookie (set by `POST /api/auth/login`); routes marked 🌐 are
intentionally public — they're the ones the Trainee Kiosk itself calls.

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/api/auth/login` | public | Duty Officer sign-in |
| POST | `/api/auth/logout` | public | Clear session |
| GET | `/api/auth/me` | public | Check current session |
| POST | `/api/auth/password` | 🔒 | Change your own password |
| GET | `/api/users` | 🔒 admin | List console accounts |
| POST | `/api/users` | 🔒 admin | Add an account (`admin` or `duty_officer`) |
| PATCH | `/api/users/:id` | 🔒 admin | Change role, name, or deactivate / reactivate |
| POST | `/api/users/:id/password` | 🔒 admin | Reset someone's password |
| GET | `/api/reference` | public | Ranks + rooms for dropdowns |
| GET | `/api/trainees` | 🔒 | List trainees |
| POST | `/api/trainees` | 🔒 | Register a trainee (FR-1) |
| GET | `/api/trainees/:id` | 🔒 | Trainee profile + attendance history |
| POST | `/api/webauthn/register/options` | 🔒 | Start built-in-device enrollment |
| POST | `/api/webauthn/register/verify` | 🔒 | Complete built-in-device enrollment |
| POST | `/api/webauthn/authenticate/options` | 🌐 | Kiosk: start built-in-device scan |
| POST | `/api/webauthn/authenticate/verify` | 🌐 | Kiosk: complete built-in-device scan → logs attendance |
| POST | `/api/external/enroll` | 🔒 | Store the external scanner template (master copy) |
| GET | `/api/external/templates` | bridge secret | Bridge: download all templates for matching |
| POST | `/api/external/challenge` | 🌐 | Kiosk: one-time challenge for the bridge to sign |
| POST | `/api/external/scan` | 🌐 | Kiosk: log attendance from a bridge-signed scan |
| GET | `/api/schedule` | public | Today's (or `?date=`) bed check session |
| POST | `/api/schedule` | 🔒 | Override the schedule for a specific date (FR-3c) |
| GET | `/api/flags` | 🔒 | Flags active today |
| POST | `/api/flags` | 🔒 | Record a Guard/Pass/Sick/Mission/Recess flag |
| GET | `/api/sitrep` | 🔒 | Generate the SITREP report for a date |
| POST | `/api/bedcheck/evaluate-absentees` | 🔒 | Run absentee/AWOL/deserter evaluation for a date |
| GET | `/api/network` | 🔒 | List the camp-WiFi IP/CIDR allowlist |
| POST | `/api/network` | 🔒 | Add a network to the allowlist |
| DELETE | `/api/network/:id` | 🔒 | Remove a network from the allowlist |
| GET | `/api/network/my-ip` | 🔒 | Report the caller's own IP (for populating the allowlist form) |

## Camp WiFi network restriction

Browsers do not expose WiFi SSID/network identity to a web page — there is
no API for "which WiFi network is this device on." The practical
equivalent, and what's actually implemented here, is an **IP/CIDR
allowlist**: `POST /api/webauthn/authenticate/options`, `POST
/api/webauthn/authenticate/verify`, and `POST /api/external/scan` are all
gated by `requireCampNetwork` (`src/lib/auth/networkGuard.ts`), which
checks the request's source IP against the ranges the Duty Officer has
configured under **Network Access** in the console (backed by Postgres's
native `inet`/`cidr` containment operator).

- **Fail-open by design**: if zero networks are configured, the check is
  skipped (with a logged warning) rather than locking every trainee out
  before the feature has been set up. Enforcement activates the moment the
  first network is added.
- **`npm run db:seed`** seeds a `127.0.0.1/32` + `::1/128` "Localhost
  (dev)" entry automatically, so local development isn't broken by this —
  set `SEED_SKIP_LOCALHOST_NETWORK=true` to skip that.
- If you deploy behind a reverse proxy/CDN, `app.set('trust proxy', true)`
  is already set in `index.ts` so `req.ip` reflects the real client IP
  from `X-Forwarded-For` rather than the proxy's own IP — double-check
  this still matches your actual deployment topology.
- Enrollment routes (`register/*`) are **not** gated by this check —
  registration already requires a Duty Officer login and happens at a
  fixed desk, not in the field.

## Environment variables

See `.env.example`. `FRONTEND_ORIGIN` is the one most worth double
checking — it must exactly match the origin the frontend is actually
served from, or CORS will silently block every request from the browser.
