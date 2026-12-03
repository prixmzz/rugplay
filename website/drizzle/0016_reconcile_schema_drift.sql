ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "name_color" text;
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "founder_badge" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "disable_mentions" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1
		FROM pg_type t
		JOIN pg_namespace n ON n.oid = t.typnamespace
		WHERE n.nspname = 'public'
		  AND t.typname = 'shop_item_type'
	) THEN
		CREATE TYPE public.shop_item_type AS ENUM ('namecolor');
	ELSE
		ALTER TYPE public.shop_item_type ADD VALUE IF NOT EXISTS 'namecolor';
	END IF;
END $$;
--> statement-breakpoint
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'MENTION';
--> statement-breakpoint
ALTER TABLE "coin" ALTER COLUMN "market_cap" SET DATA TYPE numeric(42, 2);
--> statement-breakpoint
ALTER TABLE "coin" ALTER COLUMN "volume_24h" SET DATA TYPE numeric(42, 2);
--> statement-breakpoint
ALTER TABLE "coin" ALTER COLUMN "change_24h" SET DATA TYPE numeric(14, 4);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_block" (
	"id" serial PRIMARY KEY NOT NULL,
	"blocker_id" integer NOT NULL,
	"blocked_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_block_unique" UNIQUE("blocker_id", "blocked_id"),
	CONSTRAINT "no_self_block" CHECK ("blocker_id" != "blocked_id"),
	CONSTRAINT "user_block_blocker_id_user_id_fk" FOREIGN KEY ("blocker_id") REFERENCES "user"("id") ON DELETE CASCADE,
	CONSTRAINT "user_block_blocked_id_user_id_fk" FOREIGN KEY ("blocked_id") REFERENCES "user"("id") ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_block_blocker_id_idx" ON "user_block" ("blocker_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_block_blocked_id_idx" ON "user_block" ("blocked_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_inventory" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"item_type" public.shop_item_type NOT NULL,
	"item_key" varchar(100) NOT NULL,
	"purchased_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_inventory_unique" UNIQUE("user_id", "item_type", "item_key"),
	CONSTRAINT "user_inventory_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_inventory_user_id_idx" ON "user_inventory" ("user_id");
