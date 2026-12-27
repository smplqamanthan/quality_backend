CREATE OR REPLACE FUNCTION public.get_lot_now_current_stock_records()
RETURNS SETOF public.lot_now_current_stock
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT *
  FROM public.lot_now_current_stock;
$$;

REVOKE ALL ON FUNCTION public.get_lot_now_current_stock_records() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_lot_now_current_stock_records() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_lot_now_current_stock_records() TO anon, authenticated, service_role;
