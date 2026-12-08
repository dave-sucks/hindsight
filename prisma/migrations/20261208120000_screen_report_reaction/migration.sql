-- The report day's move against the S&P, and the reaction (that times the day's volume against normal): review 5.9-4.
ALTER TABLE "ScreenRow" ADD COLUMN "reportDayVsSpPct" DOUBLE PRECISION;
ALTER TABLE "ScreenRow" ADD COLUMN "reportReaction" DOUBLE PRECISION;
