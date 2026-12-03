CREATE TABLE "bot_profile" (
	"user_id" integer PRIMARY KEY NOT NULL,
	"next_action_at" timestamp with time zone DEFAULT now() NOT NULL,
	"next_coin_at" timestamp with time zone DEFAULT now() NOT NULL,
	"next_rug_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_social_at" timestamp with time zone,
	"action_count" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stock_tracker" (
	"ticker" varchar(10) PRIMARY KEY NOT NULL,
	"coin_id" integer NOT NULL,
	"base_price" numeric(30, 8) NOT NULL,
	"reference_price" numeric(30, 8) NOT NULL,
	"last_updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_tracker_coin_id_unique" UNIQUE("coin_id")
);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "is_bot" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "bot_profile" ADD CONSTRAINT "bot_profile_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_tracker" ADD CONSTRAINT "stock_tracker_coin_id_coin_id_fk" FOREIGN KEY ("coin_id") REFERENCES "public"."coin"("id") ON DELETE cascade ON UPDATE no action;