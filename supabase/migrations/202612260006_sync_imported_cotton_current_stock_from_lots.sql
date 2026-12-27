CREATE OR REPLACE FUNCTION public.set_imported_cotton_details_status()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  calculated_balance numeric;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.date_of_arrival IS NULL THEN
    NEW.status := 'upcoming';
    NEW.balance := NULL;
  ELSIF TG_OP = 'UPDATE'
    AND OLD.status = 'upcoming'
    AND NEW.date_of_arrival IS NULL THEN
    NEW.status := 'upcoming';
    NEW.balance := NULL;
  ELSIF NEW.original_stock IS NULL
    AND NEW.current_stock IS NULL
    AND NEW.planned_stock IS NULL THEN
    NEW.status := 'unused';
  ELSIF NEW.current_stock IS NOT NULL AND NEW.current_stock = 0 THEN
    NEW.status := 'used';
  ELSE
    calculated_balance := COALESCE(NEW.original_stock, 0) - COALESCE(NEW.planned_stock, 0);
    IF NEW.original_stock IS NOT NULL
      AND NEW.current_stock IS NOT NULL
      AND NEW.original_stock = NEW.current_stock
      AND NEW.current_stock = calculated_balance THEN
      NEW.status := 'unused';
    ELSIF NEW.current_stock IS NOT NULL
      AND calculated_balance <> 0
      AND NEW.current_stock <> 0
      AND NEW.current_stock = calculated_balance THEN
      NEW.status := 'remaining';
    ELSE
      NEW.status := 'running';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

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

  UPDATE public.imported_cotton_details AS imported
  SET current_stock = COALESCE((
    SELECT SUM(COALESCE(stock.no_of_elements, 0))
    FROM public.lot_now_current_stock AS stock
    WHERE NULLIF(BTRIM(stock.lot_no), '') IS NOT NULL
      AND NULLIF(BTRIM(stock.lot_no), '') = NULLIF(BTRIM(imported.lot_now), '')
  ), 0);

  RETURN inserted_count;
END;
$$;
