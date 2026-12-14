CREATE TABLE menu (id INTEGER PRIMARY KEY CHECK(id=1), draft TEXT NOT NULL, live TEXT, rev INTEGER NOT NULL DEFAULT 1);
--> statement-breakpoint
CREATE TABLE hidden (id TEXT PRIMARY KEY, day TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE service (id INTEGER PRIMARY KEY CHECK(id=1), open INTEGER NOT NULL DEFAULT 1, last_kitchen INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE tickets (id INTEGER PRIMARY KEY AUTOINCREMENT, seat INTEGER NOT NULL CHECK(seat BETWEEN 1 AND 10), proof TEXT UNIQUE NOT NULL, stamp TEXT NOT NULL, items TEXT NOT NULL, total REAL NOT NULL, note TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('New','Preparing','Ready','Served','Declined')), placed INTEGER NOT NULL, updated INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX tickets_queue ON tickets(state,placed);
--> statement-breakpoint
CREATE INDEX tickets_recent ON tickets(seat,placed);
--> statement-breakpoint
CREATE INDEX tickets_updated ON tickets(updated);
--> statement-breakpoint
CREATE TABLE sessions (token TEXT PRIMARY KEY, role TEXT NOT NULL CHECK(role IN ('manager','chef')), expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX sessions_expiry ON sessions(expires);
--> statement-breakpoint
CREATE TABLE login_attempts (source TEXT PRIMARY KEY, count INTEGER NOT NULL, started INTEGER NOT NULL);
