import { NextRequest, NextResponse } from "next/server";
import { Prisma, type BetSource, type BetType } from "@prisma/client";
import { logServerError } from "@/lib/log";
import prisma from "@/lib/prisma";
import { jsonError, requireApiUser } from "@/lib/api-session";
import {
  BetValidationError,
  MARKET_CATEGORIES,
  betInclude,
  deriveSettlement,
  isBetStatus,
  parseSelections,
  round2,
  settlementToData,
  toNumber,
} from "@/lib/bets";
import { betBodySchema, parseJsonBody } from "@/lib/bet-input";
import { normalizeEntityName } from "@/lib/normalize";
import { calculateUnits, classifyBetType } from "@/lib/utils";
import { getAvulsoBankrollId, lockAvulso, saveBetWeight } from "@/lib/avulso-server";
import { ALL_BANKROLLS } from "@/lib/view-types";

const BET_TYPES: readonly BetType[] = ["SIMPLES", "DUPLA", "TRIPLA", "MULTIPLA", "CRIAR_APOSTA"];
const BET_SOURCES: readonly BetSource[] = ["WEB", "WHATSAPP", "TELEGRAM"];

function parseDate(value: string | null, endOfDay = false): Date | undefined {
  if (!value) return undefined;
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) {
    throw new BetValidationError(`Data inválida: ${value}`);
  }
  if (endOfDay && /^\d{4}-\d{2}-\d{2}$/.test(value)) date.setHours(23, 59, 59, 999);
  return date;
}

/**
 * GET /api/bets — lista os bilhetes do usuário logado.
 * Filtros (query): status, type, source, bankrollId (id ou "all"), marketCategory,
 * team, player, from, to (YYYY-MM-DD ou ISO), page, pageSize (máx. 100).
 */
