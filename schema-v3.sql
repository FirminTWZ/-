-- Department 9 is the volunteer association and may have multiple administrators.
CREATE TABLE users_v3 (
  id INTEGER PRIMARY KEY, department_id INTEGER NOT NULL REFERENCES departments,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE, display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)),
  must_change INTEGER NOT NULL DEFAULT 1 CHECK(must_change IN(0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
INSERT INTO users_v3 (id,department_id,username,display_name,password_hash,active,must_change,created_at)
  SELECT id,department_id,username,display_name,password_hash,active,must_change,created_at FROM users;
DROP TABLE users;
ALTER TABLE users_v3 RENAME TO users;
CREATE UNIQUE INDEX users_department_account ON users(department_id) WHERE department_id<>9;
PRAGMA user_version = 3;
