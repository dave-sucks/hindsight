-- The order ticket (expert review 1.13-5): an order's type, limit, stop and time in force, and the owner's chase.
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "limitPrice" DOUBLE PRECISION;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "stopPrice" DOUBLE PRECISION;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "timeInForce" TEXT NOT NULL DEFAULT 'DAY';
ALTER TABLE "Account" ADD COLUMN IF NOT EXISTS "buyChasePct" DOUBLE PRECISION NOT NULL DEFAULT 3;
