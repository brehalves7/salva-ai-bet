import type { Bankroll, Prisma } from "@prisma/client";
import { cookies } from "next/headers";
import prisma from "@/lib/prisma";
import { summarizeAvulso, type AvulsoBetWeight } from "@/lib/avulso";
import { betWeights, getAvulsoBankrollId, loadLedger } from "@/lib/avulso-server";
import {
  ALL_BANKROLLS,
  BANKROLL_COOKIE,
  type BankrollView,
  type BetView,
  type SelectionView,
} from "@/lib/view-types";

const toNumber = (value: Prisma.Decimal | null | undefined): number | null =>
  value === null || value === undefined ? null : Number(value);

const betInclude = {
  selections: { orderBy: { id: "asc" } },
  bankroll: { select: { unitValue: true } },
} satisfies Prisma.BetInclude;

type BetWithSelections = Prisma.BetGetPayload<{ include: typeof betInclude }>;

export function toBankrollView(bankroll: Bankroll): BankrollView {
  return {
    id: bankroll.id,
    name: bankroll.name,
    type: bankroll.type,
    tipsterName: bankroll.tipsterName,
    subscriptionCost: Number(bankroll.subscriptionCost),
    initialBalance: Number(bankroll.initialBalance),
    unitValue: Number(bankroll.unitValue),
    currency: bankroll.currency,
    isDefault: bankroll.isDefault,
    createdAt: bankroll.createdAt.toISOString(),
  };
}

/** Bancas do usuário: a padrão primeiro, depois por ordem de criação. */
export async function listBankrolls(userId: string): Promise<BankrollView[]> {
  const bankrolls = await prisma.bankroll.findMany({
    where: { userId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  });
  return withAvulso(userId, bankrolls.map(toBankrollView));
}

/**
 * Anexa o resumo do Avulso à banca que está nesse estilo. O saldo dela passa a
 * ser aportes + lucro das apostas vinculadas; o saldo inicial e a unidade da
 * Banca Definida ficam guardados, sem uso, para quando o usuário voltar.
 */
export async function withAvulso(userId: string, views: BankrollView[]): Promise<BankrollView[]> {
  const avulsoId = await getAvulsoBankrollId(userId);
  if (!avulsoId) return views;
  const [ledger, profit] = await Promise.all([
    loadLedger(userId),
    prisma.bet.aggregate({
      where: { userId, bankrollId: avulsoId, status: { not: "PENDING" } },
      _sum: { profit: true },
    }),
  ]);
  const avulso = summarizeAvulso(ledger.deposits, ledger.bets);
  const balanceBase = avulso.balance - Number(profit._sum.profit ?? 0);
  return views.map((b) => (b.id === avulsoId ? { ...b, avulso, balanceBase } : b));
}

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
  return bankroll ? toBankrollView(bankroll) : null;
}

/**
 * "Todas as Bancas" como uma banca só: soma os saldos iniciais e usa a
 * unidade da banca padrão para converter R$ em u.
 */
export function combineBankrolls(bankrolls: BankrollView[]): BankrollView {
  const main = bankrolls[0];
  return {
    id: ALL_BANKROLLS,
    name: "Todas as Bancas",
    type: "PERSONAL",
    tipsterName: null,
    subscriptionCost: bankrolls.reduce((acc, b) => acc + b.subscriptionCost, 0),
    initialBalance: bankrolls.reduce((acc, b) => acc + (b.balanceBase ?? b.initialBalance), 0),
    unitValue: main?.unitValue ?? 50,
    currency: main?.currency ?? "BRL",
    isDefault: false,
    createdAt: main?.createdAt ?? new Date().toISOString(),
  };
}

export interface BankrollScope {
  bankrolls: BankrollView[];
  /** Banca selecionada, ou a combinação de todas quando `isAll`. */
  active: BankrollView | null;
  isAll: boolean;
  /** Banca usada como padrão no modal de Nova Aposta. */
  defaultForNewBet: BankrollView | null;
}

/**
 * Resolve a banca ativa do seletor: `?banca=` na URL vence o cookie;
 * id desconhecido cai na banca padrão.
 */
export async function resolveBankrollScope(
  userId: string,
  requested?: string | string[]
): Promise<BankrollScope> {
  const bankrolls = await listBankrolls(userId);
  const fromUrl = typeof requested === "string" ? requested : undefined;
  const fromCookie = (await cookies()).get(BANKROLL_COOKIE)?.value;
  const wanted = fromUrl ?? fromCookie;
  const main = bankrolls[0] ?? null;

  if (wanted === ALL_BANKROLLS && bankrolls.length > 1) {
    return { bankrolls, active: combineBankrolls(bankrolls), isAll: true, defaultForNewBet: main };
  }
  const active = bankrolls.find((b) => b.id === wanted) ?? main;
  return { bankrolls, active, isAll: false, defaultForNewBet: active };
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

function toBetView(bet: BetWithSelections, avulso: AvulsoBetWeight | null): BetView {
  const unitValue = Number(bet.bankroll.unitValue);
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
    bankrollId: bet.bankrollId,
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
    avulso,
  };
}

/**
 * Bilhetes do usuário com todas as seleções, do mais recente ao mais antigo.
 * Se bankrollId for informado (e não for "all"), restringe àquela banca.
 */
export async function getUserBets(
  userId: string,
  options: { bankrollId?: string } = {}
): Promise<BetView[]> {
  const bankrollId =
    options.bankrollId && options.bankrollId !== ALL_BANKROLLS ? options.bankrollId : undefined;
  const [bets, ledger] = await Promise.all([
    prisma.bet.findMany({
      where: {
        userId,
        ...(bankrollId ? { bankrollId } : {}),
      },
      include: betInclude,
      orderBy: { createdAt: "desc" },
    }),
    loadLedger(userId),
  ]);
  const weights = betWeights(ledger);

  return bets.map((bet) => toBetView(bet, weights.get(bet.id) ?? null));
}
