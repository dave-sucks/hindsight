import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { MarketStatusPill } from "@/components/MarketPulseStrip";
import SearchCommand from "@/components/SearchCommand";
import { DynamicBreadcrumb } from "@/components/DynamicBreadcrumb";
import { searchStocks } from "@/lib/actions/finnhub.actions";
import { redirect } from "next/navigation";
import { isMarketOpen } from "@/lib/market-hours";
import { prisma } from "@/lib/prisma";
import { getApiKeyStatus } from "@/lib/actions/api-keys.actions";
import { getAccountId } from "@/lib/auth/account";
import { OnboardingShell } from "@/components/domain/onboarding-shell";
import { getCurrentEnvironment, shouldExposeLiveEnv } from "@/lib/actions/environment.actions";
import { getSessionUser } from "@/lib/auth/session";
import { ProposalWatch } from "@/components/ProposalWatch";

const Layout = async ({ children }: { children: React.ReactNode }) => {
    const user = await getSessionUser();

    if (!user) redirect('/sign-in');
    const accountId = await getAccountId(user.id);
    if (!accountId) redirect('/sign-in');

    const userObj = {
        id: user.id,
        name: user.user_metadata?.full_name ?? user.email ?? '',
        email: user.email ?? '',
    };

    // Load open trade tickers, stocks list, and portfolio value at request time
    const [initialStocks, openTrades, pnlAggregate, alpacaStatus, currentEnv, exposeLive] = await Promise.all([
        searchStocks(),
        prisma.position.findMany({
            where: { accountId, status: "OPEN" },
            select: { symbol: true },
            take: 10,
        }),
        prisma.position.aggregate({
            where: { accountId, status: "CLOSED" },
            _sum: { realizedPnl: true },
        }),
        getApiKeyStatus("ALPACA"),
        getCurrentEnvironment(),
        shouldExposeLiveEnv(),
    ]);

    const openTradeTickers = openTrades
        .map((t) => t.symbol)
        .filter((t): t is string => Boolean(t));

    const marketOpen = isMarketOpen();

    // Start from a $100k paper account, add realized P&L
    const portfolioValue = 100_000 + (pnlAggregate._sum.realizedPnl ?? 0);

    const needsName = !user.user_metadata?.full_name;
    const initialFullName = (user.user_metadata?.full_name as string) ?? "";

    return (
        <SidebarProvider>
            <ProposalWatch />
            <OnboardingShell
                user={userObj}
                initialStocks={initialStocks}
                portfolioValue={portfolioValue}
                openTradeTickers={openTradeTickers}
                needsName={needsName}
                hasAlpacaKey={alpacaStatus.hasKey}
                initialFullName={initialFullName}
                currentEnv={currentEnv}
                exposeLive={exposeLive}
            />
            <SidebarInset>
                {/* Top bar — sidebar toggle + search + theme */}
                {/* The shell is muted (bg-sidebar) by default; a page that wants the
                    sheet's white puts data-surface="paper" on its root and the header
                    and main both follow it — the header has no colour of its own. */}
                <header className="flex h-12 shrink-0 items-center gap-2 bg-sidebar dark:bg-background [&:has(+main_[data-surface=paper])]:bg-background transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12">
                    <div className="flex flex-1 w-full items-center gap-2 px-4">
                        <SidebarTrigger className="-ml-1" />
                        <DynamicBreadcrumb />
                        <div className="flex-1 flex items-center md:justify-center justify-end px-0 md:px-2 order-last md:order-none">
                            <SearchCommand renderAs="icon" label="Search stocks" initialStocks={initialStocks} />
                        </div>
                        <MarketStatusPill open={marketOpen} />
                    </div>
                </header>
                <main className="flex-1 bg-sidebar dark:bg-background has-[[data-surface=paper]]:bg-background">
                    {children}
                </main>
            </SidebarInset>
        </SidebarProvider>
    );
};

export default Layout;
