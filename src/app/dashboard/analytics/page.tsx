import { getCachedRosterTeams } from "@/lib/analytics/roster-data";
import { XRayView } from "@/components/analytics/XRayView";
import { getUserBets, resolveBankrollScope } from "@/lib/queries/bets";
import { requireUser } from "@/lib/session";
import { ALL_BANKROLLS } from "@/lib/view-types";

export default async function AnalyticsXRayPage({ searchParams }: PageProps<"/dashboard/analytics">) {
  const user = await requireUser();
  const { banca } = await searchParams;
  // Mesma banca ativa do painel (seletor no topo); "Todas as Bancas" junta tudo.
  const scope = await resolveBankrollScope(user.id, banca);
  const bets = scope.active ? await getUserBets(user.id, { bankrollId: scope.active.id }) : [];
  const rosterTeams = await getCachedRosterTeams(bets);

  return (
    <XRayView
      bets={bets}
      bankrolls={scope.bankrolls}
      rosterTeams={rosterTeams}
      activeBankrollId={scope.isAll ? ALL_BANKROLLS : scope.active?.id ?? ""}
    />
  );
}
