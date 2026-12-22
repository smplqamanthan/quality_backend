CREATE OR REPLACE FUNCTION public.fill_indian_cotton_result_suppliers(p_updates jsonb)
RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_update jsonb;
  v_bargain_no text;
  v_supplier text;
  v_updated_rows integer;
  v_matching_rows integer;
  v_blank_rows integer;
  v_updated_bargains integer := 0;
  v_already_filled_bargains integer := 0;
BEGIN
  IF p_updates IS NULL OR jsonb_typeof(p_updates) <> 'array' THEN
    RAISE EXCEPTION 'Supplier updates must be a JSON array.';
  END IF;
  IF jsonb_array_length(p_updates) = 0 THEN
    RAISE EXCEPTION 'At least one supplier update is required.';
  END IF;

  FOR v_update IN SELECT value FROM jsonb_array_elements(p_updates)
  LOOP
    v_bargain_no := NULLIF(BTRIM(v_update->>'bargainNo'), '');
    v_supplier := NULLIF(BTRIM(v_update->>'supplier'), '');
    IF v_bargain_no IS NULL OR v_supplier IS NULL THEN
      RAISE EXCEPTION 'Each supplier update must include a bargain number and supplier.';
    END IF;

    UPDATE public.indian_cotton_results
    SET "Supplier" = v_supplier
    WHERE "BARGAINNO" = v_bargain_no
      AND ("Supplier" IS NULL OR BTRIM("Supplier") = '');
    GET DIAGNOSTICS v_updated_rows = ROW_COUNT;

    IF v_updated_rows > 1 THEN
      RAISE EXCEPTION 'Multiple Indian Cotton Results rows use BARGAINNO %.', v_bargain_no;
    ELSIF v_updated_rows = 1 THEN
      v_updated_bargains := v_updated_bargains + 1;
    ELSE
      SELECT COUNT(*)
      INTO v_matching_rows
      FROM public.indian_cotton_results
      WHERE "BARGAINNO" = v_bargain_no;

      IF v_matching_rows = 0 THEN
        RAISE EXCEPTION 'BARGAINNO % was not found in Indian Cotton Results.', v_bargain_no;
      ELSIF v_matching_rows > 1 THEN
        RAISE EXCEPTION 'Multiple Indian Cotton Results rows use BARGAINNO %.', v_bargain_no;
      END IF;

      SELECT COUNT(*)
      INTO v_blank_rows
      FROM public.indian_cotton_results
      WHERE "BARGAINNO" = v_bargain_no
        AND ("Supplier" IS NULL OR BTRIM("Supplier") = '');
      IF v_blank_rows > 0 THEN
        RAISE EXCEPTION 'Could not fill the blank Supplier value for BARGAINNO %.', v_bargain_no;
      END IF;

      v_already_filled_bargains := v_already_filled_bargains + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'updatedBargains', v_updated_bargains,
    'alreadyFilledBargains', v_already_filled_bargains
  );
END;
$$;

REVOKE ALL ON FUNCTION public.fill_indian_cotton_result_suppliers(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.fill_indian_cotton_result_suppliers(jsonb) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fill_indian_cotton_result_suppliers(jsonb) TO anon, authenticated, service_role;
