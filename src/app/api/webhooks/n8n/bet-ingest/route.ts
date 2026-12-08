import { NextRequest, NextResponse } from "next/server";
import {
  BetSource,
  MarketCategory,
  MediaType,
  Prisma,
} from "@prisma/client";
import prisma from "@/lib/prisma";
import { normalizeNullableEntityName } from "@/lib/normalize";
import { calculateUnits, classifyBetType } from "@/lib/utils";

interface IncomingSelection {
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
}

interface BetIngestPayload {
  externalMessageId?: string;
  identifier: string;
  stake: number;
  totalOdd: number;
  bookmaker?: string | null;
  source?: BetSource;
  mediaType?: MediaType;
  receiptUrl?: string | null;
  isBetBuilder?: boolean;
  selections: IncomingSelection[];
}

const VALID_MARKET_CATEGORIES = new Set<MarketCategory>([
  "RESULTADO",
  "GOLS",
  "ESCANTEIOS",
  "CARTOES",
  "JOGADORES",
  "HANDICAP",
  "OUTROS",
]);

const VALID_SOURCES = new Set<BetSource>(["WEB", "WHATSAPP", "TELEGRAM"]);
const VALID_MEDIA_TYPES = new Set<MediaType>([
  "MANUAL",
  "TEXT",
  "IMAGE",
  "AUDIO",
]);

export async function POST(req: NextRequest) {
  try {
    const webhookSecret = req.headers.get("x-webhook-secret");
    const expectedSecret = process.env.N8N_WEBHOOK_SECRET;

    if (!expectedSecret || webhookSecret !== expectedSecret) {
      return NextResponse.json(
        { error: "Não autorizado: segredo do webhook inválido." },
        { status: 401 }
      );
    }

    const body = (await req.json()) as Partial<BetIngestPayload>;

    if (body.externalMessageId) {
      const existingBet = await prisma.bet.findUnique({
        where: { externalMessageId: String(body.externalMessageId) },
        select: { id: true, status: true, type: true },
      });

      if (existingBet) {
        return NextResponse.json(
          {
            ok: true,
            duplicate: true,
            bet: existingBet,
          },
          { status: 200 }
        );
      }
    }

    const identifier = body.identifier?.trim();
    const stake = Number(body.stake);
    const totalOdd = Number(body.totalOdd);
    const selections = Array.isArray(body.selections) ? body.selections : [];

    if (
      !identifier ||
      !Number.isFinite(stake) ||
      stake <= 0 ||
      !Number.isFinite(totalOdd) ||
      totalOdd < 1 ||
      selections.length === 0
    ) {
      return NextResponse.json(
        {
          error:
            "Payload inválido. Informe identifier, stake > 0, totalOdd >= 1 e ao menos 1 seleção.",
        },
        { status: 400 }
      );
    }

    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { whatsappPhone: identifier },
          { telegramId: identifier },
          { linkCode: identifier.toUpperCase() },
        ],
      },
      include: {
        bankrolls: {
          orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
          take: 1,
        },
      },
    });

    if (!user) {
      return NextResponse.json(
        { error: "Usuário não encontrado para o identificador informado." },
        { status: 404 }
      );
    }

    const hasValidStatus =
      user.planStatus === "ACTIVE" || user.planStatus === "TRIAL";
    const isTrialExpired =
      user.planStatus === "TRIAL" &&
      user.trialEndsAt !== null &&
      user.trialEndsAt.getTime() < Date.now();

    if (!hasValidStatus || isTrialExpired) {
      return NextResponse.json(
        {
          error:
            "Assinatura inativa ou período de teste expirado. Regularize seu plano no painel.",
          planStatus: user.planStatus,
        },
        { status: 403 }
      );
    }

    const betType = classifyBetType(selections.length, Boolean(body.isBetBuilder));
    const source: BetSource =
      body.source && VALID_SOURCES.has(body.source) ? body.source : "WHATSAPP";
    const mediaType: MediaType =
      body.mediaType && VALID_MEDIA_TYPES.has(body.mediaType)
        ? body.mediaType
        : "TEXT";
    const potentialReturn = Number((stake * totalOdd).toFixed(2));
    const now = new Date();

    const createdBet = await prisma.$transaction(async (tx) => {
      let bankroll = user.bankrolls[0];
      if (!bankroll) {
        bankroll = await tx.bankroll.create({
          data: {
            userId: user.id,
            name: "Banca Principal",
            initialBalance: new Prisma.Decimal(1000),
            unitValue: new Prisma.Decimal(50),
            currency: "BRL",
            isDefault: true,
          },
        });
      }

      const units = calculateUnits(stake, Number(bankroll.unitValue));

      const bet = await tx.bet.create({
        data: {
          userId: user.id,
          bankrollId: bankroll.id,
          externalMessageId: body.externalMessageId
            ? String(body.externalMessageId)
            : null,
          type: betType,
          stake: new Prisma.Decimal(stake),
          units: new Prisma.Decimal(units),
          totalOdd: new Prisma.Decimal(totalOdd),
          potentialReturn: new Prisma.Decimal(potentialReturn),
          returnAmount: new Prisma.Decimal(0),
          profit: new Prisma.Decimal(0),
          status: "PENDING",
          bookmaker: body.bookmaker?.trim() || null,
          receiptUrl: body.receiptUrl?.trim() || null,
          source,
          mediaType,
          selections: {
            create: selections.map((sel) => {
              const category: MarketCategory =
                sel.marketCategory &&
                VALID_MARKET_CATEGORIES.has(sel.marketCategory)
                  ? sel.marketCategory
                  : "OUTROS";

              return {
                sport: sel.sport?.trim() || "Futebol",
                league: sel.league?.trim() || null,
                matchName: sel.matchName?.trim() || "Evento não informado",
                homeTeam: sel.homeTeam?.trim() || null,
                awayTeam: sel.awayTeam?.trim() || null,
                teamName: sel.teamName?.trim() || null,
                normalizedTeamName: normalizeNullableEntityName(sel.teamName),
                playerName: sel.playerName?.trim() || null,
                normalizedPlayerName: normalizeNullableEntityName(
                  sel.playerName
                ),
                marketCategory: category,
                market: sel.market?.trim() || "Mercado não informado",
                lineValue:
                  sel.lineValue !== undefined &&
                  sel.lineValue !== null &&
                  Number.isFinite(Number(sel.lineValue))
                    ? new Prisma.Decimal(Number(sel.lineValue))
                    : null,
                odd:
                  sel.odd !== undefined &&
                  sel.odd !== null &&
                  Number.isFinite(Number(sel.odd))
                    ? new Prisma.Decimal(Number(sel.odd))
                    : null,
                status: "PENDING",
              };
            }),
          },
        },
        include: {
          selections: true,
        },
      });

      await tx.user.update({
        where: { id: user.id },
        data: { lastInteractionAt: now },
      });

      await tx.crmLog.create({
        data: {
          userId: user.id,
          event: "BET_INGESTED_N8N",
          metadata: {
            betId: bet.id,
            source,
            mediaType,
            type: betType,
            selectionsCount: selections.length,
          },
        },
      });

      return bet;
    });

    return NextResponse.json(
      {
        ok: true,
        duplicate: false,
        bet: createdBet,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[n8n/bet-ingest] Error:", error);
    return NextResponse.json(
      { error: "Erro interno ao ingerir aposta." },
      { status: 500 }
    );
  }
}
