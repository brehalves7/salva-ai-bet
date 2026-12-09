import prisma from "@/lib/prisma";
import type { SenderInfo } from "@/lib/n8n/identity";

/**
 * Freio contra força bruta no `vincular SAB-XXXX`.
 *
 * O código tem 4 símbolos (~1 milhão de combinações). Sem limite, qualquer
 * pessoa no WhatsApp/Telegram poderia testar códigos até cair na conta de
 * alguém e ler o resumo da banca dela pelo bot. Cada remetente pode errar
 * `MAX_FAILURES` vezes por janela; depois disso nem o código certo é aceito
 * até a janela vencer.
 *
 * O contador usa a tabela `Verification` do Better Auth (identifier/value/
 * expiresAt), então não precisa de migration.
 */
const MAX_FAILURES = 5;
const WINDOW_MS = 60 * 60 * 1000;
const PREFIX = "bot-link-fail:";

function keyFor(sender: SenderInfo): string | null {
  const id = sender.channel === "TELEGRAM" ? sender.telegramId : sender.phone;
  return id ? `${PREFIX}${sender.channel}:${id}` : null;
}

async function current(key: string) {
  return prisma.verification.findFirst({
    where: { identifier: key, expiresAt: { gt: new Date() } },
    orderBy: { expiresAt: "desc" },
  });
}

/** true quando o remetente já errou demais na janela atual. */
export async function isLinkBlocked(sender: SenderInfo): Promise<boolean> {
  const key = keyFor(sender);
  if (!key) return false;
  const row = await current(key);
  return row !== null && Number(row.value) >= MAX_FAILURES;
}

/** Soma uma tentativa errada (e limpa contadores vencidos de quem quer que seja). */
export async function registerLinkFailure(sender: SenderInfo): Promise<void> {
  const key = keyFor(sender);
  if (!key) return;
  const now = new Date();
  await prisma.verification.deleteMany({
    where: { identifier: { startsWith: PREFIX }, expiresAt: { lte: now } },
  });
  const row = await current(key);
  if (row) {
    await prisma.verification.update({
      where: { id: row.id },
      data: { value: String(Number(row.value) + 1) },
    });
  } else {
    await prisma.verification.create({
      data: { identifier: key, value: "1", expiresAt: new Date(now.getTime() + WINDOW_MS) },
    });
  }
}

/** Vínculo deu certo: zera o contador do remetente. */
export async function clearLinkFailures(sender: SenderInfo): Promise<void> {
  const key = keyFor(sender);
  if (!key) return;
  await prisma.verification.deleteMany({ where: { identifier: key } });
}
