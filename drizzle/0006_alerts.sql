ALTER TABLE service ADD COLUMN last_staff INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE alerts (endpoint TEXT PRIMARY KEY, token TEXT NOT NULL, added INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX tickets_placed ON tickets(placed);
