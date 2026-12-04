-- The account's third market trigger (expert review 1.10-5, the owner's yes
-- on Dec 4): the S&P's first close back over its 20-day average after closing 8% or
-- more under its high runs the Portfolio Manager, told the market turned
-- (lib/agent/triggers/market-turn.ts). Read on the 4:20 PM close pass.
-- New accounts start with it beside the 2% fall and rise; every account that
-- doesn't have it gets it once.
ALTER TABLE "Account" ALTER COLUMN "marketTriggers" SET DEFAULT '[{"id":"market-fall","predicate":{"watch":"market","is":"below","value":2},"action":"RUN_PORTFOLIO_MANAGER","rationale":"A broad fall moves every holding at once, so the whole account gets a look the same day.","source":"DEFAULT"},{"id":"market-rise","predicate":{"watch":"market","is":"above","value":2},"action":"RUN_PORTFOLIO_MANAGER","rationale":"A broad rise sets off buys on several stocks at once, so the whole account gets a look the same day.","source":"DEFAULT"},{"id":"market-turn","predicate":{"watch":"market_turn","value":8},"action":"RUN_PORTFOLIO_MANAGER","rationale":"Traders buy the turn, not the fall: the first close back over the 20-day after a fall is when the account decides how much to put back to work.","source":"DEFAULT"}]';

UPDATE "Account"
SET "marketTriggers" = "marketTriggers" || '[{"id":"market-turn","predicate":{"watch":"market_turn","value":8},"action":"RUN_PORTFOLIO_MANAGER","rationale":"Traders buy the turn, not the fall: the first close back over the 20-day after a fall is when the account decides how much to put back to work.","source":"DEFAULT"}]'::jsonb
WHERE jsonb_typeof("marketTriggers") = 'array'
  AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements("marketTriggers") e WHERE e->>'id' = 'market-turn');
