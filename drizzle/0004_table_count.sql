ALTER TABLE service ADD COLUMN seats INTEGER NOT NULL DEFAULT 10 CHECK(seats BETWEEN 1 AND 100);
--> statement-breakpoint
CREATE TABLE tickets_new (id INTEGER PRIMARY KEY AUTOINCREMENT, seat INTEGER NOT NULL CHECK(seat BETWEEN 1 AND 100), proof TEXT UNIQUE NOT NULL, stamp TEXT NOT NULL, items TEXT NOT NULL, total REAL NOT NULL, note TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('New','Preparing','Ready','Served','Declined')), placed INTEGER NOT NULL, updated INTEGER NOT NULL);
--> statement-breakpoint
INSERT INTO tickets_new SELECT * FROM tickets;
--> statement-breakpoint
DROP TABLE tickets;
--> statement-breakpoint
ALTER TABLE tickets_new RENAME TO tickets;
--> statement-breakpoint
CREATE INDEX tickets_queue ON tickets(state,placed);
--> statement-breakpoint
CREATE INDEX tickets_recent ON tickets(seat,placed);
--> statement-breakpoint
CREATE INDEX tickets_updated ON tickets(updated);
--> statement-breakpoint
CREATE TABLE calls_new (seat INTEGER NOT NULL CHECK(seat BETWEEN 1 AND 100), kind TEXT NOT NULL CHECK(kind IN ('Waiter','Bill')), placed INTEGER NOT NULL, done INTEGER, PRIMARY KEY(seat,kind));
--> statement-breakpoint
INSERT INTO calls_new SELECT * FROM calls;
--> statement-breakpoint
DROP TABLE calls;
--> statement-breakpoint
ALTER TABLE calls_new RENAME TO calls;
