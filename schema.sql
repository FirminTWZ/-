PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS departments (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, short TEXT NOT NULL UNIQUE, group_name TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, department_id INTEGER NOT NULL REFERENCES departments,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE, display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)),
  must_change INTEGER NOT NULL DEFAULT 1 CHECK(must_change IN(0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS users_department_account ON users(department_id) WHERE department_id<>9;
CREATE TABLE IF NOT EXISTS sessions (
  hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
  csrf TEXT NOT NULL, expires INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
CREATE TABLE IF NOT EXISTS config (
  key TEXT PRIMARY KEY, value TEXT NOT NULL CHECK(json_valid(value))
) STRICT;
CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT, department_id INTEGER NOT NULL REFERENCES departments,
  name TEXT NOT NULL COLLATE NOCASE, status TEXT NOT NULL CHECK(status IN
    ('draft','pending','returned','approved','archived')),
  fields TEXT NOT NULL CHECK(json_valid(fields)), service_first TEXT, service_last TEXT,
  created_by INTEGER NOT NULL REFERENCES users, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  submitted_by INTEGER REFERENCES users, submitted_at TEXT, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TEXT, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS projects_name ON projects(department_id,name) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS projects_scope ON projects(department_id,status);
CREATE TABLE IF NOT EXISTS positions (
  project_id INTEGER NOT NULL REFERENCES projects ON DELETE CASCADE, seq INTEGER NOT NULL, name TEXT NOT NULL,
  headcount INTEGER NOT NULL CHECK(headcount>0), description TEXT NOT NULL, age_min INTEGER NOT NULL,
  age_max INTEGER NOT NULL CHECK(age_max>=age_min), PRIMARY KEY(project_id,seq)
) STRICT;
CREATE TABLE IF NOT EXISTS contacts (
  project_id INTEGER PRIMARY KEY REFERENCES projects ON DELETE CASCADE, name TEXT NOT NULL,
  mobile TEXT NOT NULL, phone TEXT NOT NULL, email TEXT NOT NULL,
  mobile_public INTEGER NOT NULL CHECK(mobile_public IN(0,1)), phone_public INTEGER NOT NULL CHECK(phone_public IN(0,1))
) STRICT;
CREATE TABLE IF NOT EXISTS project_reviews (
  id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects ON DELETE CASCADE,
  actor INTEGER NOT NULL REFERENCES users, from_status TEXT, to_status TEXT NOT NULL,
  note TEXT NOT NULL, at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
CREATE TABLE IF NOT EXISTS media (
  id TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users, name TEXT NOT NULL, mime TEXT NOT NULL,
  content BLOB NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
CREATE TABLE IF NOT EXISTS project_media (
  project_id INTEGER NOT NULL REFERENCES projects ON DELETE CASCADE, media_id TEXT NOT NULL REFERENCES media,
  kind TEXT NOT NULL CHECK(kind IN('poster','picture')), ord INTEGER NOT NULL,
  PRIMARY KEY(project_id,media_id), UNIQUE(project_id,kind,ord)
) STRICT;
CREATE TABLE IF NOT EXISTS volunteers (
  number TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
CREATE TABLE IF NOT EXISTS hours (
  id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER NOT NULL REFERENCES projects,
  department_id INTEGER NOT NULL REFERENCES departments, activity_date TEXT NOT NULL,
  volunteer_number TEXT REFERENCES volunteers(number), volunteer_name TEXT NOT NULL,
  centihours INTEGER NOT NULL CHECK(centihours BETWEEN 0 AND 2400),
  status TEXT NOT NULL CHECK(status IN('draft','pending','returned','approved')),
  created_by INTEGER NOT NULL REFERENCES users, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  submitted_by INTEGER REFERENCES users, submitted_at TEXT, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TEXT, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS hours_unique ON hours(project_id,activity_date,volunteer_number) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS hours_unnumbered ON hours(project_id,activity_date,volunteer_name,centihours)
  WHERE deleted_at IS NULL AND volunteer_number IS NULL;
CREATE INDEX IF NOT EXISTS hours_scope ON hours(department_id,status,activity_date);
CREATE INDEX IF NOT EXISTS hours_volunteer ON hours(volunteer_number,activity_date);
CREATE TABLE IF NOT EXISTS hour_reviews (
  id INTEGER PRIMARY KEY, hour_id INTEGER NOT NULL REFERENCES hours,
  actor INTEGER NOT NULL REFERENCES users, from_status TEXT, to_status TEXT NOT NULL,
  note TEXT NOT NULL, at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY, actor INTEGER REFERENCES users, actor_name TEXT NOT NULL, action TEXT NOT NULL,
  entity TEXT NOT NULL, entity_id TEXT NOT NULL, before_json TEXT, after_json TEXT,
  at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
PRAGMA user_version = 3;
