-- The one bet a stock rides (expert review 1.10-2): the Writer names it with
-- the research, reusing a name the account already has, and the portfolio
-- snapshot adds up each bet's share of the account. Holdings get theirs at
-- their next research refresh.
ALTER TABLE "Thesis" ADD COLUMN "bet" TEXT;
