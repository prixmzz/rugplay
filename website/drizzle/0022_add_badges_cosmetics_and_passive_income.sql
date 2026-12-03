ALTER TYPE "shop_item_type" ADD VALUE IF NOT EXISTS 'profiletitle';
--> statement-breakpoint
ALTER TYPE "shop_item_type" ADD VALUE IF NOT EXISTS 'avatarframe';
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "profile_title" text, ADD COLUMN "avatar_frame" text;
--> statement-breakpoint
ALTER TABLE "coin" ADD COLUMN "deleted_at" timestamp with time zone;
--> statement-breakpoint
CREATE TABLE "custom_badge" (
    "id" serial PRIMARY KEY,
    "name" varchar(40) NOT NULL UNIQUE,
    "description" varchar(160) NOT NULL DEFAULT '',
    "icon" varchar(16) NOT NULL,
    "color" varchar(7) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_custom_badge" (
    "user_id" integer NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
    "badge_id" integer NOT NULL REFERENCES "custom_badge"("id") ON DELETE CASCADE,
    PRIMARY KEY ("user_id", "badge_id")
);
--> statement-breakpoint
CREATE TABLE "user_passive_income" (
    "user_id" integer PRIMARY KEY REFERENCES "user"("id") ON DELETE CASCADE,
    "savings_balance" numeric(30, 8) NOT NULL DEFAULT 0,
    "savings_interest" numeric(30, 8) NOT NULL DEFAULT 0,
    "savings_updated_at" timestamp with time zone NOT NULL DEFAULT now(),
    "allowance_claimed_at" timestamp with time zone NOT NULL DEFAULT now()
);