export async function GET(req: NextRequest) {
  const session = await requireApiUser(req.headers);
  if (!session.ok) return session.response;

  try {
    const q = req.nextUrl.searchParams;
    const where: Prisma.BetWhereInput = { userId: session.user.id };

    const status = q.get("status");
    if (status) {
      if (!isBetStatus(status)) throw new BetValidationError("status inválido.");
      where.status = status;
    }
    const type = q.get("type");
    if (type) {
      if (!BET_TYPES.includes(type as BetType)) throw new BetValidationError("type inválido.");
      where.type = type as BetType;
    }
    const source = q.get("source");
    if (source) {
      if (!BET_SOURCES.includes(source as BetSource)) throw new BetValidationError("source inválido.");
      where.source = source as BetSource;
    }
    // "all" (ou ausente) = Todas as Bancas.
    const bankrollId = q.get("bankrollId")?.slice(0, 64);
    if (bankrollId && bankrollId !== ALL_BANKROLLS) where.bankrollId = bankrollId;

    const from = parseDate(q.get("from"));
    const to = parseDate(q.get("to"), true);
    if (from || to) where.createdAt = { gte: from, lte: to };

    const selectionFilter: Prisma.BetSelectionWhereInput = {};
    const marketCategory = q.get("marketCategory");
    if (marketCategory) {
      if (!MARKET_CATEGORIES.includes(marketCategory as never)) {
        throw new BetValidationError("marketCategory inválida.");
      }
      selectionFilter.marketCategory = marketCategory as (typeof MARKET_CATEGORIES)[number];
    }
    const team = q.get("team");
    if (team) selectionFilter.normalizedTeamName = normalizeEntityName(team.slice(0, 80));
    const player = q.get("player");
    if (player) selectionFilter.normalizedPlayerName = normalizeEntityName(player.slice(0, 80));
    if (Object.keys(selectionFilter).length > 0) {
      where.selections = { some: selectionFilter };
    }

    const page = Math.max(1, Number(q.get("page")) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(q.get("pageSize")) || 20));

    const [items, total] = await prisma.$transaction([
      prisma.bet.findMany({
        where,
        include: betInclude,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.bet.count({ where }),
    ]);

    return NextResponse.json({ items, total, page, pageSize });
  } catch (error) {
    if (error instanceof BetValidationError) return jsonError(error.message, error.status);
    logServerError("[api/bets GET]", error);
    return jsonError("Erro interno ao listar apostas.", 500);
  }
}

/**
 * POST /api/bets — cria um bilhete pelo painel (source WEB; mediaType IMAGE com `fromImage`, senão MANUAL).
 * Body: { stake, totalOdd?, bankrollId?, bookmaker?, receiptUrl?, isBetBuilder?, fromImage?, selections[] }
 * totalOdd pode ser omitida quando todas as seleções têm odd (fora de Bet Builder).
 * Seleções podem vir já liquidadas; o status do bilhete é derivado delas.
 */
export async function POST(req: NextRequest) {
  const session = await requireApiUser(req.headers);
  if (!session.ok) return session.response;
  // Registro manual pelo site é recurso do plano Free: vale também para conta bloqueada.
  const { user } = session;

  try {
    const body = await parseJsonBody(req, betBodySchema);

    const stake = Number(body.stake);
    if (!Number.isFinite(stake) || stake <= 0) {
      throw new BetValidationError("Informe stake > 0.");
    }

    const selections = parseSelections(body.selections);
    const isBetBuilder = Boolean(body.isBetBuilder);

    let totalOdd = Number(body.totalOdd);
    if (body.totalOdd === undefined || body.totalOdd === null || body.totalOdd === "") {
      const odds = selections.map((s) => toNumber(s.odd as Prisma.Decimal | null));
      if (isBetBuilder || odds.some((o) => o === null)) {
        throw new BetValidationError(
          "Informe totalOdd (obrigatória em Criar Aposta ou quando alguma seleção não tem odd)."
        );
      }
      totalOdd = round2(odds.reduce<number>((acc, o) => acc * (o as number), 1));
    }
    if (!Number.isFinite(totalOdd) || totalOdd < 1) {
      throw new BetValidationError("totalOdd deve ser >= 1.");
    }

    const bankroll = await prisma.bankroll.findFirst({
      where:
        typeof body.bankrollId === "string" && body.bankrollId
          ? { id: body.bankrollId, userId: user.id }
          : { userId: user.id },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    });
    if (!bankroll) {
      return jsonError("Banca não encontrada para este usuário.", 404);
    }

    const settlement = deriveSettlement({
      stake,
      totalOdd,
      selections: selections.map((s) => ({
        status: s.status ?? "PENDING",
        odd: toNumber(s.odd as Prisma.Decimal | null),
      })),
    });

    const bet = await prisma.$transaction(async (tx) => {
      await lockAvulso(tx, user.id);
      // Avulso não tem unidade: o peso da aposta é a % gravada logo abaixo.
      const isAvulso = (await getAvulsoBankrollId(user.id, tx)) === bankroll.id;
      const created = await tx.bet.create({
        data: {
          userId: user.id,
          bankrollId: bankroll.id,
          type: classifyBetType(selections.length, isBetBuilder),
          stake: new Prisma.Decimal(stake),
          units: isAvulso ? null : new Prisma.Decimal(calculateUnits(stake, bankroll.unitValue.toNumber())),
          totalOdd: new Prisma.Decimal(totalOdd),
          potentialReturn: new Prisma.Decimal(round2(stake * totalOdd)),
          ...settlementToData(settlement),
          bookmaker: typeof body.bookmaker === "string" ? body.bookmaker.trim() || null : null,
          receiptUrl: typeof body.receiptUrl === "string" ? body.receiptUrl.trim() || null : null,
          source: "WEB",
          mediaType: body.fromImage ? "IMAGE" : "MANUAL",
          selections: { create: selections },
        },
        include: betInclude,
      });
      if (isAvulso) await saveBetWeight(tx, user.id, created.id, stake);

      await tx.user.update({
        where: { id: user.id },
        data: { lastInteractionAt: new Date() },
      });

      await tx.crmLog.create({
        data: {
          userId: user.id,
          event: "BET_CREATED_WEB",
          metadata: {
            betId: created.id,
            type: created.type,
            selectionsCount: selections.length,
            fromImage: Boolean(body.fromImage),
          },
        },
      });

      return created;
    });

    return NextResponse.json({ ok: true, bet }, { status: 201 });
  } catch (error) {
    if (error instanceof BetValidationError) return jsonError(error.message, error.status);
    logServerError("[api/bets POST]", error);
    return jsonError("Erro interno ao criar aposta.", 500);
  }
}
