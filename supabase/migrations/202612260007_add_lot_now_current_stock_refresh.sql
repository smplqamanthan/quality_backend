CREATE OR REPLACE FUNCTION public.sync_imported_cotton_current_stock_from_lots()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  updated_count integer;
BEGIN
  UPDATE public.imported_cotton_details AS imported
  SET current_stock = COALESCE((
    SELECT SUM(COALESCE(stock.no_of_elements, 0))
    FROM public.lot_now_current_stock AS stock
    WHERE NULLIF(BTRIM(stock.lot_no), '') IS NOT NULL
      AND NULLIF(BTRIM(stock.lot_no), '') = NULLIF(BTRIM(imported.lot_now), '')
  ), 0)
  WHERE true;

  GET DIAGNOSTICS updated_count = ROW_COUNT;
  RETURN updated_count;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_imported_cotton_current_stock_from_lots() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sync_imported_cotton_current_stock_from_lots() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_imported_cotton_current_stock_from_lots() TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.replace_lot_now_current_stock(p_rows jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  inserted_count integer;
BEGIN
  IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'At least one lot now current stock row is required.';
  END IF;
  IF jsonb_array_length(p_rows) = 0 THEN
    RAISE EXCEPTION 'At least one lot now current stock row is required.';
  END IF;

  TRUNCATE TABLE public.lot_now_current_stock;

  INSERT INTO public.lot_now_current_stock (
    warehouse,
    godown_no,
    location_no,
    item_type,
    article,
    typr_i,
    typr_ii,
    lot_no,
    gross_wt,
    net_wt,
    no_of_elements,
    rate,
    value,
    avg_weight,
    as_on_date
  )
  SELECT
    row_data.warehouse,
    row_data.godown_no,
    row_data.location_no,
    row_data.item_type,
    row_data.article,
    row_data.typr_i,
    row_data.typr_ii,
    row_data.lot_no,
    row_data.gross_wt,
    row_data.net_wt,
    row_data.no_of_elements,
    row_data.rate,
    row_data.value,
    row_data.avg_weight,
    COALESCE(row_data.as_on_date, CURRENT_DATE)
  FROM jsonb_to_recordset(p_rows) AS row_data(
    warehouse text,
    godown_no text,
    location_no text,
    item_type text,
    article text,
    typr_i text,
    typr_ii text,
    lot_no text,
    gross_wt numeric,
    net_wt numeric,
    no_of_elements integer,
    rate numeric,
    value numeric,
    avg_weight numeric,
    as_on_date date
  );

  GET DIAGNOSTICS inserted_count = ROW_COUNT;
  PERFORM public.sync_imported_cotton_current_stock_from_lots();
  RETURN inserted_count;
END;
$$;

REVOKE ALL ON FUNCTION public.replace_lot_now_current_stock(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.replace_lot_now_current_stock(jsonb) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replace_lot_now_current_stock(jsonb) TO anon, authenticated, service_role;
