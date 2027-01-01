CREATE OR REPLACE FUNCTION public.apply_indian_cotton_moisture(p_records jsonb)
RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_record jsonb;
  v_bargain_no text;
  v_lot_no text;
  v_candidates text[];
  v_match_count integer;
  v_result_bargain_no text;
  v_existing_mc text;
  v_existing_lot_no text;
  v_mc numeric;
  v_updated_rows integer;
  v_status text;
  v_results jsonb := '[]'::jsonb;
BEGIN
  IF p_records IS NULL
    OR jsonb_typeof(p_records) <> 'array'
    OR jsonb_array_length(p_records) = 0
    OR jsonb_array_length(p_records) > 500 THEN
    RAISE EXCEPTION 'Provide between 1 and 500 moisture rows.';
  END IF;

  FOR v_record IN SELECT value FROM jsonb_array_elements(p_records)
  LOOP
    v_bargain_no := upper(btrim(v_record->>'bargainNo'));
    v_lot_no := nullif(upper(btrim(v_record->>'lotNo')), '');
    v_mc := (v_record->>'mc')::numeric;
    IF v_bargain_no IS NULL
      OR v_mc IS NULL
      OR v_bargain_no !~ '^[A-Z0-9][A-Z0-9/-]{3,49}$'
      OR (v_lot_no IS NOT NULL AND v_lot_no !~ '^[A-Z0-9][A-Z0-9/-]{0,49}$')
      OR v_mc < 0
      OR v_mc > 100 THEN
      RAISE EXCEPTION 'A moisture row contains an invalid bargain number, lot number, or MIC%% value.';
    END IF;
    IF left(v_bargain_no, 1) = '0' THEN
      v_candidates := ARRAY[v_bargain_no, substring(v_bargain_no FROM 2)];
    ELSE
      v_candidates := ARRAY[v_bargain_no, '0' || v_bargain_no];
    END IF;

    SELECT count(*), min("BARGAINNO")
    INTO v_match_count, v_result_bargain_no
    FROM public.indian_cotton_results
    WHERE upper("BARGAINNO") = ANY(v_candidates);

    IF v_match_count = 0 THEN
      v_status := 'not_found';
    ELSIF v_match_count > 1 THEN
      v_status := 'duplicate';
    ELSE
      SELECT "MC"::text, "Lotno"::text
      INTO v_existing_mc, v_existing_lot_no
      FROM public.indian_cotton_results
      WHERE "BARGAINNO" = v_result_bargain_no;

      IF nullif(btrim(v_existing_mc), '') IS NOT NULL
        AND (v_lot_no IS NULL OR nullif(btrim(v_existing_lot_no), '') IS NOT NULL) THEN
        v_status := 'already_filled';
      ELSE
        UPDATE public.indian_cotton_results
        SET "MC" = CASE
              WHEN "MC" IS NULL OR btrim("MC"::text) = '' THEN v_mc
              ELSE "MC"
            END,
            "Lotno" = CASE
              WHEN v_lot_no IS NOT NULL
                AND ("Lotno" IS NULL OR btrim("Lotno"::text) = '') THEN v_lot_no
              ELSE "Lotno"
            END
        WHERE "BARGAINNO" = v_result_bargain_no
          AND (
            "MC" IS NULL
            OR btrim("MC"::text) = ''
            OR (
              v_lot_no IS NOT NULL
              AND ("Lotno" IS NULL OR btrim("Lotno"::text) = '')
            )
          );
        GET DIAGNOSTICS v_updated_rows = ROW_COUNT;
        v_status := CASE WHEN v_updated_rows = 1 THEN 'updated' ELSE 'already_filled' END;
      END IF;
    END IF;

    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'bargainNo', v_bargain_no,
      'status', v_status
    ));
  END LOOP;

  RETURN jsonb_build_object('success', true, 'results', v_results);
END;
$$;

REVOKE ALL ON FUNCTION public.apply_indian_cotton_moisture(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.apply_indian_cotton_moisture(jsonb) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_indian_cotton_moisture(jsonb) TO anon, authenticated, service_role;
