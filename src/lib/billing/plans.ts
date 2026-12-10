import type { BillingCycle, Plan, SubscriptionStatus } from "@prisma/client";

/**
 * Regras de plano e receita. Módulo sem Prisma em runtime: usado nas queries,
 * nas APIs admin, no webhook de billing e nas telas.
 */

export const PLANS = ["FREE", "PAID"] as const satisfies readonly Plan[];
export const BILLING_CYCLES = ["MONTHLY", "ANNUAL"] as const satisfies readonly BillingCycle[];
export const SUBSCRIPTION_STATUSES = [
  "FREE",
  "ACTIVE",
  "BLOCKED",
  "CANCELED",
] as const satisfies readonly SubscriptionStatus[];

export const PLAN_LABELS: Record<Plan, string> = { FREE: "Free", PAID: "Pagante" };

export const CYCLE_LABELS: Record<BillingCycle, string> = {
  MONTHLY: "Pro Mensal",
  ANNUAL: "Pro Anual",
};

export const SUBSCRIPTION_STATUS_LABELS: Record<SubscriptionStatus, string> = {
  FREE: "Free",
  ACTIVE: "Ativo",
  BLOCKED: "Bloqueado",
  CANCELED: "Cancelado",
};

/**
 * Preço de tabela por ciclo (mesmos valores da landing):
 * MONTHLY = R$ 49,90/mês; ANNUAL = 12 × R$ 39,90 = R$ 478,80/ano.
 */
export const DEFAULT_CYCLE_PRICE: Record<BillingCycle, number> = {
  MONTHLY: 49.9,
  ANNUAL: 478.8,
};

/** Dias somados ao vencimento a cada renovação. */
export const CYCLE_DAYS: Record<BillingCycle, number> = { MONTHLY: 30, ANNUAL: 365 };

const round2 = (value: number) => Math.round(value * 100) / 100;

/** Plano anual pelo nome da assinatura do gateway ("Pro Anual", "annual", "yearly"). */
export function isAnnualPlanName(planName: string): boolean {
  return /anual|annual|yearly/i.test(planName);
}

/** Ciclo deduzido do nome da assinatura do gateway; `null` para nomes de plano grátis/teste. */
export function cycleFromName(planName: string): BillingCycle | null {
  if (/free|gr[aá]tis|trial|teste/i.test(planName)) return null;
  return isAnnualPlanName(planName) ? "ANNUAL" : "MONTHLY";
}

export interface RevenueInput {
  plan: Plan;
  /** Status efetivo (já com o bloqueio D+1 aplicado). */
  subscriptionStatus: SubscriptionStatus;
  billingCycle: BillingCycle | null;
  planPrice: number | null;
}

/**
 * Receita mensal de um usuário para o MRR. Só conta PAID + ACTIVE.
 * Regra estrita: plano anual tem o valor do ano dividido por 12.
 */
export function monthlyRevenue(input: RevenueInput): number {
  if (input.plan !== "PAID" || input.subscriptionStatus !== "ACTIVE") return 0;
  const cycle = input.billingCycle ?? "MONTHLY";
  const price = input.planPrice ?? DEFAULT_CYCLE_PRICE[cycle];
  return round2(cycle === "ANNUAL" ? price / 12 : price);
}

/** Rótulo comercial curto: "Pro Mensal", "Pro Anual" ou "Free". */
export function planDisplayName(plan: Plan, cycle: BillingCycle | null): string {
  if (plan === "FREE") return PLAN_LABELS.FREE;
  return CYCLE_LABELS[cycle ?? "MONTHLY"];
}
