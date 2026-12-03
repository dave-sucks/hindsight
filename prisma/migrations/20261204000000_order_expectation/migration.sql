-- What a buy expected (expert review 2.4): the price its playbook expects it to
-- reach, in how many trading days, and the floor it was bought with, priced by
-- code from the chart when the buy is proposed. The holding's row reads it.
ALTER TABLE "Order" ADD COLUMN "expectation" JSONB;
