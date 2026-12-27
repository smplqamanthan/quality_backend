CREATE OR REPLACE FUNCTION public.upsert_supplier_hvi_results_and_sync_imported_cotton(p_rows jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  affected_invoice_numbers text[];
  supplier_rows_updated integer;
  imported_cotton_rows_updated integer;
BEGIN
  IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Supplier HVI result rows must be an array.';
  END IF;
  IF jsonb_array_length(p_rows) = 0 THEN
    RAISE EXCEPTION 'At least one supplier HVI result row is required.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('supplier_hvi_results_imported_cotton_sync', 0));

  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_rows) AS row_data(lot_no text)
    WHERE NULLIF(BTRIM(row_data.lot_no), '') IS NULL
  ) THEN
    RAISE EXCEPTION 'Supplier HVI results require a lot number.';
  END IF;

  IF EXISTS (
    SELECT row_data.lot_no
    FROM jsonb_to_recordset(p_rows) AS row_data(lot_no text)
    GROUP BY row_data.lot_no
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Supplier HVI result lots must be unique.';
  END IF;

  WITH incoming AS (
    SELECT row_data.lot_no, row_data."invoice no"
    FROM jsonb_to_recordset(p_rows) AS row_data(lot_no text, "invoice no" text)
  ),
  affected AS (
    SELECT BTRIM(invoice_part.invoice_no) AS invoice_no
    FROM public.supplier_hvi_results AS existing
    JOIN incoming ON incoming.lot_no = existing.lot_no
    CROSS JOIN LATERAL regexp_split_to_table(
      COALESCE(existing."invoice no", ''),
      ','
    ) AS invoice_part(invoice_no)
    UNION
    SELECT BTRIM(invoice_part.invoice_no) AS invoice_no
    FROM incoming
    CROSS JOIN LATERAL regexp_split_to_table(
      COALESCE(incoming."invoice no", ''),
      ','
    ) AS invoice_part(invoice_no)
  )
  SELECT COALESCE(
    ARRAY_AGG(DISTINCT invoice_no) FILTER (WHERE invoice_no <> ''),
    ARRAY[]::text[]
  )
  INTO affected_invoice_numbers
  FROM affected;

  INSERT INTO public.supplier_hvi_results (
    lot_no,
    "invoice no",
    "no of bales",
    "fine_mic_below_3.8",
    avg_mic,
    max_mic,
    min_mic,
    mic_cv,
    len,
    ui,
    str,
    rd,
    "avg plus_b",
    max_b,
    min_b,
    plus_b_cv,
    sfi,
    elong,
    trash
  )
  SELECT
    row_data.lot_no,
    row_data."invoice no",
    row_data."no of bales",
    row_data."fine_mic_below_3.8",
    row_data.avg_mic,
    row_data.max_mic,
    row_data.min_mic,
    row_data.mic_cv,
    row_data.len,
    row_data.ui,
    row_data.str,
    row_data.rd,
    row_data."avg plus_b",
    row_data.max_b,
    row_data.min_b,
    row_data.plus_b_cv,
    row_data.sfi,
    row_data.elong,
    row_data.trash
  FROM jsonb_to_recordset(p_rows) AS row_data(
    lot_no text,
    "invoice no" text,
    "no of bales" integer,
    "fine_mic_below_3.8" integer,
    avg_mic numeric,
    max_mic numeric,
    min_mic numeric,
    mic_cv numeric,
    len numeric,
    ui numeric,
    str numeric,
    rd numeric,
    "avg plus_b" numeric,
    max_b numeric,
    min_b numeric,
    plus_b_cv numeric,
    sfi numeric,
    elong numeric,
    trash numeric
  )
  ON CONFLICT (lot_no) DO UPDATE SET
    "invoice no" = EXCLUDED."invoice no",
    "no of bales" = EXCLUDED."no of bales",
    "fine_mic_below_3.8" = EXCLUDED."fine_mic_below_3.8",
    avg_mic = EXCLUDED.avg_mic,
    max_mic = EXCLUDED.max_mic,
    min_mic = EXCLUDED.min_mic,
    mic_cv = EXCLUDED.mic_cv,
    len = EXCLUDED.len,
    ui = EXCLUDED.ui,
    str = EXCLUDED.str,
    rd = EXCLUDED.rd,
    "avg plus_b" = EXCLUDED."avg plus_b",
    max_b = EXCLUDED.max_b,
    min_b = EXCLUDED.min_b,
    plus_b_cv = EXCLUDED.plus_b_cv,
    sfi = EXCLUDED.sfi,
    elong = EXCLUDED.elong,
    trash = EXCLUDED.trash;
  GET DIAGNOSTICS supplier_rows_updated = ROW_COUNT;

  WITH supplier_by_invoice AS (
    SELECT
      invoice_part.invoice_no,
      ROUND((
        CASE
          WHEN SUM(hvi."no of bales") FILTER (WHERE hvi.avg_mic IS NOT NULL AND hvi."no of bales" > 0) > 0
          THEN
            SUM(hvi.avg_mic * hvi."no of bales") FILTER (WHERE hvi.avg_mic IS NOT NULL AND hvi."no of bales" > 0)
            / SUM(hvi."no of bales") FILTER (WHERE hvi.avg_mic IS NOT NULL AND hvi."no of bales" > 0)
          ELSE AVG(hvi.avg_mic)
        END
      )::numeric, 2) AS mic,
      MAX(hvi.max_mic) AS max_mic,
      MIN(hvi.min_mic) AS min_mic,
      ROUND((
        CASE
          WHEN SUM(hvi."no of bales") FILTER (WHERE hvi.mic_cv IS NOT NULL AND hvi."no of bales" > 0) > 0
          THEN
            SUM(hvi.mic_cv * hvi."no of bales") FILTER (WHERE hvi.mic_cv IS NOT NULL AND hvi."no of bales" > 0)
            / SUM(hvi."no of bales") FILTER (WHERE hvi.mic_cv IS NOT NULL AND hvi."no of bales" > 0)
          ELSE AVG(hvi.mic_cv)
        END
      )::numeric, 2) AS mic_cv,
      ROUND((
        CASE
          WHEN SUM(hvi."no of bales") FILTER (WHERE hvi.len IS NOT NULL AND hvi."no of bales" > 0) > 0
          THEN
            SUM(hvi.len * hvi."no of bales") FILTER (WHERE hvi.len IS NOT NULL AND hvi."no of bales" > 0)
            / SUM(hvi."no of bales") FILTER (WHERE hvi.len IS NOT NULL AND hvi."no of bales" > 0)
          ELSE AVG(hvi.len)
        END
      )::numeric, 2) AS uhml,
      ROUND((
        CASE
          WHEN SUM(hvi."no of bales") FILTER (WHERE hvi.ui IS NOT NULL AND hvi."no of bales" > 0) > 0
          THEN
            SUM(hvi.ui * hvi."no of bales") FILTER (WHERE hvi.ui IS NOT NULL AND hvi."no of bales" > 0)
            / SUM(hvi."no of bales") FILTER (WHERE hvi.ui IS NOT NULL AND hvi."no of bales" > 0)
          ELSE AVG(hvi.ui)
        END
      )::numeric, 2) AS ui,
      ROUND((
        CASE
          WHEN SUM(hvi."no of bales") FILTER (WHERE hvi.str IS NOT NULL AND hvi."no of bales" > 0) > 0
          THEN
            SUM(hvi.str * hvi."no of bales") FILTER (WHERE hvi.str IS NOT NULL AND hvi."no of bales" > 0)
            / SUM(hvi."no of bales") FILTER (WHERE hvi.str IS NOT NULL AND hvi."no of bales" > 0)
          ELSE AVG(hvi.str)
        END
      )::numeric, 2) AS str,
      ROUND((
        CASE
          WHEN SUM(hvi."no of bales") FILTER (WHERE hvi.rd IS NOT NULL AND hvi."no of bales" > 0) > 0
          THEN
            SUM(hvi.rd * hvi."no of bales") FILTER (WHERE hvi.rd IS NOT NULL AND hvi."no of bales" > 0)
            / SUM(hvi."no of bales") FILTER (WHERE hvi.rd IS NOT NULL AND hvi."no of bales" > 0)
          ELSE AVG(hvi.rd)
        END
      )::numeric, 2) AS rd,
      ROUND((
        CASE
          WHEN SUM(hvi."no of bales") FILTER (WHERE hvi."avg plus_b" IS NOT NULL AND hvi."no of bales" > 0) > 0
          THEN
            SUM(hvi."avg plus_b" * hvi."no of bales") FILTER (WHERE hvi."avg plus_b" IS NOT NULL AND hvi."no of bales" > 0)
            / SUM(hvi."no of bales") FILTER (WHERE hvi."avg plus_b" IS NOT NULL AND hvi."no of bales" > 0)
          ELSE AVG(hvi."avg plus_b")
        END
      )::numeric, 2) AS b,
      MAX(hvi.max_b) AS max_b,
      MIN(hvi.min_b) AS min_b,
      ROUND((
        CASE
          WHEN SUM(hvi."no of bales") FILTER (WHERE hvi.plus_b_cv IS NOT NULL AND hvi."no of bales" > 0) > 0
          THEN
            SUM(hvi.plus_b_cv * hvi."no of bales") FILTER (WHERE hvi.plus_b_cv IS NOT NULL AND hvi."no of bales" > 0)
            / SUM(hvi."no of bales") FILTER (WHERE hvi.plus_b_cv IS NOT NULL AND hvi."no of bales" > 0)
          ELSE AVG(hvi.plus_b_cv)
        END
      )::numeric, 2) AS b_cv_percent
    FROM public.supplier_hvi_results AS hvi
    CROSS JOIN LATERAL (
      SELECT DISTINCT BTRIM(invoice_part.invoice_no) AS invoice_no
      FROM regexp_split_to_table(COALESCE(hvi."invoice no", ''), ',') AS invoice_part(invoice_no)
      WHERE BTRIM(invoice_part.invoice_no) <> ''
    ) AS invoice_part
    WHERE invoice_part.invoice_no = ANY(affected_invoice_numbers)
    GROUP BY invoice_part.invoice_no
  )
  UPDATE public.imported_cotton_details AS imported
  SET
    mic = supplier.mic,
    max_mic = supplier.max_mic,
    min_mic = supplier.min_mic,
    mic_cv = supplier.mic_cv,
    uhml = supplier.uhml,
    ui = supplier.ui,
    str = supplier.str,
    rd = supplier.rd,
    b = supplier.b,
    max_b = supplier.max_b,
    min_b = supplier.min_b,
    b_cv_percent = supplier.b_cv_percent,
    updated_at = now()
  FROM unnest(affected_invoice_numbers) AS affected(invoice_no)
  LEFT JOIN supplier_by_invoice AS supplier ON supplier.invoice_no = affected.invoice_no
  WHERE BTRIM(imported.invoice_no) = affected.invoice_no;
  GET DIAGNOSTICS imported_cotton_rows_updated = ROW_COUNT;

  RETURN jsonb_build_object(
    'supplier_rows_updated', supplier_rows_updated,
    'imported_cotton_rows_updated', imported_cotton_rows_updated
  );
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_supplier_hvi_results_and_sync_imported_cotton(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.upsert_supplier_hvi_results_and_sync_imported_cotton(jsonb) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_supplier_hvi_results_and_sync_imported_cotton(jsonb) TO anon, authenticated, service_role;
