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
