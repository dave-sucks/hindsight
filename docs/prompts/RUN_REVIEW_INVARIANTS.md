# Run review — the invariants: what broke

The upkeep half of the daily check (`EXPERT_REVIEW_ROUTINE.md`): run them every
trading day, after the day's decisions, and report only what fails. Each one is
a fact about the production database that must hold; each has a one-line "what
bad looks like". They take about two minutes through the Supabase SQL tool.
They catch *breakage*; twelve passes say nothing about whether the calls were
right. Run them even on a quiet day: breakage hid for weeks in September 2026 because nobody ran
these (FMP dead since Aug 19 with "all sources ok" in every log; every thesis
write failing for four hours with "Thesis persisted" in the log).

Substitute today's date. All times stored UTC; `- interval '4 hours'` gives ET
in summer (5 in winter).

## 1. Did the runs happen, finish, and write anything?

```sql
SELECT rr.id, rr.mode, rr.status, ac.name, (rr."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'America/New_York' AS et,
  (SELECT count(*) FROM "ThesisUpdate" tu WHERE tu."runId"=rr.id) AS audit_rows
FROM "ResearchRun" rr LEFT JOIN "AgentConfig" ac ON ac.id=rr."agentConfigId"
WHERE ((rr."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'America/New_York')::date = '<today>' ORDER BY rr."createdAt";
```
Then the morning runs: each enabled analyst runs at 10:00 on its own run days
(`runDaysOfWeek`, 1 = Monday; an empty list is every weekday;
`lib/inngest/functions/morning-research.ts`).
```sql
SELECT ac.name, ac."runDaysOfWeek",
  EXISTS (SELECT 1 FROM "ResearchRun" rr WHERE rr."agentConfigId"=ac.id AND rr.mode='MORNING_PLAN'
    AND ((rr."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'America/New_York')::date = '<today>') AS morning_run
FROM "AgentConfig" ac
WHERE ac.enabled AND (cardinality(ac."runDaysOfWeek") = 0 OR extract(isodow FROM date '<today>')::int = ANY(ac."runDaysOfWeek"))
ORDER BY ac.name;
```
Bad: on a trading day, an analyst listed with `morning_run` false, or no
MARKET_REVIEWER run (9:00, every trading day); any FAILED; a COMPLETE
THESIS_WRITER with `audit_rows = 0` (its save writes an audit row, so none
means it saved nothing). A market holiday runs nothing, and that is not a
finding. The Market Reviewer and discovery runs write notes and watches, not
audit rows: their 0 is expected.

## 2. Did any save fail on the database itself?

```sql
SELECT count(*) FROM "RunEvent" WHERE "createdAt" > '<today> 04:00:00+00'
  AND (message ILIKE '%does not exist%' OR message ILIKE '%P2022%' OR message ILIKE '%prisma%');
SELECT "createdAt", tool, "gateCode", left(detail,160) FROM "GateRejection"
  WHERE "gateCode"='__exception__' AND "createdAt" > now() - interval '3 days';
```
Bad: anything. An `__exception__` receipt is a tool that threw, not a rule that
refused.

## 3. Did the writer get data, and did it say so honestly?

```sql
SELECT rr.parameters->>'ticker' AS ticker, rr.status,
  (SELECT left(re.message,140) FROM "RunEvent" re WHERE re."runId"=rr.id AND re.title='Data pulled' LIMIT 1) AS pulled,
  (SELECT re.title FROM "RunEvent" re WHERE re."runId"=rr.id AND re.title IN ('Thesis persisted','Persist refused','Research failed') ORDER BY re."createdAt" DESC LIMIT 1) AS outcome
FROM "ResearchRun" rr WHERE rr.mode='THESIS_WRITER' AND rr."createdAt" > '<today> 04:00:00+00';
```
Bad: `pulled` naming an empty source on a US large-cap; "Thesis persisted" with
status FAILED or vice versa. Expected: "all sources returned data", or a named
empty with a reason you can explain (foreign filers have no US filings —
ASML shows `financials(empty)`).

