-- account_gain_gone_look_2026_12_03.sql — the account's look at a gain that's gone (expert review 1.11-4).
--
-- STATUS: run 2026-12-03 after #1198's production deploy: 1 Account row (34f5c589…), 10 → 11 triggers, the look's id 5f439ee2-6677-432a-9b8e-0214982fd683.
-- Operator-run, AFTER the PR that adds the % move's "read at the high since we bought"
-- setting (`settings.at = "peak"`) and "below our entry" on the price measure is deployed. Before that deploy the
-- check drops the `at` setting and can't read "below our entry", so the rule would never fire, and a Settings save
-- would refuse it.
--
-- "Review if above 10% from our entry · at the high since we bought and below our entry": a holding that was up
-- 10% or more since we bought and is now under what we paid. Send to Agent. The account's other looks from
-- 1.11-1 to 1.11-3, 1.12-4 and 1.12-5 were written on 2026-12-03 (the trail at 15%, the big days at 4% on twice
-- normal volume, 5% under the buy, the fast fall).
--
-- Guarded: it appends only when the account has no rule in that slot, so a second run is a no-op. Run the SELECT
-- first: it should show 10 triggers and none with "at": "peak".

-- SELECT jsonb_array_length(triggers), triggers::text LIKE '%"at": "peak"%' FROM "Account" WHERE id = '34f5c589-e216-4afe-9ee8-613c13f300e7';

UPDATE "Account"
SET triggers = triggers || jsonb_build_array(jsonb_build_object(
  'id', gen_random_uuid()::text,
  'action', 'REVIEW',
  'source', 'PRINCIPAL',
  'fireMode', 'ASK_NOW',
  'predicate', jsonb_build_object(
    'match', 'all',
    'conditions', jsonb_build_array(
      jsonb_build_object('watch', 'move', 'is', 'above', 'value', 10, 'variable', 'entry', 'settings', jsonb_build_object('at', 'peak')),
      jsonb_build_object('watch', 'price', 'is', 'below', 'variable', 'entry')
    )
  ),
  'rationale', 'Was up 10% or more since we bought and is now under what we paid: the gain is gone.'
))
WHERE id = '34f5c589-e216-4afe-9ee8-613c13f300e7'
  AND NOT (triggers @> '[{"predicate": {"conditions": [{"settings": {"at": "peak"}}]}}]'::jsonb);
