CREATE OR REPLACE FUNCTION public.update_indian_cotton_original_stock(
  p_bargain_numbers text[],
  p_original_stock numeric
)
RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_results_count integer;
  v_arrival_count integer;
  v_result_bargain_no text;
  v_arrival_bargain_no text;
  v_updated_rows integer;
BEGIN
  IF p_bargain_numbers IS NULL OR cardinality(p_bargain_numbers) = 0 THEN
    RETURN jsonb_build_object(
      'success', false,
      'status', 400,
      'error', 'A bargain number is required.'
    );
  END IF;

  IF p_original_stock IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'status', 400,
      'error', 'Original Stock must be a valid number.'
    );
  END IF;

  SELECT count(*), min("BARGAINNO")
  INTO v_results_count, v_result_bargain_no
  FROM public.indian_cotton_results
  WHERE "BARGAINNO" = ANY(p_bargain_numbers);

  IF v_results_count = 0 THEN
    RETURN jsonb_build_object(
      'success', false,
      'status', 404,
      'error', 'BARGAINNO was not found in Indian Cotton Results.'
    );
  END IF;
  IF v_results_count > 1 THEN
    RETURN jsonb_build_object(
      'success', false,
      'status', 409,
      'error', 'Multiple Indian Cotton Results rows use this BARGAINNO.'
    );
  END IF;

  SELECT count(*), min("BARGAINNO")
  INTO v_arrival_count, v_arrival_bargain_no
  FROM public.cotton_arrival
  WHERE "BARGAINNO" = ANY(p_bargain_numbers);

  IF v_arrival_count = 0 THEN
    RETURN jsonb_build_object(
      'success', false,
      'status', 404,
      'error', 'No matching Cotton Arrival row was found; neither table was updated.'
    );
  END IF;
  IF v_arrival_count > 1 THEN
    RETURN jsonb_build_object(
      'success', false,
      'status', 409,
      'error', 'Multiple Cotton Arrival rows use this BARGAINNO; neither table was updated.'
    );
  END IF;

  UPDATE public.indian_cotton_results
  SET "Original Stock" = p_original_stock
  WHERE "BARGAINNO" = v_result_bargain_no;
  GET DIAGNOSTICS v_updated_rows = ROW_COUNT;
  IF v_updated_rows <> 1 THEN
    RAISE EXCEPTION 'Indian Cotton Results changed before Original Stock could be updated.';
  END IF;

  UPDATE public.cotton_arrival
  SET "Original Stock" = p_original_stock
  WHERE "BARGAINNO" = v_arrival_bargain_no;
  GET DIAGNOSTICS v_updated_rows = ROW_COUNT;
  IF v_updated_rows <> 1 THEN
    RAISE EXCEPTION 'Cotton Arrival changed before Original Stock could be updated.';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'resultBargainNo', v_result_bargain_no,
    'arrivalBargainNo', v_arrival_bargain_no,
    'originalStock', p_original_stock
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_indian_cotton_original_stock(text[], numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.update_indian_cotton_original_stock(text[], numeric) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_indian_cotton_original_stock(text[], numeric) TO anon, authenticated, service_role;
