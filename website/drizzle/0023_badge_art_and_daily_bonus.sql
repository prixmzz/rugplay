ALTER TABLE "custom_badge" ADD COLUMN "image" text;
--> statement-breakpoint
ALTER TABLE "user_passive_income" ADD COLUMN "daily_bonus_claimed_at" timestamp with time zone;
--> statement-breakpoint
INSERT INTO "custom_badge" ("name", "description", "icon", "color") VALUES
    ('Community Champion', 'Recognizes someone who makes the community better.', 'lucide:trophy', '#eab308'),
    ('Market Mentor', 'Helps new traders understand the market.', 'lucide:compass', '#22c55e'),
    ('Early Explorer', 'Recognizes early contributions to Rugplay.', 'lucide:rocket', '#6366f1'),
    ('Chart Whisperer', 'Recognizes an especially sharp eye for market trends.', 'lucide:trend', '#14b8a6'),
    ('Event Winner', 'Won a community event.', 'lucide:medal', '#f59e0b'),
    ('Event Organizer', 'Organized a community event.', 'lucide:sparkles', '#a855f7'),
    ('Bug Hunter', 'Reported a significant bug.', 'lucide:target', '#f97316'),
    ('Trusted Trader', 'Recognizes fair and helpful trading.', 'lucide:shield', '#0ea5e9'),
    ('Creative Spark', 'Created something memorable for the community.', 'lucide:flame', '#ef4444'),
    ('Vault Keeper', 'Recognizes a notable savings milestone.', 'lucide:landmark', '#10b981'),
    ('Arcade Ace', 'Recognizes a standout arcade performance.', 'lucide:gamepad', '#ec4899'),
    ('Diamond Collector', 'Recognizes a standout collection.', 'lucide:gem', '#38bdf8'),
    ('Community Star', 'Recognizes a positive contribution.', 'lucide:star', '#fbbf24'),
    ('Season MVP', 'Recognizes standout play during a season.', 'lucide:crown', '#eab308'),
    ('Market Historian', 'Helped document the history of a coin or market.', 'lucide:book', '#8b5cf6'),
    ('Special Thanks', 'An award from the Rugplay team.', 'lucide:heart', '#fb7185')
ON CONFLICT ("name") DO NOTHING;
