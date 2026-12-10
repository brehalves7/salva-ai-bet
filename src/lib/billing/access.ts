import type { BillingCycle, Plan, SubscriptionStatus } from "@prisma/client";

/**
 * Regra central de acesso (pura, sem Prisma): decide se o usuário tem os
 * recursos pagos agora e monta a mensagem padrão de bloqueio para o site e
 * para o WhatsApp/Telegram. A gravação do bloqueio fica em `./server.ts`.
 *
 * Bloqueio D+1: o plano PAID vale até o fim do dia de `currentPeriodEnd`
 * (fuso de Brasília). Sem renovação, a partir de 00:00 do dia seguinte o
 * acesso pago trava com motivo de inadimplência.
 */

export const BR_TIMEZONE = "America/Sao_Paulo";

/** Estado exibido em todo o produto (badge, admin, bot). */
export type AccessState = "ACTIVE" | "TRIAL" | "FREE" | "BLOCKED" | "CANCELED";

export const ACCESS_STATE_LABELS: Record<AccessState, string> = {
  ACTIVE: "Pro",
  TRIAL: "Teste",
  FREE: "Free",
  BLOCKED: "Bloqueado",
  CANCELED: "Cancelado",
};

/** Recursos que exigem plano pago (ou teste dentro do prazo). */
export const PAID_FEATURES = {
  BOT: "Registro pelo WhatsApp e Telegram",
  RADAR: "Radar de Jogos com aderência ao seu perfil",
  MATCH_ANALYSIS: "Análise profunda de confronto",
  MULTI_BANKROLL: "Múltiplas bancas e Auditoria de Tipsters",
  PAID_CONTENT: "Livros e cursos inclusos no plano",
} as const;

export type PaidFeature = keyof typeof PAID_FEATURES;

export interface AccessInput {
  role?: string | null;
  plan: Plan;
  subscriptionStatus: SubscriptionStatus;
  billingCycle?: BillingCycle | null;
  currentPeriodEnd: Date | string | null;
  trialEndsAt: Date | string | null;
  blockedAt?: Date | string | null;
  blockReason?: string | null;
}

export interface Access {
  state: AccessState;
  /** Libera os recursos de `PAID_FEATURES` (admins sempre têm). */
  hasPaidAccess: boolean;
  /** PAID + ACTIVE com vencimento passado: precisa gravar BLOCKED no banco. */
  needsAutoBlock: boolean;
  /** Status efetivo, já com o D+1 aplicado (base do MRR). */
  effectiveStatus: SubscriptionStatus;
  currentPeriodEnd: string | null;
  trialEndsAt: string | null;
  blockedAt: string | null;
  blockReason: string | null;
  /** Dias até o vencimento (pago) ou fim do teste; null sem data. */
  daysLeft: number | null;
}

const toDate = (value: Date | string | null | undefined) =>
  value ? (value instanceof Date ? value : new Date(value)) : null;

const dayKeyFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: BR_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const brDateFmt = new Intl.DateTimeFormat("pt-BR", {
  timeZone: BR_TIMEZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

/** Dia civil em Brasília, "YYYY-MM-DD". */
export function brDayKey(date: Date): string {
  return dayKeyFmt.format(date);
}

export function formatBrDate(date: Date | string | null | undefined): string {
  const d = toDate(date);
  return d ? brDateFmt.format(d) : "—";
}

/**
 * Início do dia atual em Brasília (UTC-3, sem horário de verão desde 2019).
 * Todo vencimento anterior a este instante já está em D+1.
 */
export function startOfBrToday(now: Date = new Date()): Date {
  const [y, m, d] = brDayKey(now).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 3, 0, 0, 0));
}

/** true quando hoje (Brasília) já é posterior ao dia do vencimento. */
export function isPastDue(periodEnd: Date, now: Date = new Date()): boolean {
  return brDayKey(now) > brDayKey(periodEnd);
}

export function overdueBlockReason(periodEnd: Date): string {
  return `Inadimplência: plano venceu em ${formatBrDate(periodEnd)} e não foi renovado (bloqueio D+1).`;
}

