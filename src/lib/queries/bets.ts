import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import type { BankrollView, BetView, SelectionView } from "@/lib/view-types";

const toNumber = (value: Prisma.Decimal | null | undefined): number | null =>
  value === null || value === undefined ? null : Number(value);

const betInclude = {
  selections: { orderBy: { id: "asc" } },
} satisfies Prisma.BetInclude;

type BetWithSelections = Prisma.BetGetPayload<{ include: typeof betInclude }>;

/**
 * Banca padrão do usuário (criada no cadastro pelo hook do Better Auth).
 */
export async function getDefaultBankroll(
  userId: string
): Promise<BankrollView | null> {
  const bankroll = await prisma.bankroll.findFirst({
    where: { userId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  });
  if (!bankroll) return null;

  return {
    id: bankroll.id,
    name: bankroll.name,
    initialBalance: Number(bankroll.initialBalance),
    unitValue: Number(bankroll.unitValue),
    currency: bankroll.currency,
  };
}

/**
 * Motivo legível de por que o bilhete não bateu, derivado das outras pernas.
 * Ex.: seleção GREEN em bilhete RED -> "Caiu por outra perna (...)".
 */
function buildTicketReason(
  bet: BetWithSelections,
  selectionId: string
): string | null {
  if (bet.status !== "RED" || bet.selections.length < 2) return null;

  const current = bet.selections.find((s) => s.id === selectionId);
  if (current?.status === "RED") return null;

  const losers = bet.selections.filter(
    (s) => s.id !== selectionId && (s.status === "RED" || s.status === "HALF_RED")
  );
  if (losers.length === 0) return null;

  const list = losers.map((s) => `${s.matchName}: ${s.market}`).join("; ");
  return `Caiu por outra perna (${list})`;
}

function toBetView(bet: BetWithSelections, unitValue: number): BetView {
  const stake = Number(bet.stake);
  const createdAt = bet.createdAt.toISOString();

  const selections: SelectionView[] = bet.selections.map((sel) => ({
    id: sel.id,
    betId: bet.id,
    sport: sel.sport,
    league: sel.league,
    matchName: sel.matchName,
    homeTeam: sel.homeTeam,
    awayTeam: sel.awayTeam,
    teamName: sel.teamName,
    normalizedTeamName: sel.normalizedTeamName,
    playerName: sel.playerName,
    normalizedPlayerName: sel.normalizedPlayerName,
    marketCategory: sel.marketCategory,
    market: sel.market,
    lineValue: toNumber(sel.lineValue),
    odd: toNumber(sel.odd),
    status: sel.status,
    ticketStatus: bet.status,
    ticketType: bet.type,
    ticketReason: buildTicketReason(bet, sel.id),
    createdAt,
  }));

  return {
    id: bet.id,
    type: bet.type,
    stake,
    units:
      toNumber(bet.units) ??
      (unitValue > 0 ? Number((stake / unitValue).toFixed(2)) : 0),
    totalOdd: Number(bet.totalOdd),
    potentialReturn: Number(bet.potentialReturn),
    returnAmount: Number(bet.returnAmount),
    profit: Number(bet.profit),
    status: bet.status,
    bookmaker: bet.bookmaker,
    source: bet.source,
    mediaType: bet.mediaType,
    createdAt,
    selections,
  };
}

/**
 * Bilhetes do usuário com todas as seleções, do mais recente ao mais antigo.
 * Se bankrollId for informado, restringe àquela banca.
 */
export async function getUserBets(
  userId: string,
  options: { bankrollId?: string; unitValue?: number } = {}
): Promise<BetView[]> {
  const bets = await prisma.bet.findMany({
    where: {
      userId,
      ...(options.bankrollId ? { bankrollId: options.bankrollId } : {}),
    },
    include: betInclude,
    orderBy: { createdAt: "desc" },
  });

  return bets.map((bet) => toBetView(bet, options.unitValue ?? 0));
}
