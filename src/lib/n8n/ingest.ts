import { Prisma, type Bankroll, type MarketCategory, type MediaType, type BetSource } from "@prisma/client";
import prisma from "@/lib/prisma";
import { buildSelectionCreateData, round2 } from "@/lib/bets";
import { BET_TYPE_LABELS, CATEGORY_LABELS } from "@/lib/bet-ui";
import { normalizeEntityName } from "@/lib/normalize";
import { calculateUnits, classifyBetType, formatBRL, formatOdd, formatUnits } from "@/lib/utils";
import { formatPct, formatWeight, type AvulsoBetWeight } from "@/lib/avulso";
import { getAvulsoBankrollId, lockAvulso, saveBetWeight } from "@/lib/avulso-server";
import type { IncomingBet, IncomingSelection } from "@/lib/n8n/payload";
import type { BankrollMatch } from "@/lib/n8n/tipster";

/**
 * Filtros e gravação de bilhetes vindos do chat (Etapa 4).
 * Nada é gravado quando a leitura da IA está incompleta: o usuário recebe
 * uma pergunta objetiva e reenvia.
 */

/** Abaixo disso a leitura da IA é considerada duvidosa e o bilhete não é gravado. */
export const MIN_AI_CONFIDENCE = 0.6;
/** Janela para detectar o mesmo bilhete enviado duas vezes (ex.: print + texto). */
export const DUPLICATE_WINDOW_MINUTES = 30;
const MAX_STAKE = 1_000_000;
const MAX_ODD = 10_000;
const HIGH_STAKE_UNITS = 5;

export type IngestOutcome =
  | {
      action: "BET_CREATED";
      status: 201;
      reply: string;
      bet: Prisma.BetGetPayload<{ include: { selections: true } }>;
    }
  | { action: "DUPLICATE" | "POSSIBLE_DUPLICATE"; status: 200; reply: string; betId: string }
  | { action: "NEEDS_INFO"; status: 422; reply: string; missing: string[] };

type PreparedSelection = Prisma.BetSelectionCreateWithoutBetInput;

function needsInfo(missing: string[], reply: string): IngestOutcome {
  return { action: "NEEDS_INFO", status: 422, reply, missing };
}

function describeSelection(sel: IncomingSelection): string {
  return [sel.matchName, sel.teamName ?? sel.playerName, sel.market, sel.lineValue, sel.odd ? `@${sel.odd}` : null]
    .filter((v) => v !== null && v !== undefined && v !== "")
    .join(" ");
}

/** Completa matchName/market quando a IA leu só parte (ex.: "Over 8.5 escanteios Flamengo"). */
function completeSelection(sel: IncomingSelection): IncomingSelection | null {
  const matchName =
    sel.matchName ||
    (sel.homeTeam && sel.awayTeam ? `${sel.homeTeam} x ${sel.awayTeam}` : null) ||
    sel.teamName ||
    sel.playerName;
  const category = (sel.marketCategory ?? "OUTROS") as MarketCategory;
  const market =
    sel.market ||
    (category !== "OUTROS"
      ? [CATEGORY_LABELS[category], sel.lineValue ?? null, sel.teamName ?? sel.playerName ?? null]
          .filter((v) => v !== null && v !== "")
          .join(" ")
      : null);
  if (!matchName || !market) return null;
  return { ...sel, matchName, market, marketCategory: category };
}

function selectionFingerprint(sel: { matchName: string; market: string }) {
  return `${normalizeEntityName(sel.matchName)}|${normalizeEntityName(sel.market)}`;
}

/** Mesmo usuário, mesma stake/odd e mesmas seleções há pouco tempo, com outro id de mensagem. */
async function findRecentTwin(params: {
  userId: string;
  stake: number;
  totalOdd: number;
  selections: PreparedSelection[];
}) {
  const since = new Date(Date.now() - DUPLICATE_WINDOW_MINUTES * 60_000);
  const candidates = await prisma.bet.findMany({
    where: {
      userId: params.userId,
      createdAt: { gte: since },
      stake: new Prisma.Decimal(params.stake),
      totalOdd: new Prisma.Decimal(params.totalOdd),
    },
    select: { id: true, selections: { select: { matchName: true, market: true } } },
  });
  const wanted = params.selections.map(selectionFingerprint).sort().join("#");
  return candidates.find((c) => c.selections.map(selectionFingerprint).sort().join("#") === wanted) ?? null;
}

