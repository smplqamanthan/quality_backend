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
  RETURN inserted_count;
END;
$$;
