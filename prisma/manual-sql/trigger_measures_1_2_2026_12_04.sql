-- trigger_measures_1_2_2026_12_04.sql — stored triggers after the trigger-measure changes (expert review 1.2, gap g-session-counts).
--
-- STATUS: not yet run. Operator-run, AFTER the PR that deletes the RSI and earnings-result measures and counts
-- days after the buy in trading sessions is deployed. Before that deploy the check still counts calendar days.
--
-- Two changes to every stored trigger list (Thesis, AgentConfig, Account):
--   1. A trigger that watches RSI or an earnings result (`watch: "rsi"` / `"surprise"`), alone or inside an "and",
--      is removed. Once deployed, nothing reads either measure: such a trigger reads as "a removed condition".
--   2. "N days after the buy" (`watch: "from_date", is: "after", variable: "buy"`) becomes the trading days it
--      meant: 60 → 42, else N × 5 / 7 rounded (28 → 20, 14 → 10, 7 → 5), never under 1. Inside an "and" too.
--      Its fire state is kept: the look means the same day it meant before.
--
-- Dry run 2026-12-04 (production; the functions below, then SELECTs only, then ROLLBACK):
--   (1) 184 triggers removed, all on Thesis rows: 180 on RETIRED theses, 4 on PASSED ones (57 tickers).
--       None on a WATCHING or HOLDING thesis, an analyst or the account.
--   (2) 7 "days after the buy" converted, all on Thesis rows: 60 → 42 on 4 HOLDING, 1 WATCHING and 1 RETIRED;
--       7 → 5 on 1 HOLDING. None inside an "and"; none on an analyst or the account.
--   102 Thesis rows change; no AgentConfig or Account row does.
-- To repeat it: run the four CREATE FUNCTION statements inside BEGIN, then
--   SELECT count(*) FROM "Thesis", jsonb_array_elements(triggers) e WHERE pg_temp.retired(e->'predicate');
--   SELECT count(*) FROM "Thesis" WHERE jsonb_typeof(triggers) = 'array' AND triggers <> pg_temp.list(triggers);
-- (and the same for "AgentConfig" and "Account"), then ROLLBACK.
--
-- Idempotent for (1). (2) is NOT idempotent: a second run would shrink the converted counts again. Run it once,
-- in one transaction.

BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.retired(p jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(p->>'watch' IN ('rsi', 'surprise'), false)
      OR jsonb_path_exists(p, '$.conditions[*] ? (@.watch == "rsi" || @.watch == "surprise")')
$$;

CREATE OR REPLACE FUNCTION pg_temp.sessions(c jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN c->>'watch' = 'from_date' AND c->>'is' = 'after' AND c->>'variable' = 'buy' AND jsonb_typeof(c->'value') = 'number'
    THEN jsonb_set(c, '{value}', to_jsonb(CASE WHEN (c->>'value')::numeric = 60 THEN 42 ELSE greatest(1, round((c->>'value')::numeric * 5 / 7))::int END))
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

COMMIT;
