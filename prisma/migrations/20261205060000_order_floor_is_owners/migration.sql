-- The floor on a buy is the owner's (Edit & Approve typed it): the fill writes it as the owner's trigger, also when reconcile-orders finds the fill.
ALTER TABLE "Order" ADD COLUMN "floorIsOwners" BOOLEAN NOT NULL DEFAULT false;
