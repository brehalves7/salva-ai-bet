import { notFound } from "next/navigation";
import { MatchAnalysisView } from "@/components/sports/MatchAnalysisView";
import { PaidFeatureGate } from "@/components/billing/PaidFeatureGate";
import { getUserAccess } from "@/lib/billing/server";
import { getMatchAnalysis } from "@/lib/analytics/matchup-data";
import { resolveBankrollScope } from "@/lib/queries/bets";
import { requireUser } from "@/lib/session";

/** Análise Profunda de Confronto (Time A x Time B), aberta a partir do card do Radar. */
export default async function MatchAnalysisPage({ params }: PageProps<"/dashboard/radar/[matchId]">) {
  const user = await requireUser();
  const access = await getUserAccess(user.id);
  if (!access?.hasPaidAccess) return <PaidFeatureGate feature="MATCH_ANALYSIS" access={access} />;
  const { matchId } = await params;
  if (!/^[a-z0-9]{10,40}$/i.test(matchId)) notFound();

  const [result, scope] = await Promise.all([getMatchAnalysis(user.id, matchId), resolveBankrollScope(user.id)]);
  if (!result) notFound();

  return (
    <MatchAnalysisView
      result={result}
      bankrolls={scope.bankrolls}
      defaultBankrollId={scope.defaultForNewBet?.id}
    />
  );
}
