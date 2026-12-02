DO $$
BEGIN
	IF to_regclass('public.gem_transactions') IS NULL THEN
		RETURN;
	END IF;

	IF EXISTS (SELECT 1 FROM public.gem_transactions) THEN
		RAISE EXCEPTION 'gem_transactions contains records; archive or remove them before applying this migration';
	END IF;

	DROP TABLE public.gem_transactions;
END $$;