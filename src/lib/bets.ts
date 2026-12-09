import { Prisma, type BetStatus, type MarketCategory } from "@prisma/client";
import { normalizeNullableEntityName } from "@/lib/normalize";
import { calculateSettlementAmounts } from "@/lib/utils";
import {
  BetValidationError,
  deriveSettlement,
  round2,
  type SettlementResult,
} from "@/lib/settlement";

export { BetValidationError, deriveSettlement, round2, type SettlementResult };

// ─── Constantes de validação ──────────────────────────────────────────────────

export const MARKET_CATEGORIES: readonly MarketCategory[] = [
  "RESULTADO",
  "GOLS",
  "ESCANTEIOS",
  "CARTOES",
  "JOGADORES",
  "HANDICAP",
  "OUTROS",
];

export const BET_STATUSES: readonly BetStatus[] = [
  "PENDING",
  "GREEN",
  "RED",
  "VOID",
  "CASHOUT",
  "HALF_GREEN",
  "HALF_RED",
];

/** Status aceitos numa seleção individual (CASHOUT só existe no bilhete). */
export const SELECTION_STATUSES: readonly BetStatus[] = BET_STATUSES.filter(
  (s) => s !== "CASHOUT"
);

export function isBetStatus(value: unknown): value is BetStatus {
  return typeof value === "string" && BET_STATUSES.includes(value as BetStatus);
}

export function isSelectionStatus(value: unknown): value is BetStatus {
  return (
    typeof value === "string" && SELECTION_STATUSES.includes(value as BetStatus)
  );
}

// ─── Helpers numéricos ────────────────────────────────────────────────────────

export function toNumber(value: Prisma.Decimal | number | null | undefined) {
  if (value === null || value === undefined) return null;
  return typeof value === "number" ? value : value.toNumber();
}

function optionalNumber(value: unknown, field: string): number | null {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) {
    throw new BetValidationError(`Campo "${field}" deve ser numérico.`);
  }
  return n;
}

/** Teto de tamanho dos textos de seleção (evita gravar payloads gigantes no banco). */
const MAX_SELECTION_TEXT = 160;

function optionalString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length > MAX_SELECTION_TEXT) {
    throw new BetValidationError(`Texto muito longo (máx. ${MAX_SELECTION_TEXT} caracteres).`);
  }
  return trimmed.length > 0 ? trimmed : null;
}

// ─── Seleções ─────────────────────────────────────────────────────────────────

export interface SelectionInput {
  sport?: string;
  league?: string | null;
  matchName: string;
  homeTeam?: string | null;
  awayTeam?: string | null;
  teamName?: string | null;
  playerName?: string | null;
  marketCategory?: MarketCategory;
  market: string;
  lineValue?: number | null;
  odd?: number | null;
  status?: BetStatus;
}

/**
 * Valida uma seleção vinda do painel e devolve o payload de criação do Prisma,
 * já com normalizedTeamName / normalizedPlayerName via normalizeEntityName().
 */
export function buildSelectionCreateData(
  raw: unknown,
  index: number
): Prisma.BetSelectionCreateWithoutBetInput {
  if (!raw || typeof raw !== "object") {
    throw new BetValidationError(`Seleção #${index + 1} inválida.`);
  }
  const sel = raw as Record<string, unknown>;
  const label = `Seleção #${index + 1}`;

  const matchName = optionalString(sel.matchName);
  const market = optionalString(sel.market);
  if (!matchName || !market) {
    throw new BetValidationError(`${label}: informe matchName e market.`);
  }

  const category = sel.marketCategory ?? "OUTROS";
  if (!MARKET_CATEGORIES.includes(category as MarketCategory)) {
    throw new BetValidationError(`${label}: marketCategory inválida.`);
  }

  const status = sel.status ?? "PENDING";
  if (!isSelectionStatus(status)) {
    throw new BetValidationError(`${label}: status inválido.`);
  }

  const odd = optionalNumber(sel.odd, `${label}.odd`);
  if (odd !== null && odd < 1) {
    throw new BetValidationError(`${label}: odd deve ser >= 1.`);
  }
  const lineValue = optionalNumber(sel.lineValue, `${label}.lineValue`);

  const teamName = optionalString(sel.teamName);
  const playerName = optionalString(sel.playerName);

  return {
    sport: optionalString(sel.sport) ?? "Futebol",
    league: optionalString(sel.league),
    matchName,
    homeTeam: optionalString(sel.homeTeam),
    awayTeam: optionalString(sel.awayTeam),
    teamName,
    normalizedTeamName: normalizeNullableEntityName(teamName),
    playerName,
    normalizedPlayerName: normalizeNullableEntityName(playerName),
    marketCategory: category as MarketCategory,
    market,
    lineValue: lineValue === null ? null : new Prisma.Decimal(lineValue),
    odd: odd === null ? null : new Prisma.Decimal(odd),
    status,
  };
}

export function parseSelections(raw: unknown) {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new BetValidationError("Informe ao menos 1 seleção.");
  }
  if (raw.length > 30) {
    throw new BetValidationError("Máximo de 30 seleções por bilhete.");
  }
  return raw.map((sel, i) => buildSelectionCreateData(sel, i));
}

// ─── Liquidação ───────────────────────────────────────────────────────────────

/**
 * Liquidação manual do bilhete inteiro (ex.: CASHOUT ou correção do usuário).
 */
export function manualSettlement(params: {
  status: BetStatus;
  stake: number;
  totalOdd: number;
  cashoutReturn?: number;
}): SettlementResult {
  const { status, cashoutReturn } = params;
  if (status === "CASHOUT") {
    if (cashoutReturn === undefined || !Number.isFinite(cashoutReturn) || cashoutReturn < 0) {
      throw new BetValidationError("Informe cashoutReturn (>= 0) para liquidar como CASHOUT.");
    }
  }
  const amounts = calculateSettlementAmounts(params);
  return {
    status,
    ...amounts,
    settledAt: status === "PENDING" ? null : new Date(),
  };
}

export function settlementToData(result: SettlementResult) {
  return {
    status: result.status,
    returnAmount: new Prisma.Decimal(result.returnAmount),
    profit: new Prisma.Decimal(result.profit),
    settledAt: result.settledAt,
  };
}

/**
 * Recalcula e grava o status do bilhete a partir das seleções salvas.
 * Bilhetes em CASHOUT mantêm o valor manual.
 */
export async function recalculateBet(
  tx: Prisma.TransactionClient,
  betId: string
) {
  const bet = await tx.bet.findUniqueOrThrow({
    where: { id: betId },
    include: { selections: { select: { status: true, odd: true } } },
  });

  if (bet.status === "CASHOUT") return bet;

  const result = deriveSettlement({
    stake: bet.stake.toNumber(),
    totalOdd: bet.totalOdd.toNumber(),
    selections: bet.selections.map((s) => ({ status: s.status, odd: toNumber(s.odd) })),
  });

  return tx.bet.update({
    where: { id: betId },
    data: settlementToData(result),
  });
}

export const betInclude = {
  selections: { orderBy: { id: "asc" } },
  bankroll: { select: { id: true, name: true, unitValue: true, currency: true } },
} satisfies Prisma.BetInclude;
