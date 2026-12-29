ALTER TABLE public.supplier_hvi_results
  ADD COLUMN IF NOT EXISTS planned_stock numeric,
  ADD COLUMN IF NOT EXISTS issue_to_unit text,
  ADD COLUMN IF NOT EXISTS product text;

CREATE OR REPLACE FUNCTION public.update_supplier_hvi_lot_planning(
  p_invoice_no text,
  p_lot_no text,
  p_planned_stock numeric,
  p_issue_to_unit text,
  p_product text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  supplier_rows_updated integer;
  imported_cotton_rows_updated integer;
  affected_invoice_numbers text[];
  normalized_invoice_no text := BTRIM(COALESCE(p_invoice_no, ''));
  normalized_lot_no text := BTRIM(COALESCE(p_lot_no, ''));
BEGIN
  IF normalized_invoice_no = '' OR normalized_lot_no = '' THEN
    RAISE EXCEPTION 'Invoice number and lot number are required.';
  END IF;
  IF p_planned_stock IS NULL OR p_planned_stock < 0 THEN
    RAISE EXCEPTION 'Planned stock must be a non-negative number.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('supplier_hvi_results_imported_cotton_sync', 0));

  UPDATE public.supplier_hvi_results AS hvi
  SET
    planned_stock = p_planned_stock,
    issue_to_unit = NULLIF(BTRIM(p_issue_to_unit), ''),
    product = NULLIF(BTRIM(p_product), '')
  WHERE BTRIM(hvi.lot_no) = normalized_lot_no
    AND EXISTS (
      SELECT 1
      FROM regexp_split_to_table(COALESCE(hvi."invoice no", ''), ',') AS invoice_part(invoice_no)
      WHERE BTRIM(invoice_part.invoice_no) = normalized_invoice_no
    );
  GET DIAGNOSTICS supplier_rows_updated = ROW_COUNT;

  IF supplier_rows_updated = 0 THEN
    RAISE EXCEPTION 'Lot % was not found for invoice %.', normalized_lot_no, normalized_invoice_no;
  END IF;

  SELECT ARRAY_AGG(DISTINCT BTRIM(invoice_part.invoice_no))
  INTO affected_invoice_numbers
  FROM public.supplier_hvi_results AS hvi
  CROSS JOIN LATERAL regexp_split_to_table(COALESCE(hvi."invoice no", ''), ',') AS invoice_part(invoice_no)
  WHERE BTRIM(hvi.lot_no) = normalized_lot_no
    AND BTRIM(invoice_part.invoice_no) <> '';

  WITH invoice_lots AS (
    SELECT
      BTRIM(invoice_part.invoice_no) AS invoice_no,
      hvi.planned_stock,
      NULLIF(BTRIM(hvi.issue_to_unit), '') AS issue_to_unit,
      NULLIF(BTRIM(hvi.product), '') AS product
    FROM public.supplier_hvi_results AS hvi
    CROSS JOIN LATERAL (
      SELECT DISTINCT BTRIM(invoice_part.invoice_no) AS invoice_no
      FROM regexp_split_to_table(COALESCE(hvi."invoice no", ''), ',') AS invoice_part(invoice_no)
      WHERE BTRIM(invoice_part.invoice_no) <> ''
    ) AS invoice_part
    WHERE invoice_part.invoice_no = ANY(affected_invoice_numbers)
  ),
  invoice_summary AS (
    SELECT
      invoice_no,
      SUM(planned_stock) AS planned_stock,
      STRING_AGG(DISTINCT issue_to_unit, ' & ' ORDER BY issue_to_unit) AS issue_to_unit,
      STRING_AGG(DISTINCT product, ' & ' ORDER BY product) AS product
    FROM invoice_lots
    GROUP BY invoice_no
  )
  UPDATE public.imported_cotton_details AS imported
  SET
    planned_stock = invoice_summary.planned_stock,
    issue_to_unit = invoice_summary.issue_to_unit,
    product = invoice_summary.product,
    updated_at = now()
  FROM invoice_summary
  WHERE BTRIM(imported.invoice_no) = invoice_summary.invoice_no;
  GET DIAGNOSTICS imported_cotton_rows_updated = ROW_COUNT;

  RETURN jsonb_build_object(
    'supplier_rows_updated', supplier_rows_updated,
    'imported_cotton_rows_updated', imported_cotton_rows_updated
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_supplier_hvi_lot_planning(text, text, numeric, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.update_supplier_hvi_lot_planning(text, text, numeric, text, text) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_supplier_hvi_lot_planning(text, text, numeric, text, text) TO anon, authenticated, service_role;