function createdReply(params: {
  bet: Prisma.BetGetPayload<{ include: { selections: true } }>;
  bankrollMatch: BankrollMatch;
  units: number;
  /** Banca no estilo Avulso: responde em % no lugar de unidades. */
  weight: AvulsoBetWeight | null;
}): string {
  const { bet, bankrollMatch, units, weight } = params;
  const bankroll = bankrollMatch.bankroll;
  const where =
    bankroll.type === "TIPSTER" && bankroll.tipsterName
      ? `*${bankroll.name}* (tipster ${bankroll.tipsterName})`
      : `*${bankroll.name}*`;

  const lines = [
    `✅ *Aposta registrada* · ${BET_TYPE_LABELS[bet.type]} ${formatOdd(Number(bet.totalOdd))}`,
    `Banca: ${where}`,
    `Stake: ${formatBRL(Number(bet.stake))} (${weight ? formatWeight(weight) : formatUnits(units)}) · Retorno: ${formatBRL(Number(bet.potentialReturn))}`,
    ...bet.selections.map(
      (s, i) => `${i + 1}. ${s.matchName}: ${s.market}${s.odd ? ` ${formatOdd(Number(s.odd))}` : ""}`
    ),
  ];
  if (bankrollMatch.unknownTipster) {
    lines.push(
      `⚠️ "${bankrollMatch.unknownTipster}" não tem banca cadastrada; salvei na ${bankroll.name}. Crie a banca do tipster no painel para separar.`
    );
  }
  if (weight) {
    if (weight.pctAvailable === null) {
      lines.push("⚠️ Sem saldo de aporte. Adicione o aporte de hoje no painel para o % ficar certo.");
    } else if (weight.pctAvailable > 100) {
      lines.push(`⚠️ Aposta acima do saldo disponível (${formatPct(weight.pctAvailable)}). Se aportou de novo, registre no painel.`);
    }
  } else if (units >= HIGH_STAKE_UNITS) lines.push(`⚠️ Stake alta: ${formatUnits(units)}. Confira se está certo.`);
  lines.push("Para liquidar, use o painel. Responda *pendentes* para ver os abertos.");
  return lines.join("\n");
}

