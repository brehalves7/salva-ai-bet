import { TipsterAuditView, type AuditRow } from "@/components/tipsters/TipsterAuditView";
import { computeTipsterAudit } from "@/lib/metrics";
import { getUserBets, listBankrolls } from "@/lib/queries/bets";
import { requireUser } from "@/lib/session";
import { PaidFeatureGate } from "@/components/billing/PaidFeatureGate";
import { getUserAccess } from "@/lib/billing/server";

export default async function TipsterAuditPage() {
  const user = await requireUser();
  // Auditoria de Tipsters faz parte do recurso pago MULTI_BANKROLL (Free/Blocked veem o aviso).
  const access = await getUserAccess(user.id);
  if (!access?.hasPaidAccess) return <PaidFeatureGate feature="MULTI_BANKROLL" access={access} />;
  const [bankrolls, bets] = await Promise.all([listBankrolls(user.id), getUserBets(user.id)]);

  const rows: AuditRow[] = bankrolls.map((bankroll) => {
    const audit = computeTipsterAudit(
      bankroll,
      bets.filter((bet) => bet.bankrollId === bankroll.id)
    );
    return {
      bankroll,
      settledProfit: audit.totalProfit,
      ticketTotal: audit.ticketTotal,
      pendingCount: audit.pendingCount,
      ticketHitRate: audit.ticketHitRate,
      roi: audit.roi,
      totalProfit: audit.totalProfit,
      totalUnitsProfit: audit.totalUnitsProfit,
      longestRedStreak: audit.longestRedStreak,
      months: audit.months,
      subscriptionTotal: audit.subscriptionTotal,
      netProfit: audit.netProfit,
      netUnitsProfit: audit.netUnitsProfit,
      verdict: audit.verdict,
    };
  });

  return <TipsterAuditView rows={rows} bankrolls={bankrolls} />;
}
