CREATE TABLE IF NOT EXISTS public.weight_shortage_bale_mismatch_ignores (
  bargain_no text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT weight_shortage_bale_mismatch_ignores_pkey PRIMARY KEY (bargain_no)
);

ALTER TABLE public.weight_shortage_bale_mismatch_ignores ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.weight_shortage_bale_mismatch_ignores FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.weight_shortage_bale_mismatch_ignores TO service_role;
