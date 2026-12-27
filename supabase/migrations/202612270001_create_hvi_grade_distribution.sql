CREATE TABLE IF NOT EXISTS public.hvi_grade_distribution (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  invoice_no text NOT NULL,
  mic_grade text NOT NULL,
  plus_b_grade text NOT NULL,
  no_of_bales integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hvi_grade_distribution_pkey PRIMARY KEY (id),
  CONSTRAINT hvi_grade_distribution_invoice_grade_key UNIQUE (invoice_no, mic_grade, plus_b_grade)
);

ALTER TABLE public.hvi_grade_distribution ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.hvi_grade_distribution FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.hvi_grade_distribution TO service_role;

CREATE OR REPLACE FUNCTION public.replace_hvi_grade_distribution(p_rows jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  inserted_count integer;
BEGIN
  IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'At least one HVI grade distribution row is required.';
  END IF;
  IF jsonb_array_length(p_rows) = 0 THEN
    RAISE EXCEPTION 'At least one HVI grade distribution row is required.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_rows) AS row_data(
      invoice_no text,
      mic_grade text,
      plus_b_grade text,
      no_of_bales integer
    )
    WHERE NULLIF(BTRIM(row_data.invoice_no), '') IS NULL
      OR NULLIF(BTRIM(row_data.mic_grade), '') IS NULL
      OR NULLIF(BTRIM(row_data.plus_b_grade), '') IS NULL
      OR row_data.no_of_bales IS NULL
      OR row_data.no_of_bales <= 0
  ) THEN
    RAISE EXCEPTION 'Distribution rows require invoice, grades, and a positive bale count.';
  END IF;

  DELETE FROM public.hvi_grade_distribution AS existing
  WHERE existing.invoice_no IN (
    SELECT DISTINCT BTRIM(row_data.invoice_no)
    FROM jsonb_to_recordset(p_rows) AS row_data(
      invoice_no text,
      mic_grade text,
      plus_b_grade text,
      no_of_bales integer
    )
  );

  INSERT INTO public.hvi_grade_distribution (
    invoice_no,
    mic_grade,
    plus_b_grade,
    no_of_bales
  )
  SELECT
    BTRIM(row_data.invoice_no),
    BTRIM(row_data.mic_grade),
    BTRIM(row_data.plus_b_grade),
    SUM(row_data.no_of_bales)::integer
  FROM jsonb_to_recordset(p_rows) AS row_data(
    invoice_no text,
    mic_grade text,
    plus_b_grade text,
    no_of_bales integer
  )
  GROUP BY
    BTRIM(row_data.invoice_no),
    BTRIM(row_data.mic_grade),
    BTRIM(row_data.plus_b_grade);

  GET DIAGNOSTICS inserted_count = ROW_COUNT;
  RETURN inserted_count;
END;
$$;

REVOKE ALL ON FUNCTION public.replace_hvi_grade_distribution(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.replace_hvi_grade_distribution(jsonb) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replace_hvi_grade_distribution(jsonb) TO anon, authenticated, service_role;
