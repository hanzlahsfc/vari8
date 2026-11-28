-- W2-G12 (audit row G12, FULL-PACKAGE-2): client_setup_pin.snapshot -
-- the whole-template clone the client app calls `assignment.snapshot`.
-- Seeded on assign and re-seeded on supersede from the new pin's own
-- pinned version by lib/coaching/client-setup-snapshot.ts. Existing rows
-- are backfilled here with the same version-derived snapshot built from
-- the pinned version's definition plus the template row; a bare copy of
-- `definition` would be wrong because definition lacks the Template
-- shape.
--
-- Malformation semantics of this backfill: structurally broken pinned
-- versions fail LOUD and abort the deploy - a non-array `sections` or
-- `items`, or a non-integer `order`/`required`, raises a cast or
-- jsonb_array_elements error. Only leaf fields tolerate absence: a
-- missing parameter, label, or options list becomes a JSON null or empty
-- string (the service-side seed rejects those same inputs outright).
-- Versions written by publish always carry string labels and integer
-- orders, so publish-shaped rows map exactly; the drift only reaches
-- hand-made fixture definitions, which the runtime normaliser still
-- rejects on any later read path.

ALTER TABLE "public"."client_setup_pin"
    ADD COLUMN "snapshot" jsonb DEFAULT NULL;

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
