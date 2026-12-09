import type { BetStatus } from "@prisma/client";
import type { BankrollView, BetView } from "@/lib/view-types";

/**
 * Regras únicas de métricas usadas pelo painel (/dashboard) e pelo Raio-X
 * (/dashboard/analytics), para os números baterem entre as telas.
 */

/**
 * Resultado de uma seleção no campo:
 * GREEN e ½ GREEN contam como acerto; RED e ½ RED como erro;
 * VOID e PENDENTE ficam fora da taxa.
 */
export function selectionOutcome(status: BetStatus): "hit" | "miss" | null {
  if (status === "GREEN" || status === "HALF_GREEN") return "hit";
  if (status === "RED" || status === "HALF_RED") return "miss";
  return null;
}

/**
 * Resultado financeiro do bilhete: liquidado com lucro > 0 é acerto
 * (GREEN, ½ GREEN, cashout com lucro); VOID e PENDENTE ficam de fora.
 */
export function ticketOutcome(bet: Pick<BetView, "status" | "profit">): "hit" | "miss" | null {
  if (bet.status === "PENDING" || bet.status === "VOID") return null;
  return bet.profit > 0 ? "hit" : "miss";
}

export function computeBankrollMetrics(bankroll: BankrollView, bets: BetView[]) {
  const unit = bankroll.unitValue > 0 ? bankroll.unitValue : 0;
  const toUnits = (value: number) => (unit > 0 ? value / unit : 0);

  let totalProfit = 0;
  let stakedForRoi = 0;
  let pendingStake = 0;
  let settledCount = 0;
  let pendingCount = 0;
  let ticketHits = 0;
  let ticketTotal = 0;
  let fieldHits = 0;
  let fieldTotal = 0;

  for (const bet of bets) {
    if (bet.status === "PENDING") {
      pendingCount += 1;
      pendingStake += bet.stake;
    } else {
      settledCount += 1;
      totalProfit += bet.profit;
      // VOID devolve a stake: não entra no volume do ROI (neutro).
      if (bet.status !== "VOID") stakedForRoi += bet.stake;
    }

    const ticket = ticketOutcome(bet);
    if (ticket) {
      ticketTotal += 1;
      if (ticket === "hit") ticketHits += 1;
    }

    for (const sel of bet.selections) {
      const outcome = selectionOutcome(sel.status);
      if (!outcome) continue;
      fieldTotal += 1;
      if (outcome === "hit") fieldHits += 1;
    }
  }

  const currentBalance = bankroll.initialBalance + totalProfit;

  return {
    currentBalance,
    availableBalance: currentBalance - pendingStake,
    pendingStake,
    totalProfit,
    roi: stakedForRoi > 0 ? (totalProfit / stakedForRoi) * 100 : 0,
    totalUnitsProfit: toUnits(totalProfit),
    totalUnitsStaked: toUnits(stakedForRoi),
    settledCount,
    pendingCount,
    fieldHits,
    fieldTotal,
    fieldHitRate: fieldTotal > 0 ? (fieldHits / fieldTotal) * 100 : 0,
    ticketHits,
    ticketTotal,
    ticketHitRate: ticketTotal > 0 ? (ticketHits / ticketTotal) * 100 : 0,
  };
}
