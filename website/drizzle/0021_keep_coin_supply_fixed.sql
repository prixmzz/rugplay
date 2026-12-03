CREATE OR REPLACE FUNCTION public.rugplay_reject_coin_supply_change()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Initial and circulating supply are fixed at 1 billion tokens'
        USING ERRCODE = 'check_violation', CONSTRAINT = 'rugplay_keep_coin_supply_fixed';
END;
$$;
--> statement-breakpoint
-- Older writers can still insert a legacy supply; the deferred launch trigger converts it at commit.
-- Edits to an existing coin must never change its denomination.
CREATE OR REPLACE TRIGGER rugplay_keep_coin_supply_fixed
BEFORE UPDATE OF initial_supply, circulating_supply ON public.coin
FOR EACH ROW
WHEN (NEW.initial_supply IS DISTINCT FROM 1000000000 OR NEW.circulating_supply IS DISTINCT FROM 1000000000)
EXECUTE FUNCTION public.rugplay_reject_coin_supply_change();
