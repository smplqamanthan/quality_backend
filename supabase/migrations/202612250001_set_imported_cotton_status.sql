ALTER TABLE public.imported_cotton_details
  ADD COLUMN IF NOT EXISTS status text;

CREATE OR REPLACE FUNCTION public.set_imported_cotton_details_status()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  calculated_balance numeric;
BEGIN
  IF NEW.original_stock IS NULL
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

DROP TRIGGER IF EXISTS imported_cotton_details_set_status ON public.imported_cotton_details;
CREATE TRIGGER imported_cotton_details_set_status
BEFORE INSERT OR UPDATE ON public.imported_cotton_details
FOR EACH ROW
EXECUTE FUNCTION public.set_imported_cotton_details_status();

UPDATE public.imported_cotton_details
SET status = status;
