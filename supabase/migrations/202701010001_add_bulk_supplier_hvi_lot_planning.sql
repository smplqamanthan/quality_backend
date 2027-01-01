CREATE OR REPLACE FUNCTION public.update_supplier_hvi_lot_planning_bulk(
  p_invoice_no text,
  p_rows jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  planning_row record;
  normalized_invoice_no text := BTRIM(COALESCE(p_invoice_no, ''));
  normalized_lot_no text;
  seen_lot_numbers text[] := ARRAY[]::text[];
  update_result jsonb;
  lots_updated integer := 0;
  supplier_rows_updated integer := 0;
  imported_cotton_rows_updated integer := 0;
BEGIN
  IF normalized_invoice_no = '' THEN
    RAISE EXCEPTION 'Invoice number is required.';
  END IF;
  IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'At least one lot planning row is required.';
  END IF;
  IF jsonb_array_length(p_rows) = 0 THEN
    RAISE EXCEPTION 'At least one lot planning row is required.';
  END IF;

  FOR planning_row IN
    SELECT row_data.lot_no, row_data.planned_stock, row_data.issue_to_unit, row_data.product
    FROM jsonb_to_recordset(p_rows) AS row_data(
      lot_no text,
      planned_stock numeric,
      issue_to_unit text,
      product text
    )
  LOOP
    normalized_lot_no := BTRIM(COALESCE(planning_row.lot_no, ''));
    IF normalized_lot_no = '' THEN
      RAISE EXCEPTION 'Lot number is required.';
    END IF;
    IF normalized_lot_no = ANY(seen_lot_numbers) THEN
      RAISE EXCEPTION 'Lot % appears more than once.', normalized_lot_no;
    END IF;
    IF planning_row.planned_stock IS NULL OR planning_row.planned_stock < 0 THEN
      RAISE EXCEPTION 'Planned stock for lot % must be a non-negative number.', normalized_lot_no;
    END IF;
    seen_lot_numbers := array_append(seen_lot_numbers, normalized_lot_no);
    lots_updated := lots_updated + 1;
  END LOOP;

  PERFORM pg_advisory_xact_lock(hashtextextended('supplier_hvi_results_imported_cotton_sync', 0));

  FOR planning_row IN
    SELECT row_data.lot_no, row_data.planned_stock, row_data.issue_to_unit, row_data.product
    FROM jsonb_to_recordset(p_rows) AS row_data(
      lot_no text,
      planned_stock numeric,
      issue_to_unit text,
      product text
    )
  LOOP
    update_result := public.update_supplier_hvi_lot_planning(
      normalized_invoice_no,
      planning_row.lot_no,
      planning_row.planned_stock,
      planning_row.issue_to_unit,
      planning_row.product
    );
    supplier_rows_updated := supplier_rows_updated + (update_result->>'supplier_rows_updated')::integer;
    imported_cotton_rows_updated := imported_cotton_rows_updated
      + (update_result->>'imported_cotton_rows_updated')::integer;
  END LOOP;

  RETURN jsonb_build_object(
    'lots_updated', lots_updated,
    'supplier_rows_updated', supplier_rows_updated,
    'imported_cotton_rows_updated', imported_cotton_rows_updated
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_supplier_hvi_lot_planning_bulk(text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.update_supplier_hvi_lot_planning_bulk(text, jsonb) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_supplier_hvi_lot_planning_bulk(text, jsonb) TO anon, authenticated, service_role;