function daysUntil(target: Date, now: Date): number {
  const [ty, tm, td] = brDayKey(target).split("-").map(Number);
  const [ny, nm, nd] = brDayKey(now).split("-").map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(ny, nm - 1, nd)) / 86_400_000);
}

export function evaluateAccess(input: AccessInput, now: Date = new Date()): Access {
  const periodEnd = toDate(input.currentPeriodEnd);
  const trialEnd = toDate(input.trialEndsAt);
  const isAdmin = input.role === "ADMIN";
  const base = {
    currentPeriodEnd: periodEnd?.toISOString() ?? null,
    trialEndsAt: trialEnd?.toISOString() ?? null,
    blockedAt: toDate(input.blockedAt)?.toISOString() ?? null,
    blockReason: input.blockReason ?? null,
    needsAutoBlock: false,
  };

  if (input.subscriptionStatus === "BLOCKED") {
    return { ...base, state: "BLOCKED", effectiveStatus: "BLOCKED", hasPaidAccess: isAdmin, daysLeft: null };
  }

  if (input.plan === "PAID" && input.subscriptionStatus === "ACTIVE") {
    if (periodEnd && isPastDue(periodEnd, now)) {
      return {
        ...base,
        state: "BLOCKED",
        effectiveStatus: "BLOCKED",
        hasPaidAccess: isAdmin,
        needsAutoBlock: true,
        blockedAt: now.toISOString(),
        blockReason: overdueBlockReason(periodEnd),
        daysLeft: null,
      };
    }
    return {
      ...base,
      state: "ACTIVE",
      effectiveStatus: "ACTIVE",
      hasPaidAccess: true,
      daysLeft: periodEnd ? daysUntil(periodEnd, now) : null,
    };
  }

  // Teste grátis (cadastro ou "+N dias" do admin) vale para FREE e CANCELED.
  if (trialEnd && trialEnd.getTime() >= now.getTime()) {
    return {
      ...base,
      state: "TRIAL",
      effectiveStatus: input.subscriptionStatus,
      hasPaidAccess: true,
      daysLeft: daysUntil(trialEnd, now),
    };
  }

  const state: AccessState = input.subscriptionStatus === "CANCELED" ? "CANCELED" : "FREE";
  return { ...base, state, effectiveStatus: input.subscriptionStatus, hasPaidAccess: isAdmin, daysLeft: null };
}

export type MessageChannel = "web" | "chat";

/**
 * Mensagem padrão quando um recurso pago é negado. Mesmo texto-base no site e
 * no WhatsApp/Telegram; no chat vai com o link do painel e formatação do app.
 */
export function accessDeniedMessage(
  access: Access,
  channel: MessageChannel,
  panelUrl = "o painel"
): string {
  const renew = channel === "chat" ? `Renove em ${panelUrl}` : "Renove seu plano";
  const keep = "Seus dados e apostas continuam salvos.";

  if (access.state === "BLOCKED") {
    const isOverdue = access.blockReason?.startsWith("Inadimplência") ?? false;
    const head = channel === "chat" ? "🔒 *Acesso bloqueado.*" : "Acesso Pro bloqueado.";
    const why =
      isOverdue && access.currentPeriodEnd
        ? `Seu plano venceu em ${formatBrDate(access.currentPeriodEnd)} e não houve renovação, então os recursos pagos foram travados no dia seguinte.`
        : access.blockReason
          ? `Motivo: ${access.blockReason.replace(/[.!?]*$/, ".")}`
          : "Os recursos pagos estão travados na sua conta.";
    return `${head} ${why} ${renew} para liberar Radar, análise de confronto e registro pelo chat. ${keep}`;
  }

  const head =
    access.state === "CANCELED"
      ? "Sua assinatura foi cancelada."
      : access.trialEndsAt
        ? "Seu teste grátis terminou."
        : "Este recurso é do plano Pro.";
  const cta = channel === "chat" ? `Assine em ${panelUrl}` : "Assine o Pro";
  return `${head} ${cta} para usar Radar, análise de confronto, múltiplas bancas e o registro pelo WhatsApp/Telegram. ${keep}`;
}
