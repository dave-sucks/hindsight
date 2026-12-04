-- A move to another analyst (g-who-moves): the first proposal that isn't a
-- trade. The card carries the analyst it goes to and the playbook its
-- proposer would pick there; approving it moves the stock and sends it to
-- that analyst's Writer (lib/proposals/move.ts).
ALTER TABLE "Order" ADD COLUMN "move" JSONB;
