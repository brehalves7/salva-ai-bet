import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { jsonError, requireApiUser } from "@/lib/api-session";
import { firstZodMessage } from "@/lib/bankrolls";

const querySchema = z.object({
  channel: z.enum(["WHATSAPP", "TELEGRAM"], { error: "Canal inválido (use WHATSAPP ou TELEGRAM)." }),
});

/**
 * DELETE /api/account/channels?channel=WHATSAPP|TELEGRAM — desvincula o bot.
 * LGPD art. 18, VI e IX: o titular apaga o telefone/Telegram e revoga o uso
 * do canal. Para vincular de novo basta mandar `vincular SAB-XXXX` no chat.
 */
export async function DELETE(req: NextRequest) {
  const session = await requireApiUser(req.headers);
  if (!session.ok) return session.response;

  const parsed = querySchema.safeParse({ channel: req.nextUrl.searchParams.get("channel") });
  if (!parsed.success) return jsonError(firstZodMessage(parsed.error), 400);
  const { channel } = parsed.data;

  try {
    await prisma.$transaction([
      prisma.user.update({
        where: { id: session.user.id },
        data: channel === "WHATSAPP" ? { whatsappPhone: null } : { telegramId: null },
      }),
      prisma.crmLog.create({
        data: { userId: session.user.id, event: "BOT_UNLINKED", metadata: { channel } },
      }),
    ]);
    return NextResponse.json({ ok: true, channel });
  } catch (error) {
    console.error("[api/account/channels DELETE] Error:", error);
    return jsonError("Erro interno ao desvincular o canal.", 500);
  }
}
