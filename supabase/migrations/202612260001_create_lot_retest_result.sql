CREATE TABLE IF NOT EXISTS public.lot_retest_result (
  "BARGAINNO" text NOT NULL,
  "Probe Moisture" numeric NULL,
  "MC" numeric NULL,
  "TRASH%" numeric NULL,
  "SCI" numeric NULL,
  "MIC" numeric NULL,
  "MIC CV%" numeric NULL,
  "LEN" numeric NULL,
  "UNF" numeric NULL,
  "SFI" numeric NULL,
  "STR" numeric NULL,
  "ELG" numeric NULL,
  "Rd" numeric NULL,
  "B" numeric NULL,
  "CG" text NULL,
  "Testing Date" date NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  CONSTRAINT lot_retest_result_pkey PRIMARY KEY (id),
  CONSTRAINT lot_retest_result_BARGAINNO_key UNIQUE ("BARGAINNO")
);

CREATE UNIQUE INDEX IF NOT EXISTS lot_retest_result_regexp_replace_idx
  ON public.lot_retest_result USING btree (
    regexp_replace("BARGAINNO", '^0+', ''::text)
  );
