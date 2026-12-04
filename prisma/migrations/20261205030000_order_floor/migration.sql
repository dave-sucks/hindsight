-- A buy's proposed floor moves from the position onto its order (g-floor-copy,
-- step 1 of 2). Position."stopLoss" was two things: a buy's proposed floor
-- until the fill wrote it as a trigger, then a copy of the holding's floor
-- that drifted from the trigger (NVDA's said $236 while its sale was at $148).
-- The holding's floor is now read from its triggers; the proposal's is here.
ALTER TABLE "Order" ADD COLUMN "floor" DOUBLE PRECISION;
ALTER TABLE "Order" ADD COLUMN "floorReason" TEXT;

-- Every buy still waiting for the owner, or sent and not yet filled, keeps
-- the floor and reason its proposal named.
UPDATE "Order" o
SET "floor" = p."stopLoss", "floorReason" = p."stopReason"
FROM "Position" p
WHERE o."positionId" = p.id
  AND o."intent" = 'OPEN'
  AND o."status" IN ('AWAITING_APPROVAL', 'PENDING')
  AND o."floor" IS NULL;
