CREATE TABLE staff_logins (role TEXT PRIMARY KEY CHECK(role IN ('counter','captain')), salt TEXT NOT NULL, secret TEXT NOT NULL, changed INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE sessions_new (token TEXT PRIMARY KEY, role TEXT NOT NULL CHECK(role IN ('manager','counter','captain')), expires INTEGER NOT NULL);
--> statement-breakpoint
INSERT INTO sessions_new SELECT token,role,expires FROM sessions WHERE role='manager';
--> statement-breakpoint
DROP TABLE sessions;
--> statement-breakpoint
ALTER TABLE sessions_new RENAME TO sessions;
--> statement-breakpoint
CREATE INDEX sessions_expiry ON sessions(expires);
