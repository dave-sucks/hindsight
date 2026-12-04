-- The position's saved copy of the floor, dropped (g-floor-copy, step 2 of 2).
-- It left schema.prisma in step 1, so no running build selects it. A holding's
-- floor is its own trigger; a buy's floor is on its order ("Order"."floor").

-- A buy staged by the old build in the window before step 1 went live kept its
-- floor only on the position: copy it to its order first.
UPDATE "Order" o
SET "floor" = p."stopLoss", "floorReason" = p."stopReason"
FROM "Position" p
WHERE o."positionId" = p.id
  AND o."intent" = 'OPEN'
  AND o."status" IN ('AWAITING_APPROVAL', 'PENDING')
  AND o."floor" IS NULL
  AND p."stopLoss" IS NOT NULL;

ALTER TABLE "Position" DROP COLUMN IF EXISTS "stopLoss";
ALTER TABLE "Position" DROP COLUMN IF EXISTS "stopReason";
