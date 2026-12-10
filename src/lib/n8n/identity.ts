import type { BetSource, Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";

/**
 * Identificação do remetente do WhatsApp/Telegram (Etapa 4).
 *
 * - WhatsApp: telefone gravado só com dígitos e DDI (ex.: "5511998123411").
 *   A busca tolera "+55 (11) 99812-3411", número sem DDI e o 9º dígito ausente
 *   (contas antigas do WhatsApp Business chegam sem ele).
 * - Telegram: `telegramId` é o id numérico do usuário (`message.from.id`), não o @username.
 * - Vínculo: o usuário manda `vincular SAB-XXXX` (código do painel) uma única vez.
 */

export const LINK_CODE_REGEX = /\bSAB-[A-Z0-9]{4}\b/i;

export const botUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  // Campos da regra de acesso (src/lib/billing): plano, status, vencimento e bloqueio.
  plan: true,
  subscriptionStatus: true,
  billingCycle: true,
  currentPeriodEnd: true,
  trialEndsAt: true,
  blockedAt: true,
  blockReason: true,
  linkCode: true,
  whatsappPhone: true,
  telegramId: true,
} satisfies Prisma.UserSelect;

export type BotUser = Prisma.UserGetPayload<{ select: typeof botUserSelect }>;

/** Só dígitos, com DDI 55 quando o número parece brasileiro sem DDI (10 ou 11 dígitos). */
export function normalizePhone(raw?: string | null): string | null {
  if (!raw) return null;
  // Remove sufixos do WhatsApp (ex.: "5511999999999@s.whatsapp.net").
  const digits = raw.split("@")[0].replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) return null;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

/** Variações aceitas na busca: com/sem "+", com/sem DDI, com/sem o 9º dígito do celular. */
export function phoneCandidates(raw?: string | null): string[] {
  const phone = normalizePhone(raw);
  if (!phone) return [];
  const set = new Set<string>([phone]);

  if (phone.startsWith("55")) {
    const local = phone.slice(2); // DDD + número
    const ddd = local.slice(0, 2);
    const number = local.slice(2);
    const variants = [local];
    if (number.length === 9 && number.startsWith("9")) variants.push(ddd + number.slice(1));
    if (number.length === 8) variants.push(`${ddd}9${number}`);
    for (const v of variants) {
      set.add(v);
      set.add(`55${v}`);
    }
  }
  for (const v of [...set]) set.add(`+${v}`);
  return [...set];
}

export function normalizeTelegramId(raw?: string | number | null): string | null {
  if (raw === undefined || raw === null) return null;
  const value = String(raw).trim();
  return /^-?\d{3,20}$/.test(value) ? value : null;
}

export interface SenderInfo {
  channel: BetSource;
  phone: string | null;
  telegramId: string | null;
  /** Só no formato legado (`identifier`): aceita também o código SAB-XXXX direto. */
  legacyLinkCode: string | null;
}

export async function findUserBySender(sender: SenderInfo): Promise<BotUser | null> {
  const or: Prisma.UserWhereInput[] = [];
  if (sender.telegramId) or.push({ telegramId: sender.telegramId });
  const phones = phoneCandidates(sender.phone);
  if (phones.length > 0) or.push({ whatsappPhone: { in: phones } });
  if (sender.legacyLinkCode) or.push({ linkCode: sender.legacyLinkCode.toUpperCase() });
  if (or.length === 0) return null;

  return prisma.user.findFirst({ where: { OR: or }, select: botUserSelect });
}

export function extractLinkCode(text?: string | null): string | null {
  const match = text?.match(LINK_CODE_REGEX);
  return match ? match[0].toUpperCase() : null;
}

export type LinkResult =
  | { ok: true; user: BotUser; previousUserId: string | null }
  | { ok: false; reason: "CODE_NOT_FOUND" | "NO_SENDER_ID" };

/**
 * Vincula o telefone/Telegram do remetente à conta dona do código SAB-XXXX.
 * Quem tem o código (visível só no painel logado) é o dono da conta, então o
 * vínculo é refeito se o número já estava em outra conta ou se a conta já
 * tinha outro número.
 */
export async function linkSenderToCode(sender: SenderInfo, linkCode: string): Promise<LinkResult> {
  const field = sender.channel === "TELEGRAM" ? "telegramId" : "whatsappPhone";
  const value = sender.channel === "TELEGRAM" ? sender.telegramId : normalizePhone(sender.phone);
  if (!value) return { ok: false, reason: "NO_SENDER_ID" };

  const owner = await prisma.user.findUnique({
    where: { linkCode: linkCode.toUpperCase() },
    select: { id: true },
  });
  if (!owner) return { ok: false, reason: "CODE_NOT_FOUND" };

  return prisma.$transaction(async (tx) => {
    // O campo é único: solta o número de outra conta antes de gravar.
    const holderWhere: Prisma.UserWhereInput =
      field === "telegramId"
        ? { telegramId: value, NOT: { id: owner.id } }
        : { whatsappPhone: { in: phoneCandidates(value) }, NOT: { id: owner.id } };
    const previous = await tx.user.findFirst({ where: holderWhere, select: { id: true } });
    if (previous) {
      await tx.user.update({ where: { id: previous.id }, data: { [field]: null } });
    }

    const user = await tx.user.update({
      where: { id: owner.id },
      data: { [field]: value },
      select: botUserSelect,
    });

    await tx.crmLog.create({
      data: {
        userId: owner.id,
        event: "BOT_LINKED",
        metadata: { channel: sender.channel, movedFromUserId: previous?.id ?? null },
      },
    });

    return { ok: true as const, user, previousUserId: previous?.id ?? null };
  });
}
