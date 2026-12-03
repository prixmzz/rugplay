CREATE OR REPLACE FUNCTION public.rugplay_is_bot_market(market_id integer, creator_id integer)
RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT EXISTS (SELECT 1 FROM public."user" u WHERE u.id = $2 AND u.is_bot)
        OR EXISTS (SELECT 1 FROM public.stock_tracker s WHERE s.coin_id = $1);
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.rugplay_pool_exit_value(tokens numeric, pool_tokens numeric, pool_cash numeric)
RETURNS numeric LANGUAGE sql IMMUTABLE STRICT AS $$
    -- The swap engine truncates both the gross payout and the 0.3% fee to 8 decimals.
    SELECT (gross_units - div(gross_units * 30, 10000)) * 0.00000001
    FROM (
        SELECT CASE
            WHEN $1 > 0 AND $2 > 0 AND $3 > 0
                 AND $1 < 'Infinity'::numeric AND $2 < 'Infinity'::numeric AND $3 < 'Infinity'::numeric
                THEN div($3 * $1 * 100000000, $2 + $1)
            ELSE 0
        END AS gross_units
    ) payout;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.rugplay_bot_market_value(market_id integer, pool_tokens numeric, pool_cash numeric)
RETURNS numeric LANGUAGE sql STABLE AS $$
    SELECT round(public.rugplay_pool_exit_value(coalesce(sum(p.quantity), 0), $2, $3), 2)
    FROM public.user_portfolio p
    WHERE p.coin_id = $1 AND p.quantity > 0 AND p.quantity < 'Infinity'::numeric;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.rugplay_set_bot_market_value()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF public.rugplay_is_bot_market(NEW.id, NEW.creator_id) THEN
        NEW.market_cap := public.rugplay_bot_market_value(NEW.id, NEW.pool_coin_amount, NEW.pool_base_currency_amount);
    END IF;
    RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE TRIGGER rugplay_set_bot_market_value
BEFORE INSERT OR UPDATE OF market_cap, pool_coin_amount, pool_base_currency_amount, creator_id ON public.coin
FOR EACH ROW EXECUTE FUNCTION public.rugplay_set_bot_market_value();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.rugplay_refresh_bot_market_value()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    affected_markets integer[];
    market public.coin%ROWTYPE;
    value numeric;
BEGIN
    IF TG_OP = 'INSERT' THEN
        affected_markets := ARRAY[NEW.coin_id];
    ELSIF TG_OP = 'DELETE' THEN
        affected_markets := ARRAY[OLD.coin_id];
    ELSE
        IF OLD.coin_id = NEW.coin_id AND OLD.quantity = NEW.quantity THEN
            RETURN NULL;
        END IF;
        affected_markets := ARRAY[OLD.coin_id, NEW.coin_id];
    END IF;

    -- Portfolio-only changes, such as account deletion, can change total holdings
    -- without updating the pool. Lock the parent before reading the final total.
    FOR market IN
        SELECT c.* FROM public.coin c
        WHERE c.id = ANY(affected_markets) AND public.rugplay_is_bot_market(c.id, c.creator_id)
        ORDER BY c.id FOR NO KEY UPDATE
    LOOP
        value := public.rugplay_bot_market_value(market.id, market.pool_coin_amount, market.pool_base_currency_amount);
        IF market.market_cap IS DISTINCT FROM value THEN
            UPDATE public.coin SET market_cap = value WHERE id = market.id;
        END IF;
    END LOOP;
    RETURN NULL;
END;
$$;
--> statement-breakpoint
-- Defer until all sides of a transfer, swap, or liquidation have been applied.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgrelid = 'public.user_portfolio'::regclass AND tgname = 'rugplay_refresh_bot_market_value'
    ) THEN
        CREATE CONSTRAINT TRIGGER rugplay_refresh_bot_market_value
        AFTER INSERT OR UPDATE OR DELETE ON public.user_portfolio
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
        EXECUTE FUNCTION public.rugplay_refresh_bot_market_value();
    END IF;
END;
$$;
--> statement-breakpoint
UPDATE public.coin c
SET market_cap = public.rugplay_bot_market_value(c.id, c.pool_coin_amount, c.pool_base_currency_amount)
WHERE public.rugplay_is_bot_market(c.id, c.creator_id)
  AND c.market_cap IS DISTINCT FROM public.rugplay_bot_market_value(c.id, c.pool_coin_amount, c.pool_base_currency_amount);
