-- W2-G12 (audit row G12, FULL-PACKAGE-2): client_setup_pin.snapshot -
-- the whole-template clone the client app calls `assignment.snapshot`.
-- Seeded on assign and re-seeded on supersede from the new pin's own
-- pinned version by lib/coaching/client-setup-snapshot.ts. Existing rows
-- are backfilled here with the same version-derived snapshot built from
-- the pinned version's definition plus the template row; a bare copy of
-- `definition` would be wrong because definition lacks the Template
-- shape.
--
-- Malformation semantics: the DO block below mirrors the service-side
-- collectDefinition rejects. Any pinned version that the seed would
-- refuse - missing or wrong-typed sections/items/order/required/kind/
-- label/options, a non-integer order, an unresolved parameterId, or an
-- extra key inside the closed root/section/item key sets - raises and
-- aborts the deploy loudly instead of silently backfilling a partial
-- snapshot. Versions written by publish always satisfy every check.

ALTER TABLE "public"."client_setup_pin"
    ADD COLUMN "snapshot" jsonb DEFAULT NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "public"."client_setup_pin" p
    JOIN "public"."coaching_template_version" v
      ON v."id" = p."template_version_id"
    WHERE
      -- Root: closed key set, title string, sections array, parameters
      -- optional object.
      jsonb_typeof(v."definition") IS DISTINCT FROM 'object'
      OR jsonb_typeof(v."definition" -> 'title') IS DISTINCT FROM 'string'
      OR jsonb_typeof(v."definition" -> 'sections')
        IS DISTINCT FROM 'array'
      OR (v."definition" ? 'parameters'
          AND jsonb_typeof(v."definition" -> 'parameters')
            IS DISTINCT FROM 'object')
      OR EXISTS (
        SELECT 1 FROM jsonb_object_keys(v."definition") k
        WHERE k NOT IN ('title', 'sections', 'parameters')
      )
      -- Every parameters entry, referenced or not, must carry a mappable
      -- kind, a string label and, when present, options as an array of
      -- {label: string} - the service validates the whole table.
      OR EXISTS (
        SELECT 1
        FROM jsonb_each(v."definition" -> 'parameters') pm
        WHERE jsonb_typeof(pm."value") IS DISTINCT FROM 'object'
          OR jsonb_typeof(pm."value" -> 'kind')
            IS DISTINCT FROM 'string'
          OR (pm."value" ->> 'kind') NOT IN (
            'MEASUREMENT', 'TIME', 'DURATION', 'RATING',
            'LOCATION_RATING', 'OPTION', 'MULTI_CHOICE', 'TEXT',
            'BLOOD_PRESSURE', 'CONTEXT'
          )
          OR jsonb_typeof(pm."value" -> 'label')
            IS DISTINCT FROM 'string'
          OR (
            pm."value" ? 'options'
            AND jsonb_typeof(pm."value" -> 'options')
              IS DISTINCT FROM 'array'
          )
          OR EXISTS (
            SELECT 1
            FROM jsonb_array_elements(pm."value" -> 'options') o
            WHERE jsonb_typeof(o."value") IS DISTINCT FROM 'object'
              OR jsonb_typeof(o."value" -> 'label')
                IS DISTINCT FROM 'string'
          )
      )
      OR EXISTS (
        SELECT 1
        FROM jsonb_array_elements(v."definition" -> 'sections') s
        WHERE jsonb_typeof(s."value") IS DISTINCT FROM 'object'
          OR jsonb_typeof(s."value" -> 'sectionId')
            IS DISTINCT FROM 'string'
          OR jsonb_typeof(s."value" -> 'order')
            IS DISTINCT FROM 'number'
          OR ((s."value" ->> 'order')::numeric % 1) <> 0
          OR jsonb_typeof(s."value" -> 'items')
            IS DISTINCT FROM 'array'
          OR EXISTS (
            SELECT 1 FROM jsonb_object_keys(s."value") k
            WHERE k NOT IN ('sectionId', 'label', 'order', 'items')
          )
          OR EXISTS (
            SELECT 1
            FROM jsonb_array_elements(s."value" -> 'items') i
            WHERE jsonb_typeof(i."value") IS DISTINCT FROM 'object'
              OR jsonb_typeof(i."value" -> 'itemId')
                IS DISTINCT FROM 'string'
              OR jsonb_typeof(i."value" -> 'parameterId')
                IS DISTINCT FROM 'string'
              OR jsonb_typeof(i."value" -> 'required')
                IS DISTINCT FROM 'boolean'
              OR jsonb_typeof(i."value" -> 'order')
                IS DISTINCT FROM 'number'
              OR ((i."value" ->> 'order')::numeric % 1) <> 0
              OR EXISTS (
                SELECT 1 FROM jsonb_object_keys(i."value") k
                WHERE k NOT IN
                  ('itemId', 'parameterKey', 'parameterId', 'required',
                   'order')
              )
              -- The referenced parameter must exist as an object with a
              -- mappable kind and a string label; options are optional
              -- but, when present, an array of {label: string}.
              OR jsonb_typeof(
                   v."definition" -> 'parameters'
                     -> (i."value" ->> 'parameterId'))
                   IS DISTINCT FROM 'object'
              OR (
                v."definition" -> 'parameters'
                  -> (i."value" ->> 'parameterId') ->> 'kind'
              ) NOT IN (
                'MEASUREMENT', 'TIME', 'DURATION', 'RATING',
                'LOCATION_RATING', 'OPTION', 'MULTI_CHOICE', 'TEXT',
                'BLOOD_PRESSURE', 'CONTEXT'
              )
              OR jsonb_typeof(
                   v."definition" -> 'parameters'
                     -> (i."value" ->> 'parameterId') -> 'label')
                   IS DISTINCT FROM 'string'
              OR (
                (v."definition" -> 'parameters'
                  -> (i."value" ->> 'parameterId')) ? 'options'
                AND jsonb_typeof(
                  v."definition" -> 'parameters'
                    -> (i."value" ->> 'parameterId') -> 'options')
                  IS DISTINCT FROM 'array'
              )
              OR EXISTS (
                SELECT 1
                FROM jsonb_array_elements(
                  v."definition" -> 'parameters'
                    -> (i."value" ->> 'parameterId') -> 'options'
                ) o
                WHERE jsonb_typeof(o."value") IS DISTINCT FROM 'object'
                  OR jsonb_typeof(o."value" -> 'label')
                    IS DISTINCT FROM 'string'
              )
          )
      )
  ) THEN
    RAISE EXCEPTION
      'w2-g12 pin snapshot backfill: a pinned template version fails the definition contract';
  END IF;

  UPDATE "public"."client_setup_pin" p
  SET "snapshot" = (
    SELECT jsonb_build_object(
      'id', p."template_id",
      'name', v."definition" ->> 'title',
      'description', t."description",
      'updated', to_char(v."published_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD'),
      'defaultVariant', 'default',
      'variants', jsonb_build_array(
        jsonb_build_object(
          'id', 'default',
          'name', v."definition" ->> 'title',
          'nutrition', 'Meal plan',
          'cycleTrackingEnabled', false,
          'views', jsonb_build_array(
            'Dashboard', 'Tracker', 'Timeline / Roadmap',
            'Nutrition', 'Training Program', 'Check-In'
          ),
          'habits', true,
          'widgets', '[]'::jsonb,
          'fields', '[]'::jsonb,
          'roadmap', '[]'::jsonb,
          'training', jsonb_build_object(
            'fields', '[]'::jsonb,
            'volume', false,
            'breakdown', '',
            'presentation', 'Table'
          ),
          'questions', COALESCE((
            SELECT jsonb_agg(q."value" ORDER BY q."sec_order", q."item_order")
            FROM (
              SELECT
                (sec."value" ->> 'order')::int AS "sec_order",
                (item."value" ->> 'order')::int AS "item_order",
                jsonb_build_object(
                  'id', item."value" ->> 'itemId',
                  'label',
                    v."definition" -> 'parameters'
                      -> (item."value" ->> 'parameterId') ->> 'label',
                  'type',
                    CASE v."definition" -> 'parameters'
                         -> (item."value" ->> 'parameterId') ->> 'kind'
                      WHEN 'MEASUREMENT' THEN 'Numeric'
                      WHEN 'TIME' THEN 'Numeric'
                      WHEN 'DURATION' THEN 'Numeric'
                      WHEN 'RATING' THEN 'Rating'
                      WHEN 'LOCATION_RATING' THEN 'Rating'
                      WHEN 'OPTION' THEN 'Choice'
                      WHEN 'MULTI_CHOICE' THEN 'Choice'
                      WHEN 'TEXT' THEN 'Long text'
                      WHEN 'BLOOD_PRESSURE' THEN 'Short text'
                      WHEN 'CONTEXT' THEN 'Short text'
                    END,
                  'required', (item."value" ->> 'required')::boolean,
                  'options', CASE
                    WHEN v."definition" -> 'parameters'
                         -> (item."value" ->> 'parameterId') ->> 'kind'
                       IN ('OPTION', 'MULTI_CHOICE')
                    THEN COALESCE((
                      SELECT string_agg(opt."value" ->> 'label', ', '
                                        ORDER BY opt."ord")
                      FROM jsonb_array_elements(
                        v."definition" -> 'parameters'
                          -> (item."value" ->> 'parameterId') -> 'options'
                      ) WITH ORDINALITY opt("value", "ord")
                    ), '')
                    ELSE ''
                  END
                ) AS "value"
              FROM jsonb_array_elements(v."definition" -> 'sections')
                   sec("value")
              CROSS JOIN LATERAL jsonb_array_elements(
                sec."value" -> 'items'
              ) item("value")
            ) q
          ), '[]'::jsonb),
          'summaries', '[]'::jsonb
        )
      )
    )
    FROM "public"."coaching_template_version" v
    JOIN "public"."coaching_template" t ON t."id" = v."template_id"
    WHERE v."id" = p."template_version_id"
  );
END $$;
