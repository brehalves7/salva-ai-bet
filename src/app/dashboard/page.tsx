import { DashboardOverview } from "@/components/dashboard/DashboardOverview";
import { getUserBets, resolveBankrollScope } from "@/lib/queries/bets";
import { requireUser } from "@/lib/session";

export default async function DashboardOverviewPage({ searchParams }: PageProps<"/dashboard">) {
  const user = await requireUser();
  const { banca } = await searchParams;
  const scope = await resolveBankrollScope(user.id, banca);

  const bets = scope.active ? await getUserBets(user.id, { bankrollId: scope.active.id }) : [];

  return (
    <DashboardOverview
      bankrolls={scope.bankrolls}
      bankroll={scope.active}
      isAll={scope.isAll}
      bets={bets}
    />
  );
}
