CREATE OR REPLACE FUNCTION public.rugplay_standardize_coin_supply(market_id integer)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    target_supply CONSTANT numeric := 1000000000;
    token_unit CONSTANT numeric := 0.00000001;
    target_units CONSTANT numeric := 100000000000000000;
    market public.coin%ROWTYPE;
    outstanding numeric;
    old_supply numeric;
    next_pool_tokens numeric;
    minimum_pool_tokens numeric;
    remainder numeric;
BEGIN
    SELECT c.* INTO market FROM public.coin c
    WHERE c.id = market_id AND (c.initial_supply <> target_supply OR c.circulating_supply <> target_supply)
    FOR NO KEY UPDATE;
    IF NOT FOUND THEN RETURN; END IF;

    IF market.pool_coin_amount < 0 OR market.pool_coin_amount >= 'Infinity'::numeric OR EXISTS (
        SELECT 1 FROM public.user_portfolio p
        WHERE p.coin_id = market_id AND (p.quantity < 0 OR p.quantity >= 'Infinity'::numeric)
    ) THEN
        RAISE EXCEPTION 'Cannot rescale invalid token balances for %', market.symbol;
    END IF;

    SELECT market.pool_coin_amount + coalesce(sum(p.quantity), 0) INTO outstanding
    FROM public.user_portfolio p WHERE p.coin_id = market_id;
    old_supply := outstanding;
    next_pool_tokens := market.pool_coin_amount;

    IF outstanding = 0 THEN
        IF market.pool_base_currency_amount > 0 THEN
            RAISE EXCEPTION 'Cannot rescale %: its funded pool has no tokens', market.symbol;
        END IF;
        -- Empty, unfunded pools remain empty. Use the declared supply for historical units.
        old_supply := COALESCE(NULLIF(market.circulating_supply, 0), NULLIF(market.initial_supply, 0), target_supply);
        IF old_supply < 0 OR old_supply >= 'Infinity'::numeric THEN
            RAISE EXCEPTION 'Cannot rescale invalid declared supply for %', market.symbol;
        END IF;
    ELSE
        UPDATE public.user_portfolio p
        SET quantity = greatest(token_unit, div(p.quantity * target_units, outstanding) * token_unit)
        WHERE p.coin_id = market_id AND p.quantity > 0;

        -- Give rounding residue to the pool so the combined balance is exactly one billion.
        SELECT target_supply - coalesce(sum(p.quantity), 0) INTO next_pool_tokens
        FROM public.user_portfolio p WHERE p.coin_id = market_id;
        minimum_pool_tokens := CASE WHEN market.pool_coin_amount > 0 THEN token_unit ELSE 0 END;
        IF market.pool_coin_amount = 0 OR next_pool_tokens < minimum_pool_tokens THEN
            remainder := next_pool_tokens - minimum_pool_tokens;
            IF remainder <> 0 THEN
                UPDATE public.user_portfolio p SET quantity = p.quantity + remainder
                WHERE p.coin_id = market_id AND p.user_id = (
                    SELECT h.user_id FROM public.user_portfolio h
                    WHERE h.coin_id = market_id ORDER BY h.quantity DESC, h.user_id LIMIT 1
                ) AND p.quantity + remainder >= token_unit;
                IF NOT FOUND THEN
                    RAISE EXCEPTION 'Cannot preserve positive balances while rescaling %', market.symbol;
                END IF;
            END IF;
            next_pool_tokens := minimum_pool_tokens;
        END IF;
    END IF;

    -- Re-denominate history without changing the cash spent or received. Cash transfers have zero tokens.
    UPDATE public."transaction" t SET
        quantity = greatest(token_unit, div(t.quantity * target_units + old_supply / 2, old_supply) * token_unit),
        price_per_coin = round(t.price_per_coin * old_supply / target_supply, 8)
    WHERE t.coin_id = market_id AND t.quantity > 0;

    UPDATE public.price_history p
    SET price = round(p.price * old_supply / target_supply, 8)
    WHERE p.coin_id = market_id;

    UPDATE public.stock_tracker s SET
        base_price = round(s.base_price * old_supply / target_supply, 8),
        reference_price = round(s.reference_price * old_supply / target_supply, 8)
    WHERE s.coin_id = market_id;

    UPDATE public.coin c SET
        initial_supply = target_supply,
        circulating_supply = target_supply,
        pool_coin_amount = next_pool_tokens,
        current_price = CASE WHEN next_pool_tokens > 0 AND market.pool_base_currency_amount > 0
            THEN round(market.pool_base_currency_amount / next_pool_tokens, 8)
            ELSE round(market.current_price * old_supply / target_supply, 8)
        END
    WHERE c.id = market_id;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.rugplay_standardize_new_coin_supply()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM public.rugplay_standardize_coin_supply(NEW.id);
    RETURN NULL;
END;
$$;
--> statement-breakpoint
-- Exclude concurrent writes and row locks while changing live token units; ordinary reads stay available.
LOCK TABLE public.coin, public.user_portfolio, public."transaction", public.price_history, public.stock_tracker IN EXCLUSIVE MODE;
--> statement-breakpoint
-- Old app instances can still seed other supplies until rollout. Normalize after their launch history is written.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgrelid = 'public.coin'::regclass AND tgname = 'rugplay_standardize_new_coin_supply'
    ) THEN
        CREATE CONSTRAINT TRIGGER rugplay_standardize_new_coin_supply
        AFTER INSERT ON public.coin DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
        WHEN (NEW.initial_supply <> 1000000000 OR NEW.circulating_supply <> 1000000000)
        EXECUTE FUNCTION public.rugplay_standardize_new_coin_supply();
    END IF;
END;
$$;
--> statement-breakpoint
SELECT public.rugplay_standardize_coin_supply(c.id)
FROM public.coin c
WHERE c.initial_supply <> 1000000000 OR c.circulating_supply <> 1000000000
ORDER BY c.id;