## 4. Book shape — every held and watched name

```sql
WITH th AS (SELECT t.id, t.ticker, t.status, COALESCE(t.triggers,'[]'::jsonb) tr FROM "Thesis" t WHERE t.status IN ('HOLDING','WATCHING'))
SELECT ticker, status,
 (SELECT count(*) FROM jsonb_array_elements(tr) x WHERE x->>'action'='ENTER') AS n_buy,
 (SELECT count(*) FROM jsonb_array_elements(tr) x WHERE x->>'action'='EXIT') AS n_sell,
 (SELECT count(*) FROM jsonb_array_elements(tr) x WHERE x->>'action' IN ('ADD','TRIM')) AS n_add_trim,
 (SELECT count(*) FROM jsonb_array_elements(tr) x WHERE x->>'action'='STOP_WATCHING') AS n_stop_watching,
 (SELECT count(*) FROM jsonb_array_elements(tr) x WHERE x->'predicate'->>'watch'='repeat') AS n_clock,
 (SELECT count(DISTINCT p.id) FROM "Position" p JOIN "Order" o ON o."positionId"=p.id WHERE o."thesisId"=th.id AND p.status='OPEN') AS open_pos
FROM th ORDER BY status, ticker;
```
Bad, by column:
- WATCHING with `n_sell > 0` or `n_add_trim > 0`: a sale, add or trim on a stock we don't own. Every write refuses one (`actionProblem`, `lib/agent/triggers/condition/actions.ts`) and `watch_again` takes them off, so a stored one came around both.
- HOLDING with `n_buy > 0` or `n_stop_watching > 0`: the fill takes the buys and the Stop watching lines off (`armHeldLadderOnFill`, `lib/proposals/thesis-flips.ts`).
- HOLDING with `n_sell = 0`: no floor or sale of its own; the floor goes on at the fill. Not a finding if the stock's Activity shows the owner took it off.
- HOLDING with `open_pos = 0`, or WATCHING with `open_pos > 0`: position and thesis out of step.

Not bad: any number of buys on a watch (a stock carries as many as its
playbook and analyst write; 10 watches had two on Dec 15, 2026), a watch with
no buy (it waits on a review), a stock with no review clock (`n_clock` is for
reading, not a rule).

## 5. Positions and theses agree

A position's thesis is the one its orders name (`lib/trading/position-thesis.ts`), never a thesis on the same stock.

```sql
SELECT (SELECT count(*) FROM "Position" WHERE status='OPEN') AS open_positions,
 (SELECT count(*) FROM "Position" p WHERE p.status='OPEN' AND NOT EXISTS (SELECT 1 FROM "Order" o JOIN "Thesis" t ON t.id=o."thesisId" WHERE o."positionId"=p.id AND t.status='HOLDING')) AS pos_without_holding,
 (SELECT count(*) FROM "Thesis" t WHERE t.status='HOLDING' AND NOT EXISTS (SELECT 1 FROM "Order" o JOIN "Position" p ON p.id=o."positionId" WHERE o."thesisId"=t.id AND p.status='OPEN')) AS holding_without_pos;
```
Bad: either count above zero.

## 6. What fired, and did it fire the right way?

```sql
SELECT t.ticker, t.status, (tu."timestamp" - interval '4 hours')::date AS day, count(*) AS n, string_agg(DISTINCT left(tu.summary,60), ' | ')
FROM "ThesisUpdate" tu JOIN "Thesis" t ON t.id=tu."thesisId"
WHERE tu.type::text='TRIGGER_FIRED' AND tu."timestamp" > now() - interval '7 days'
GROUP BY 1,2,3 ORDER BY 3 DESC, n DESC;
```
Bad: the same buy trigger firing on consecutive days while the price sits past
its level (buys fire on the crossing only); a "scale in" on a WATCHING row; two
runs spawned for one stock in the same minute for the same action.

## 7. Refusals — what the rules stopped, and whether the agent then did something sensible

