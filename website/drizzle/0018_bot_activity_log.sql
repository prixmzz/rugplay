CREATE TABLE "bot_activity_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"bot_user_id" integer,
	"bot_username" varchar(30) NOT NULL,
	"bot_name" text NOT NULL,
	"action" varchar(64) NOT NULL,
	"summary" text NOT NULL,
	"success" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bot_activity_log" ADD CONSTRAINT "bot_activity_log_bot_user_id_user_id_fk" FOREIGN KEY ("bot_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bot_activity_log_created_at_idx" ON "bot_activity_log" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "bot_activity_log_bot_user_created_at_idx" ON "bot_activity_log" USING btree ("bot_user_id","created_at" DESC NULLS LAST);