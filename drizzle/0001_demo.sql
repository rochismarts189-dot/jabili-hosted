CREATE TABLE demo_menu (id INTEGER PRIMARY KEY CHECK(id=1), draft TEXT NOT NULL, live TEXT, rev INTEGER NOT NULL DEFAULT 1);
--> statement-breakpoint
CREATE TABLE demo_hidden (id TEXT PRIMARY KEY, day TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE demo_service (id INTEGER PRIMARY KEY CHECK(id=1), open INTEGER NOT NULL DEFAULT 1, last_kitchen INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE demo_tickets (id INTEGER PRIMARY KEY AUTOINCREMENT, seat INTEGER NOT NULL CHECK(seat BETWEEN 1 AND 10), proof TEXT UNIQUE NOT NULL, stamp TEXT NOT NULL, items TEXT NOT NULL, total REAL NOT NULL, note TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('New','Preparing','Ready','Served','Declined')), placed INTEGER NOT NULL, updated INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX demo_tickets_queue ON demo_tickets(state,placed);
--> statement-breakpoint
CREATE INDEX demo_tickets_recent ON demo_tickets(seat,placed);
--> statement-breakpoint
CREATE INDEX demo_tickets_updated ON demo_tickets(updated);
--> statement-breakpoint
CREATE TABLE demo_sessions (token TEXT PRIMARY KEY, role TEXT NOT NULL CHECK(role IN ('manager','chef')), expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX demo_sessions_expiry ON demo_sessions(expires);
--> statement-breakpoint
CREATE TABLE demo_login_attempts (source TEXT PRIMARY KEY, count INTEGER NOT NULL, started INTEGER NOT NULL);

