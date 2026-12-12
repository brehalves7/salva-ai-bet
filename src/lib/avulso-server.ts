import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import {
  dayBaseAt,
  percentOf,
  summarizeAvulso,
  type AvulsoBetWeight,
  type AvulsoDeposit,
  type AvulsoSummary,
  type LedgerBet,
} from "@/lib/avulso";

/**
 * Persistência do Avulso no banco, sem coluna nova: aportes e peso das apostas
 * são linhas de `CrmLog` (mesmo lugar do estilo de jogo); stake, odd, seleções
 * e retorno continuam em `Bet`/`BetSelection`. Trocar para Banca Definida não
 * apaga nada: ao voltar, aportes e percentuais são relidos daqui.
 */

export const DEPOSIT_EVENT = "AVULSO_DEPOSIT";
export const AVULSO_BET_EVENT = "AVULSO_BET";
const STYLE_EVENT = "ONBOARDING_STYLE";

type Db = Prisma.TransactionClient | typeof prisma;

interface Ledger {
  deposits: AvulsoDeposit[];
  bets: LedgerBet[];
  /** betId -> saldo disponível gravado no momento da aposta. */
  availableBefore: Map<string, number>;
}

/** Banca que está no modo Avulso agora, ou null (Banca Definida / não escolheu). */
export async function getAvulsoBankrollId(userId: string, db: Db = prisma): Promise<string | null> {
  const log = await db.crmLog.findFirst({
    where: { userId, event: STYLE_EVENT },
    orderBy: { createdAt: "desc" },
    select: { metadata: true },
  });
  const meta = (log?.metadata ?? {}) as { style?: string; bankrollId?: string };
  if (meta.style !== "AVULSO") return null;
  const bankrolls = await db.bankroll.findMany({
    where: { userId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    select: { id: true },
  });
  return (bankrolls.find((b) => b.id === meta.bankrollId) ?? bankrolls[0])?.id ?? null;
}

export async function loadLedger(userId: string, db: Db = prisma): Promise<Ledger> {
  const logs = await db.crmLog.findMany({
    where: { userId, event: { in: [DEPOSIT_EVENT, AVULSO_BET_EVENT] } },
    orderBy: { createdAt: "asc" },
    select: { id: true, event: true, metadata: true, createdAt: true },
  });
  const deposits: AvulsoDeposit[] = [];
  const availableBefore = new Map<string, number>();
  for (const log of logs) {
    const meta = (log.metadata ?? {}) as { amount?: number; betId?: string; availableBefore?: number };
    if (log.event === DEPOSIT_EVENT && typeof meta.amount === "number") {
      deposits.push({ id: log.id, amount: meta.amount, createdAt: log.createdAt.toISOString() });
    } else if (meta.betId) {
      availableBefore.set(meta.betId, meta.availableBefore ?? 0);
    }
  }
  const rows =
    availableBefore.size === 0
      ? []
      : await db.bet.findMany({
          where: { userId, id: { in: [...availableBefore.keys()] } },
          select: { id: true, stake: true, returnAmount: true, profit: true, createdAt: true, settledAt: true },
        });
  return {
    deposits,
    availableBefore,
    bets: rows.map((b) => ({
      id: b.id,
      stake: Number(b.stake),
      returnAmount: Number(b.returnAmount),
      profit: Number(b.profit),
      createdAt: b.createdAt.toISOString(),
      settledAt: b.settledAt?.toISOString() ?? null,
    })),
  };
}

export async function getAvulsoSummary(userId: string, db: Db = prisma): Promise<AvulsoSummary> {
  const ledger = await loadLedger(userId, db);
  return summarizeAvulso(ledger.deposits, ledger.bets);
}

/** Peso atual de cada aposta do Avulso (o % do dia considera os aportes feitos depois). */
export function betWeights(ledger: Ledger): Map<string, AvulsoBetWeight> {
  const weights = new Map<string, AvulsoBetWeight>();
  for (const bet of ledger.bets) {
    const available = ledger.availableBefore.get(bet.id) ?? 0;
    const dayBase = dayBaseAt(ledger.deposits, ledger.bets, bet.createdAt);
    weights.set(bet.id, {
      availableBefore: available,
      pctAvailable: percentOf(bet.stake, available),
      dayBase,
      pctDay: percentOf(bet.stake, dayBase),
    });
  }
  return weights;
}

/** Serializa aportes/apostas do mesmo usuário para o saldo lido ser o gravado. */
export async function lockAvulso(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
}

export async function addDeposit(tx: Prisma.TransactionClient, userId: string, amount: number) {
  await tx.crmLog.create({ data: { userId, event: DEPOSIT_EVENT, metadata: { amount } } });
}

const findBetLog = (tx: Prisma.TransactionClient, userId: string, betId: string) =>
  tx.crmLog.findFirst({
    where: { userId, event: AVULSO_BET_EVENT, metadata: { path: ["betId"], equals: betId } },
    select: { id: true, metadata: true },
  });

/**
 * Grava (ou atualiza, na edição) o peso da aposta. Chamar depois de criar/editar
 * o bilhete, na mesma transação e após `lockAvulso`. Na edição a base original
 * é mantida e só o percentual muda com a nova stake.
 */
export async function saveBetWeight(
  tx: Prisma.TransactionClient,
  userId: string,
  betId: string,
  stake: number
): Promise<AvulsoBetWeight> {
  const existing = await findBetLog(tx, userId, betId);
  const ledger = await loadLedger(userId, tx);
  const others = ledger.bets.filter((b) => b.id !== betId);
  const meta = (existing?.metadata ?? {}) as { availableBefore?: number };
  const availableBefore = meta.availableBefore ?? summarizeAvulso(ledger.deposits, others).available;
  const bet = await tx.bet.findUniqueOrThrow({ where: { id: betId }, select: { createdAt: true } });
  const dayBase = dayBaseAt(ledger.deposits, ledger.bets, bet.createdAt);
  const weight: AvulsoBetWeight = {
    availableBefore,
    pctAvailable: percentOf(stake, availableBefore),
    dayBase,
    pctDay: percentOf(stake, dayBase),
  };
  const metadata = { betId, stake, ...weight };
  if (existing) await tx.crmLog.update({ where: { id: existing.id }, data: { metadata } });
  else await tx.crmLog.create({ data: { userId, event: AVULSO_BET_EVENT, metadata } });
  return weight;
}

/** Bilhete que saiu da banca Avulso deixa de contar no saldo dos aportes. */
export async function removeBetWeight(tx: Prisma.TransactionClient, userId: string, betId: string) {
  const log = await findBetLog(tx, userId, betId);
  if (log) await tx.crmLog.delete({ where: { id: log.id } });
}

/** Aposta já está vinculada aos aportes? (as de antes do Avulso ficam de fora). */
export async function hasBetWeight(tx: Prisma.TransactionClient, userId: string, betId: string) {
  return (await findBetLog(tx, userId, betId)) !== null;
}
