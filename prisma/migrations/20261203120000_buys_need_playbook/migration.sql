-- Buys need a playbook (expert review 4.1): the owner's switch, on by default.
-- On, place_trade refuses a buy of a stock whose research names no playbook,
-- whoever places it, and says to send it to the Writer to pick one.
ALTER TABLE "Account" ADD COLUMN "buysNeedPlaybook" BOOLEAN NOT NULL DEFAULT true;
