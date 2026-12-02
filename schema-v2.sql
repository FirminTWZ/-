-- Keep record IDs, the old high-water mark, and all references from hour_reviews.
CREATE TABLE hours_v2 (
  id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER NOT NULL REFERENCES projects,
  department_id INTEGER NOT NULL REFERENCES departments, activity_date TEXT NOT NULL,
  volunteer_number TEXT REFERENCES volunteers(number), volunteer_name TEXT NOT NULL,
  centihours INTEGER NOT NULL CHECK(centihours BETWEEN 0 AND 2400),
  status TEXT NOT NULL CHECK(status IN('draft','pending','returned','approved')),
  created_by INTEGER NOT NULL REFERENCES users, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  submitted_by INTEGER REFERENCES users, submitted_at TEXT, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TEXT, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1
) STRICT;
INSERT INTO hours_v2 SELECT * FROM hours;
UPDATE sqlite_sequence SET seq=max(seq,coalesce((SELECT seq FROM sqlite_sequence WHERE name='hours'),0))
WHERE name='hours_v2';
INSERT INTO sqlite_sequence(name,seq) SELECT 'hours_v2',seq FROM sqlite_sequence
WHERE name='hours' AND NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name='hours_v2');
DROP TABLE hours;
ALTER TABLE hours_v2 RENAME TO hours;
CREATE UNIQUE INDEX hours_unique ON hours(project_id,activity_date,volunteer_number) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX hours_unnumbered ON hours(project_id,activity_date,volunteer_name,centihours)
  WHERE deleted_at IS NULL AND volunteer_number IS NULL;
CREATE INDEX hours_scope ON hours(department_id,status,activity_date);
CREATE INDEX hours_volunteer ON hours(volunteer_number,activity_date);

-- These projects had already passed the internal review. Preserve review history.
UPDATE projects SET status='approved',reviewed_at=coalesce(reviewed_at,updated_at),version=version+1
WHERE status IN ('beijing_pending','beijing_submitted','established','finished');
PRAGMA user_version = 2;
