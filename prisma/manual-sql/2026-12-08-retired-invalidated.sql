-- 2026-12-08-retired-invalidated.sql: the stored retired reason INVALIDATED, relabeled (Dave's yes, Dec 8).
--
-- STATUS: run by hand once after the PR that stops writing INVALIDATED merges (record_thesis: a pass on a
-- watch ends it as Stopped watching, the same write a fired Stop watching line makes).
--
-- What INVALIDATED meant: a watch whose answer became no (a re-research that passed, or the old "the thesis
-- broke" verb, gone Dec 3). One thesis per premise: that is a watch that ended, so Stopped watching
-- (DROPPED). Four of the 89 were sold (a sale filled, or the floor or target closed them): those read Sold.
-- A newer thesis on the stock, if any, is already linked to the old one and stays as it is.
--
-- On Dec 8: 89 rows, all RETIRED; 4 Sold (SMMT, SRRK, HPE, CYTK), 85 Stopped watching; 87 INVALIDATED lines.
-- The banner on a stopped watch reads closedAt / closeReason, so the reason moves there from
-- invalidatedAt / invalidReason (kept as they were). Re-running finds nothing to change.

BEGIN;

-- 1. Sold: a sale filled on the thesis, or the floor or target closed it.
UPDATE "Thesis" t
SET "retiredReason" = 'SOLD'
WHERE t."retiredReason" = 'INVALIDATED'
  AND (
    t."closeReason" IN ('STOP', 'TARGET')
    OR EXISTS (SELECT 1 FROM "Order" o WHERE o."thesisId" = t.id AND o.side = 'SELL' AND o.status = 'FILLED')
  );

-- 2. Their old lines first, while the rows still say INVALIDATED: the watch ended, read as Stopped watching.
UPDATE "ThesisUpdate" u
SET type = 'STATUS_CHANGED',
    "fieldChanges" = jsonb_set(
      jsonb_set(COALESCE(u."fieldChanges"::jsonb, '{}'::jsonb), '{retiredReason}', '{"from": null, "to": "DROPPED"}'::jsonb),
      '{status}', COALESCE(u."fieldChanges"::jsonb -> 'status', '{"to": "RETIRED"}'::jsonb)
    )
WHERE u.type = 'INVALIDATED'
  AND u."thesisId" IN (SELECT id FROM "Thesis" WHERE "retiredReason" = 'INVALIDATED');

-- 3. The rest: Stopped watching, its date and reason where the banner reads them.
UPDATE "Thesis" t
SET "retiredReason" = 'DROPPED',
    "closedAt" = COALESCE(t."invalidatedAt", t."closedAt", t."createdAt"),
    "closeReason" = COALESCE(t."invalidReason", t."closeReason")
WHERE t."retiredReason" = 'INVALIDATED';

-- Check: both must be 0.
SELECT
  (SELECT count(*) FROM "Thesis" WHERE "retiredReason" = 'INVALIDATED') AS theses_left,
  (SELECT count(*) FROM "ThesisUpdate" u JOIN "Thesis" t ON t.id = u."thesisId" WHERE u.type = 'INVALIDATED' AND t."retiredReason" = 'DROPPED') AS dropped_lines_left;

COMMIT;
