CREATE TABLE "shop_crate_gift" (
	"id" uuid PRIMARY KEY,
	"sender_id" integer REFERENCES "user"("id") ON DELETE SET NULL,
	"recipient_id" integer NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
	"tier" varchar(24) NOT NULL,
	"quantity" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL DEFAULT now(),
	"opened_at" timestamp with time zone,
	CONSTRAINT "shop_crate_gift_quantity_check" CHECK ("quantity" BETWEEN 1 AND 10),
	CONSTRAINT "shop_crate_gift_distinct_accounts" CHECK ("sender_id" <> "recipient_id")
);
--> statement-breakpoint
CREATE INDEX "shop_crate_gift_inbox_idx" ON "shop_crate_gift" ("recipient_id", "created_at" DESC) WHERE "opened_at" IS NULL;
--> statement-breakpoint
CREATE INDEX "shop_crate_gift_sender_idx" ON "shop_crate_gift" ("sender_id");
