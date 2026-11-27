CREATE TABLE enrolment_reviewers (email text PRIMARY KEY NOT NULL, centre text NOT NULL);
--> statement-breakpoint
CREATE INDEX enrolment_reviewers_centre ON enrolment_reviewers (centre);
--> statement-breakpoint
CREATE TABLE enrolment_approvals (enrolment_id text PRIMARY KEY NOT NULL REFERENCES enrolments(id), approved_at text NOT NULL, approved_by text NOT NULL);
