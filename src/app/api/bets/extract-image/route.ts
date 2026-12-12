import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { jsonError, requireApiUser } from "@/lib/api-session";
import {
  BetImageError,
  assertImageFile,
  extractBetFromImage,
  isBetImageAiConfigured,
} from "@/lib/bet-image";

/** Leituras por usuário em 24h (protege o custo da IA). */
const DAILY_LIMIT = Math.max(1, Number(process.env.BET_IMAGE_DAILY_LIMIT) || 30);

export const maxDuration = 60;

/** GET /api/bets/extract-image — diz ao painel se a leitura automática está ligada. */
export async function GET(req: NextRequest) {
  const session = await requireApiUser(req.headers);
  if (!session.ok) return session.response;
  return NextResponse.json({ available: isBetImageAiConfigured(), dailyLimit: DAILY_LIMIT });
}

/**
 * POST /api/bets/extract-image (multipart, campo `file`) — lê o print do
 * bilhete e devolve um rascunho para revisão. Não grava aposta: quem salva é
 * o POST /api/bets depois que o usuário confere os campos.
 * Disponível no Free (o registro manual pelo site é recurso Free).
 */
export async function POST(req: NextRequest) {
  const session = await requireApiUser(req.headers);
  if (!session.ok) return session.response;
  const userId = session.user.id;

  try {
    if (!isBetImageAiConfigured()) {
      throw new BetImageError(
        "Leitura automática indisponível no momento. Preencha a aposta manualmente.",
        503,
        "AI_UNAVAILABLE"
      );
    }

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const used = await prisma.crmLog.count({
      where: { userId, event: "BET_IMAGE_READ", createdAt: { gte: since } },
    });
    if (used >= DAILY_LIMIT) {
      throw new BetImageError(
        `Você atingiu o limite de ${DAILY_LIMIT} leituras por imagem em 24h. Preencha manualmente por enquanto.`,
        429,
        "DAILY_LIMIT"
      );
    }

    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    assertImageFile(file);

    const draft = await extractBetFromImage(file);

    await prisma.crmLog.create({
      data: {
        userId,
        event: "BET_IMAGE_READ",
        metadata: {
          legs: draft.legs.length,
          partial: draft.partial,
          sports: [...new Set(draft.legs.map((l) => l.sport))],
        },
      },
    });

    return NextResponse.json({ draft });
  } catch (error) {
    if (error instanceof BetImageError) {
      return jsonError(error.message, error.status, { code: error.code });
    }
    console.error("[api/bets/extract-image POST] Error:", error);
    return jsonError("Erro interno ao ler a imagem. Preencha manualmente.", 500, { code: "INTERNAL" });
  }
}
