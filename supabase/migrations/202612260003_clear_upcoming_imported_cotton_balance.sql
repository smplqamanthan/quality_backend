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
