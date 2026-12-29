CREATE TABLE "focus_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"task_id" uuid,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"seconds" integer DEFAULT 0 NOT NULL,
	"local_date" date NOT NULL
);
--> statement-breakpoint
ALTER TABLE "focus_sessions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "completions" ADD COLUMN "actual_minutes" integer;--> statement-breakpoint
ALTER TABLE "completions" ADD COLUMN "pace_key" text;--> statement-breakpoint
ALTER TABLE "completions" ADD COLUMN "units" integer;--> statement-breakpoint
ALTER TABLE "focus_sessions" ADD CONSTRAINT "focus_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "focus_sessions" ADD CONSTRAINT "focus_sessions_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "focus_sessions_user_id_local_date_index" ON "focus_sessions" USING btree ("user_id","local_date");--> statement-breakpoint
CREATE INDEX "focus_sessions_task_id_index" ON "focus_sessions" USING btree ("task_id");--> statement-breakpoint
CREATE UNIQUE INDEX "focus_sessions_running_index" ON "focus_sessions" USING btree ("user_id") WHERE "focus_sessions"."ended_at" is null;