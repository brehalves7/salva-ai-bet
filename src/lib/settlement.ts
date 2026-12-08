import type { BetStatus } from "@prisma/client";

/**
 * Regras de liquidação puras (sem Prisma em runtime), usadas pela API
 * (src/lib/bets.ts) e pela prévia dos formulários no painel.
 */

export class BetValidationError extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
    this.name = "BetValidationError";
  }
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export interface SettlementResult {
  status: BetStatus;
  returnAmount: number;
  profit: number;
  settledAt: Date | null;
}

export const MANUAL_SETTLEMENT_MESSAGE =
  "Para liquidar múltipla com perna anulada ou meio green/red, informe a odd de cada seleção ou defina o status do bilhete manualmente.";

/**
 * Deriva o status financeiro do bilhete a partir das seleções:
 * - Qualquer seleção RED → bilhete RED (mesmo com outras pendentes).
 * - Alguma PENDING (sem RED) → bilhete PENDING.
 * - Todas VOID → VOID (devolve a stake).
 * - Todas GREEN → GREEN pela totalOdd do bilhete.
 * - Mistura com VOID / HALF_* → odd efetiva = produto dos fatores de cada perna
 *   (GREEN = odd, VOID = 1, HALF_GREEN = (1 + odd) / 2, HALF_RED = 0,5).
 *   Exige a odd de cada perna não-VOID, exceto em bilhete de 1 seleção (usa totalOdd).
 */
export function deriveSettlement(params: {
  stake: number;
  totalOdd: number;
  selections: { status: BetStatus; odd: number | null }[];
}): SettlementResult {
  const { stake, totalOdd, selections } = params;
  const statuses = selections.map((s) => s.status);

  if (statuses.includes("RED")) {
    return { status: "RED", returnAmount: 0, profit: round2(-stake), settledAt: new Date() };
  }
  if (statuses.length === 0 || statuses.includes("PENDING")) {
    return { status: "PENDING", returnAmount: 0, profit: 0, settledAt: null };
  }
  if (statuses.every((s) => s === "VOID")) {
    return { status: "VOID", returnAmount: round2(stake), profit: 0, settledAt: new Date() };
  }
  if (statuses.every((s) => s === "GREEN")) {
    const returnAmount = round2(stake * totalOdd);
    return { status: "GREEN", returnAmount, profit: round2(returnAmount - stake), settledAt: new Date() };
  }

  const isSingle = selections.length === 1;
  let effectiveOdd = 1;
  for (const sel of selections) {
    if (sel.status === "VOID") continue;
    const odd = sel.odd ?? (isSingle ? totalOdd : null);
    if (odd === null) {
      throw new BetValidationError(MANUAL_SETTLEMENT_MESSAGE, 422);
    }
    if (sel.status === "GREEN") effectiveOdd *= odd;
    else if (sel.status === "HALF_GREEN") effectiveOdd *= (1 + odd) / 2;
    else if (sel.status === "HALF_RED") effectiveOdd *= 0.5;
  }

  const status: BetStatus = statuses.includes("HALF_RED")
    ? "HALF_RED"
    : statuses.includes("HALF_GREEN")
      ? "HALF_GREEN"
      : "GREEN";
  const returnAmount = round2(stake * effectiveOdd);
  return { status, returnAmount, profit: round2(returnAmount - stake), settledAt: new Date() };
}
