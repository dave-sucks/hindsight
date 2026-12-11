-- One link from a position to its thesis (lib/trading/position-thesis.ts): the thesis its orders name.
--
-- Every order has named its thesis since Aug 24, 2026. An older order names none. Each one takes its position's
-- thesis: the one its position's other orders name, else the one its position's first trade decision names
-- (the two never disagree: checked on Dec 11 across every position that has both).
--
-- On Dec 11: 328 of 599 orders name no thesis; 72 closed and 19 cancelled positions are linked only by their
-- decision; 1 closed position has neither and stays unlinked. Run once, by hand, after the PR merges. Safe to
-- run again: it only fills an order that names no thesis.

BEGIN;

WITH position_thesis AS (
  SELECT p.id AS position_id,
    COALESCE(
      (SELECT o2."thesisId" FROM "Order" o2
        WHERE o2."positionId" = p.id AND o2."thesisId" IS NOT NULL
        ORDER BY o2."createdAt" ASC LIMIT 1),
      (SELECT d."thesisId" FROM "TradeDecision" d
        WHERE d."positionId" = p.id AND d."thesisId" IS NOT NULL
        ORDER BY d."createdAt" ASC LIMIT 1)
    ) AS thesis_id
  FROM "Position" p
)
UPDATE "Order" o
SET "thesisId" = pt.thesis_id
FROM position_thesis pt
WHERE o."positionId" = pt.position_id
  AND o."thesisId" IS NULL
  AND pt.thesis_id IS NOT NULL;

-- What's left unlinked (expect one closed position):
SELECT p.status, count(*) AS positions_without_a_thesis
FROM "Position" p
WHERE NOT EXISTS (SELECT 1 FROM "Order" o WHERE o."positionId" = p.id AND o."thesisId" IS NOT NULL)
GROUP BY p.status;

COMMIT;
