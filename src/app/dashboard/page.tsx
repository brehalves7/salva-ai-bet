import { DashboardOverview } from "@/components/dashboard/DashboardOverview";
import { getUserBets, resolveBankrollScope } from "@/lib/queries/bets";
import { requireUser } from "@/lib/session";
import { getUserAccess } from "@/lib/billing/server";
import { getPlayStyle, shouldAskPlayStyle } from "@/lib/onboarding";

export default async function DashboardOverviewPage({ searchParams }: PageProps<"/dashboard">) {
  const user = await requireUser();
  const { banca } = await searchParams;
  const scope = await resolveBankrollScope(user.id, banca);

  const [bets, access, playStyle] = await Promise.all([
    scope.active ? getUserBets(user.id, { bankrollId: scope.active.id }) : Promise.resolve([]),
    getUserAccess(user.id),
    getPlayStyle(user.id),
  ]);

  return (
    <DashboardOverview
      bankrolls={scope.bankrolls}
      bankroll={scope.active}
      isAll={scope.isAll}
      bets={bets}
      playStyle={playStyle}
      askPlayStyle={shouldAskPlayStyle(access?.state, playStyle)}
    />
  );
}