```sql
SELECT g."createdAt" - interval '4 hours' AS et, g.tool, g."gateCode", g.ticker, ac.name, left(coalesce(g.detail,g.summary),200)
FROM "GateRejection" g LEFT JOIN "AgentConfig" ac ON ac.id=g."analystId"
WHERE g."createdAt" > '<today> 04:00:00+00' ORDER BY g."createdAt";
```
Then read the next ThesisUpdate on the same stock. Bad: the agent archived the
name, or moved a different number, to get past the rule (the "move the bar"
shape). Good: it fixed the level, took the buy off, or left it and said why.

## 8. Money paid for research that was thrown away

```sql
SELECT t.ticker, tu.type, tu."timestamp" - interval '4 hours' AS et, left(tu.summary,90)
FROM "ThesisUpdate" tu JOIN "Thesis" t ON t.id=tu."thesisId"
WHERE tu."timestamp" > '<today> 04:00:00+00' AND t.ticker IN (
  SELECT DISTINCT t2.ticker FROM "ThesisUpdate" u2 JOIN "Thesis" t2 ON t2.id=u2."thesisId"
  WHERE u2.type::text='STATUS_CHANGED' AND u2."timestamp" > '<today> 04:00:00+00')
ORDER BY t.ticker, tu."timestamp";
```
Bad: a writer refresh landing and the same stock being RETIRED minutes later
(TOST 2026-09-09: researched 08:09:35, archived 08:09:48).

## 9. Orders and proposals

```sql
SELECT symbol, side, intent, status, ("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'America/New_York' AS et,
  left(coalesce("rejectionMessage", "withdrawnReason"),100) AS ended, left(rationale,100)
FROM "Order" WHERE (("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'America/New_York')::date = '<today>' ORDER BY "createdAt";
SELECT symbol, environment, count(*) AS waiting
FROM "Order" WHERE status='AWAITING_APPROVAL' AND ("expiresAt" IS NULL OR "expiresAt" > now())
GROUP BY 1,2 HAVING count(*) > 1;
```
Proposals waiting for the owner (AWAITING_APPROVAL) are the app working: not a
finding. Bad: any row from the second query (one trade per stock waits for the
owner, `lib/proposals/one-card.ts`); a REJECTED order (the broker said no:
read `rejectionMessage`); two orders for one stock seconds apart (a double
spawn).

## 10. Discovery actually runs

```sql
SELECT count(*) FILTER (WHERE "createdAt" > now() - interval '14 days') AS last_2w, max("createdAt") AS last_ever
FROM "ResearchRun" WHERE mode='DISCOVERY';
```
Bad: `last_2w = 0` after a Sunday. (Zero since 2026-05-31 as of this writing —
the Inngest function is paused or unregistered; DAV-231.)

## 11. Schema and database agree

```sql
SELECT migration_name, finished_at FROM _prisma_migrations ORDER BY finished_at DESC LIMIT 5;
```
Compare against `prisma/migrations/` on main. Then, for any column a recent PR
dropped: `git grep <column> prisma/schema.prisma` must be empty. Bad: a drop
migration applied while the field is still in the schema (2026-09-08).

## 12. Analyst settings are what the owner thinks they are

```sql
SELECT name, "tradeSize", "maxPositionTotal", "maxOpenPositions", "runDaysOfWeek", "tradingEnvironment"
FROM "AgentConfig" WHERE enabled ORDER BY name;
```
Sizing is two settings, the trade size and the most in one stock, adds
included (`lib/agent/position-sizing.ts`). Read them against the analyst's
Settings screen. Bad: either money setting under $100, or a max positions
under 1 or not whole (the save refuses each, `normalizeAnalystPatch` in
`lib/analyst-settings.ts`, so a stored one came around it); a run day outside
1–5. Not bad: the most in one stock under the trade size; that is the owner's
to set, and every full buy is capped at it and says so.

---

**If all twelve hold, say so in one line.** If any fails, file it on the Expert
Review tracker. When it cost a decision (a look that never ran, a wrong price the
agent acted on), write it with that decision; otherwise it goes under Upkeep.