export async function ingestBet(params: {
  userId: string;
  externalMessageId: string;
  channel: BetSource;
  mediaType: MediaType;
  bet: IncomingBet;
  bankrollMatch: BankrollMatch;
}): Promise<IngestOutcome> {
  const { userId, externalMessageId, channel, mediaType, bet, bankrollMatch } = params;
  const bankroll: Bankroll = bankrollMatch.bankroll;
  // No Avulso não existe unidade: "1u" não vira R$ e a resposta sai em %.
  const isAvulso = (await getAvulsoBankrollId(userId)) === bankroll.id;
  const unitValue = isAvulso ? 0 : Number(bankroll.unitValue);

  // 1. Seleções
  if (bet.selections.length === 0) {
    return needsInfo(
      ["selections"],
      "Não consegui ler as seleções do bilhete. Mande um print mais nítido ou escreva assim:\n*Flamengo x Palmeiras, over 8.5 escanteios @1.85, R$ 50*"
    );
  }

  // 2. Confiança da IA
  if (bet.confidence !== null && bet.confidence !== undefined && bet.confidence < MIN_AI_CONFIDENCE) {
    return needsInfo(
      ["confidence"],
      [
        "🤔 Não tenho certeza da leitura. Entendi:",
        ...bet.selections.map((s, i) => `${i + 1}. ${describeSelection(s) || "?"}`),
        bet.stake ? `Stake: ${formatBRL(bet.stake)}` : "",
        "Se estiver certo, reenvie em texto para eu gravar.",
      ]
        .filter(Boolean)
        .join("\n")
    );
  }

  const completed = bet.selections.map(completeSelection);
  const incompleteIdx = completed.findIndex((s) => s === null);
  if (incompleteIdx >= 0) {
    return needsInfo(
      ["selections.matchName", "selections.market"],
      `Faltou o jogo ou o mercado da seleção ${incompleteIdx + 1} (${describeSelection(bet.selections[incompleteIdx]) || "vazia"}). Reenvie com o jogo e o mercado, ex.: *Flamengo x Palmeiras, mais de 2.5 gols*.`
    );
  }

  // 3. Stake (R$ ou unidades da banca escolhida)
  const stake =
    bet.stake && bet.stake > 0
      ? round2(bet.stake)
      : bet.stakeUnits && bet.stakeUnits > 0 && unitValue > 0
        ? round2(bet.stakeUnits * unitValue)
        : null;
  if (!stake) {
    return needsInfo(["stake"], isAvulso
        ? "Faltou o valor apostado em reais. Reenvie com o valor, ex.: *R$ 7*."
        : "Faltou o valor apostado. Reenvie com o valor, ex.: *R$ 50* ou *1u*.");
  }
  if (stake > MAX_STAKE) {
    return needsInfo(["stake"], `Valor de ${formatBRL(stake)} parece errado. Confira e reenvie.`);
  }

  // 4. Odd total: informada, ou produto das odds (fora de Criar Aposta)
  const selections = (completed as IncomingSelection[]).map((sel, i) =>
    buildSelectionCreateData({ ...sel, status: "PENDING" }, i)
  );
  const legOdds = completed.map((s) => s?.odd ?? null);
  let totalOdd = bet.totalOdd ?? null;
  if (!totalOdd && !bet.isBetBuilder && legOdds.every((o): o is number => typeof o === "number" && o >= 1)) {
    totalOdd = round2(legOdds.reduce((acc, o) => acc * o, 1));
  }
  if (!totalOdd) {
    return needsInfo(
      ["totalOdd"],
      bet.isBetBuilder
        ? "Faltou a odd total do Criar Aposta. Reenvie com a odd, ex.: *@3.40*."
        : "Faltou a odd. Reenvie com a odd total ou a odd de cada seleção, ex.: *@1.85*."
    );
  }
  if (totalOdd < 1.01 || totalOdd > MAX_ODD) {
    return needsInfo(["totalOdd"], `Odd ${totalOdd} parece errada. Confira e reenvie.`);
  }
  totalOdd = round2(totalOdd);

  // 5. Mesmo bilhete enviado de novo (print + texto, áudio repetido…)
  if (!bet.allowDuplicate) {
    const twin = await findRecentTwin({ userId, stake, totalOdd, selections });
    if (twin) {
      return {
        action: "POSSIBLE_DUPLICATE",
        status: 200,
        betId: twin.id,
        reply: `🔁 Esse bilhete (${formatBRL(stake)} ${formatOdd(totalOdd)}) já foi registrado há menos de ${DUPLICATE_WINDOW_MINUTES} min, então não gravei de novo. Se for outra aposta igual, registre pelo painel.`,
      };
    }
  }

  const units = calculateUnits(stake, unitValue);
  const type = classifyBetType(selections.length, bet.isBetBuilder);

  try {
    const { row: created, weight } = await prisma.$transaction(async (tx) => {
      await lockAvulso(tx, userId);
      const row = await tx.bet.create({
        data: {
          userId,
          bankrollId: bankroll.id,
          externalMessageId,
          type,
          stake: new Prisma.Decimal(stake),
          units: isAvulso ? null : new Prisma.Decimal(units),
          totalOdd: new Prisma.Decimal(totalOdd),
          potentialReturn: new Prisma.Decimal(round2(stake * totalOdd)),
          status: "PENDING",
          bookmaker: bet.bookmaker,
          receiptUrl: bet.receiptUrl,
          source: channel,
          mediaType,
          selections: { create: selections },
        },
        include: { selections: { orderBy: { id: "asc" } } },
      });
      const weight = isAvulso ? await saveBetWeight(tx, userId, row.id, stake) : null;

      await tx.user.update({ where: { id: userId }, data: { lastInteractionAt: new Date() } });
      await tx.crmLog.create({
        data: {
          userId,
          event: "BET_INGESTED_N8N",
          metadata: {
            betId: row.id,
            source: channel,
            mediaType,
            type,
            selectionsCount: selections.length,
            bankrollId: bankroll.id,
            bankrollMatchedBy: bankrollMatch.matchedBy,
          },
        },
      });
      return { row, weight };
    });

    return {
      action: "BET_CREATED",
      status: 201,
      bet: created,
      reply: createdReply({ bet: created, bankrollMatch, units, weight }),
    };
  } catch (error) {
    // Duas entregas simultâneas da mesma mensagem: a segunda bate no índice único.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const existing = await prisma.bet.findUnique({ where: { externalMessageId }, select: { id: true } });
      if (existing) {
        return { action: "DUPLICATE", status: 200, betId: existing.id, reply: "Esse bilhete já foi registrado. ✅" };
      }
    }
    throw error;
  }
}
