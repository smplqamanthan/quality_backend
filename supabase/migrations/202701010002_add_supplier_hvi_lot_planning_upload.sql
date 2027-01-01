CREATE OR REPLACE FUNCTION public.import_supplier_hvi_lot_planning(p_rows jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  planning_row record;
  normalized_invoice_no text;
  normalized_lot_no text;
  invoice_lot_key text;
  seen_invoice_lot_keys text[] := ARRAY[]::text[];
  seen_lot_numbers text[] := ARRAY[]::text[];
  affected_invoice_numbers text[];
  update_result integer;
  rows_updated integer := 0;
  supplier_rows_updated integer := 0;
  imported_cotton_rows_updated integer := 0;
BEGIN
  IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'At least one lot planning upload row is required.';
  END IF;
  IF jsonb_array_length(p_rows) = 0 THEN
    RAISE EXCEPTION 'At least one lot planning upload row is required.';
  END IF;

  FOR planning_row IN
    SELECT row_data.invoice_no, row_data.lot_no, row_data.planned_stock
    FROM jsonb_to_recordset(p_rows) AS row_data(
      invoice_no text,
      lot_no text,
      planned_stock numeric
    )
  LOOP
    normalized_invoice_no := BTRIM(COALESCE(planning_row.invoice_no, ''));
    normalized_lot_no := BTRIM(COALESCE(planning_row.lot_no, ''));
    IF normalized_invoice_no = '' THEN
      RAISE EXCEPTION 'Invoice number is required.';
    END IF;
    IF normalized_lot_no = '' THEN
      RAISE EXCEPTION 'Lot number is required.';
    END IF;
    IF planning_row.planned_stock IS NULL OR planning_row.planned_stock < 0 THEN
      RAISE EXCEPTION 'Planned stock for lot % must be a non-negative number.', normalized_lot_no;
    END IF;

    invoice_lot_key := jsonb_build_array(normalized_invoice_no, normalized_lot_no)::text;
    IF invoice_lot_key = ANY(seen_invoice_lot_keys) THEN
      RAISE EXCEPTION 'Lot % appears more than once for invoice %.', normalized_lot_no, normalized_invoice_no;
    END IF;
    seen_invoice_lot_keys := array_append(seen_invoice_lot_keys, invoice_lot_key);
    seen_lot_numbers := array_append(seen_lot_numbers, normalized_lot_no);
    rows_updated := rows_updated + 1;
  END LOOP;

  PERFORM pg_advisory_xact_lock(hashtextextended('supplier_hvi_results_imported_cotton_sync', 0));

  FOR planning_row IN
    SELECT row_data.invoice_no, row_data.lot_no, row_data.planned_stock,
      row_data.issue_to_unit, row_data.product
    FROM jsonb_to_recordset(p_rows) AS row_data(
      invoice_no text,
      lot_no text,
      planned_stock numeric,
      issue_to_unit text,
      product text
    )
  LOOP
    normalized_invoice_no := BTRIM(planning_row.invoice_no);
    normalized_lot_no := BTRIM(planning_row.lot_no);

    UPDATE public.supplier_hvi_results AS hvi
    SET
      planned_stock = COALESCE(hvi.planned_stock, 0) + planning_row.planned_stock,
      issue_to_unit = NULLIF(CONCAT_WS(
        ' & ',
        NULLIF(BTRIM(hvi.issue_to_unit), ''),
        NULLIF(BTRIM(planning_row.issue_to_unit), '')
      ), ''),
      product = NULLIF(CONCAT_WS(
        ' & ',
        NULLIF(BTRIM(hvi.product), ''),
        NULLIF(BTRIM(planning_row.product), '')
      ), '')
    WHERE BTRIM(hvi.lot_no) = normalized_lot_no
      AND EXISTS (
        SELECT 1
        FROM regexp_split_to_table(COALESCE(hvi."invoice no", ''), ',') AS invoice_part(invoice_no)
        WHERE BTRIM(invoice_part.invoice_no) = normalized_invoice_no
      );
    GET DIAGNOSTICS update_result = ROW_COUNT;

    IF update_result = 0 THEN
      RAISE EXCEPTION 'Lot % was not found for invoice %.', normalized_lot_no, normalized_invoice_no;
    END IF;
    supplier_rows_updated := supplier_rows_updated + update_result;
  END LOOP;

  SELECT ARRAY_AGG(DISTINCT BTRIM(invoice_part.invoice_no))
  INTO affected_invoice_numbers
  FROM public.supplier_hvi_results AS hvi
  CROSS JOIN LATERAL regexp_split_to_table(COALESCE(hvi."invoice no", ''), ',') AS invoice_part(invoice_no)
  WHERE BTRIM(hvi.lot_no) = ANY(seen_lot_numbers)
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
    'rows_updated', rows_updated,
    'supplier_rows_updated', supplier_rows_updated,
    'imported_cotton_rows_updated', imported_cotton_rows_updated
  );
END;
$$;

REVOKE ALL ON FUNCTION public.import_supplier_hvi_lot_planning(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.import_supplier_hvi_lot_planning(jsonb) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.import_supplier_hvi_lot_planning(jsonb) TO anon, authenticated, service_role;
