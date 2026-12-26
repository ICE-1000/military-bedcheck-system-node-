-- TTS Bed Check System — Database Schema (PostgreSQL / Supabase)
-- Mirrors the ER Diagram from the Software Engineering Report.
-- Run this once against your Supabase project (SQL Editor, or via
-- `npm run db:migrate`, see scripts/migrate.ts).

CREATE TABLE IF NOT EXISTS rank (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS room (
  id SERIAL PRIMARY KEY,
  room_no TEXT NOT NULL UNIQUE,
  capacity INTEGER NOT NULL DEFAULT 4
);

CREATE TABLE IF NOT EXISTS user_account (
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'duty_officer',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS trainee (
  id SERIAL PRIMARY KEY,
  svc_no TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  rank_id INTEGER NOT NULL REFERENCES rank(id),
  room_id INTEGER NOT NULL REFERENCES room(id),
  gender TEXT NOT NULL CHECK (gender IN ('ZAF','ZWAF')),
  photo_path TEXT,
  current_status TEXT NOT NULL DEFAULT 'UNKNOWN',
  unexplained_miss_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Biometric credential enrolled via the device's OWN built-in fingerprint
-- sensor (Windows Hello / Touch ID / Android fingerprint) using WebAuthn.
-- This is the "whichever device it's on" option.
CREATE TABLE IF NOT EXISTS webauthn_credential (
  id SERIAL PRIMARY KEY,
  trainee_id INTEGER NOT NULL REFERENCES trainee(id) ON DELETE CASCADE,
  credential_id TEXT NOT NULL UNIQUE,
  public_key TEXT NOT NULL,
  counter BIGINT NOT NULL DEFAULT 0,
  device_type TEXT,
  backed_up BOOLEAN NOT NULL DEFAULT FALSE,
  transports TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Biometric template captured via the EXTERNAL USB scanner (e.g. ZK4500),
-- through the local fingerprint bridge service. This is the additional
-- external-device option.
CREATE TABLE IF NOT EXISTS external_fingerprint_template (
  id SERIAL PRIMARY KEY,
  trainee_id INTEGER NOT NULL UNIQUE REFERENCES trainee(id) ON DELETE CASCADE,
  template_data TEXT NOT NULL,
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bedcheck_session (
  id SERIAL PRIMARY KEY,
  session_date DATE NOT NULL UNIQUE,
  day_type TEXT NOT NULL CHECK (day_type IN ('WEEKDAY','WEEKEND')),
  window_start TIMESTAMPTZ NOT NULL,
  window_end TIMESTAMPTZ NOT NULL,
  late_window_end TIMESTAMPTZ NOT NULL,
  is_manual_override BOOLEAN NOT NULL DEFAULT FALSE,
  overridden_by INTEGER REFERENCES user_account(id),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','CLOSED'))
);

CREATE TABLE IF NOT EXISTS attendance_record (
  id SERIAL PRIMARY KEY,
  trainee_id INTEGER NOT NULL REFERENCES trainee(id),
  session_id INTEGER NOT NULL REFERENCES bedcheck_session(id),
  timestamp_scanned TIMESTAMPTZ,
  status TEXT NOT NULL,
  remarks TEXT,
  scan_source TEXT, -- 'DEVICE_BUILTIN' | 'EXTERNAL_SCANNER' | 'SYSTEM'
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(trainee_id, session_id)
);

CREATE TABLE IF NOT EXISTS status_flag (
  id SERIAL PRIMARY KEY,
  trainee_id INTEGER NOT NULL REFERENCES trainee(id),
  flag_type TEXT NOT NULL CHECK (flag_type IN ('GUARD','PASS','SICK','ON_MISSION','ON_RECESS')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  authorized_by INTEGER REFERENCES user_account(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_status_flag_trainee_dates ON status_flag(trainee_id, start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_attendance_session ON attendance_record(session_id);
CREATE INDEX IF NOT EXISTS idx_attendance_trainee ON attendance_record(trainee_id);

-- Camp WiFi network allowlist. A fingerprint scan-in (built-in device or
-- external scanner) is only accepted if the request's source IP falls
-- within one of these ranges — this is how "trainee must be on camp WiFi"
-- is actually enforced, since browsers do not expose WiFi SSID/network
-- identity to a web page. Uses Postgres's native cidr/inet containment
-- operator (<<=) for the match, rather than hand-rolled IP math.
CREATE TABLE IF NOT EXISTS allowed_network (
  id SERIAL PRIMARY KEY,
  cidr CIDR NOT NULL UNIQUE,
  label TEXT NOT NULL,
  added_by INTEGER REFERENCES user_account(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE user_account ADD COLUMN IF NOT EXISTS full_name TEXT;
ALTER TABLE user_account ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE user_account ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
ALTER TABLE user_account ADD COLUMN IF NOT EXISTS created_by INTEGER REFERENCES user_account(id);
CREATE UNIQUE INDEX IF NOT EXISTS user_account_username_ci ON user_account (lower(username));
UPDATE user_account SET role = 'admin'
 WHERE id = (SELECT min(id) FROM user_account WHERE active)
   AND NOT EXISTS (SELECT 1 FROM user_account WHERE role = 'admin' AND active);

ALTER TABLE user_account ADD COLUMN IF NOT EXISTS rank TEXT;

ALTER TABLE rank ADD COLUMN IF NOT EXISTS title TEXT;
ALTER TABLE rank ADD COLUMN IF NOT EXISTS seniority INTEGER;

ALTER TABLE room ADD COLUMN IF NOT EXISTS hostel TEXT;
