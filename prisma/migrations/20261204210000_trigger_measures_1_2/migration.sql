-- Stored triggers after the trigger-measure changes (expert review 1.2, gap g-session-counts).
-- Applied with the deploy (`prisma migrate deploy`, production builds), before the new code serves.
--
-- 1. A trigger that watches RSI or an earnings result (`watch: "rsi"` / `"surprise"`), alone or inside an
--    "and", is removed: the new code reads neither measure.
-- 2. "N days after the buy" (`watch: "from_date", is: "after", variable: "buy"`) becomes the trading days the
--    old playbooks meant, and only those four calendar counts: 60 -> 42, 28 -> 20, 14 -> 10, 7 -> 5. Inside an
--    "and" too; fire state kept. The new code writes 42, 20, 10 and 5, none of which is converted, so a second
--    run changes nothing (checked in the dry run below), and a fill after the deploy is never shrunk.
--
-- Dry run 2026-12-04 (production; these statements, then counts, then ROLLBACK):
--   (1) 184 triggers removed, all on Thesis rows: 180 on RETIRED theses, 4 on PASSED ones (57 tickers).
--   (2) 7 converted, all on Thesis rows: 60 -> 42 on 4 HOLDING, 1 WATCHING, 1 RETIRED; 7 -> 5 on 1 HOLDING.
--   102 Thesis rows change; no AgentConfig or Account row. A second pass in the same transaction: 0 rows.
--   No "days after the buy" holds any other count, so none is left in calendar days.

CREATE OR REPLACE FUNCTION pg_temp.retired(p jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(p->>'watch' IN ('rsi', 'surprise'), false)
      OR jsonb_path_exists(p, '$.conditions[*] ? (@.watch == "rsi" || @.watch == "surprise")')
$$;

CREATE OR REPLACE FUNCTION pg_temp.sessions(c jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN c->>'watch' = 'from_date' AND c->>'is' = 'after' AND c->>'variable' = 'buy' AND jsonb_typeof(c->'value') = 'number'
         AND (c->>'value')::numeric IN (60, 28, 14, 7)
    THEN jsonb_set(c, '{value}', to_jsonb(CASE (c->>'value')::numeric WHEN 60 THEN 42 WHEN 28 THEN 20 WHEN 14 THEN 10 ELSE 5 END))
    ELSE c
  END
$$;

CREATE OR REPLACE FUNCTION pg_temp.predicate(p jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN jsonb_typeof(p->'conditions') = 'array'
    THEN jsonb_set(p, '{conditions}', (SELECT jsonb_agg(pg_temp.sessions(c) ORDER BY n) FROM jsonb_array_elements(p->'conditions') WITH ORDINALITY AS y(c, n)))
    ELSE pg_temp.sessions(p)
  END
$$;

CREATE OR REPLACE FUNCTION pg_temp.list(t jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(
    jsonb_agg(CASE WHEN e ? 'predicate' THEN jsonb_set(e, '{predicate}', pg_temp.predicate(e->'predicate')) ELSE e END ORDER BY n)
      FILTER (WHERE NOT pg_temp.retired(e->'predicate')),
    '[]'::jsonb)
  FROM jsonb_array_elements(t) WITH ORDINALITY AS x(e, n)
$$;

-- Only rows that change.
UPDATE "Thesis" SET triggers = pg_temp.list(triggers)
WHERE jsonb_typeof(triggers) = 'array' AND triggers <> pg_temp.list(triggers);

UPDATE "AgentConfig" SET triggers = pg_temp.list(triggers)
WHERE jsonb_typeof(triggers) = 'array' AND triggers <> pg_temp.list(triggers);

UPDATE "Account" SET triggers = pg_temp.list(triggers)
WHERE jsonb_typeof(triggers) = 'array' AND triggers <> pg_temp.list(triggers);
