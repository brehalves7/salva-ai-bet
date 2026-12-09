import type { Plan, PlanStatus } from "@prisma/client";

/**
 * Regras de plano e receita (Etapa 3C). Módulo sem Prisma em runtime:
 * usado nas queries do servidor, nas APIs admin e nas telas.
 */

export const PLANS = ["FREE", "PRO", "ANNUAL"] as const satisfies readonly Plan[];
export const PLAN_STATUSES = [
  "TRIAL",
  "ACTIVE",
  "PAST_DUE",
  "CANCELED",
  "INACTIVE",
] as const satisfies readonly PlanStatus[];

export const PLAN_LABELS: Record<Plan, string> = {
  FREE: "Free",
  PRO: "Pro Mensal",
  ANNUAL: "Pro Anual",
};

export const PLAN_STATUS_LABELS: Record<PlanStatus, string> = {
  TRIAL: "Teste",
  ACTIVE: "Ativo",
  PAST_DUE: "Pendente",
  CANCELED: "Cancelado",
  INACTIVE: "Inativo",
};

/**
 * Preço de tabela por ciclo (mesmos valores da landing):
 * PRO = R$ 49,90/mês; ANNUAL = 12 × R$ 39,90 = R$ 478,80/ano.
 */
export const DEFAULT_PLAN_PRICE: Record<Plan, number | null> = {
  FREE: null,
  PRO: 49.9,
  ANNUAL: 478.8,
};

const round2 = (value: number) => Math.round(value * 100) / 100;

/** Plano anual pelo nome da assinatura do gateway ("Pro Anual", "annual", "yearly"). */
export function isAnnualPlanName(planName: string): boolean {
  return /anual|annual|yearly/i.test(planName);
}

/** Plano comercial deduzido do nome da assinatura do gateway. */
export function planFromName(planName: string): Plan {
  if (isAnnualPlanName(planName)) return "ANNUAL";
  if (/free|gr[aá]tis|trial|teste/i.test(planName)) return "FREE";
  return "PRO";
}

export interface RevenueInput {
  planStatus: PlanStatus;
  plan: Plan;
  planPrice: number | null;
  /** Assinatura mais recente do gateway (fallback para contas sem `plan`). */
  subscription?: { planName: string; amount: number; status: PlanStatus } | null;
}

/**
 * Receita mensal de um usuário para o MRR. Só conta `planStatus === ACTIVE`.
 * Regra estrita: plano anual tem o valor do ano dividido por 12.
 * Conta FREE com assinatura ACTIVE do gateway (dados antigos) usa a assinatura.
 */
export function monthlyRevenue(input: RevenueInput): number {
  if (input.planStatus !== "ACTIVE") return 0;

  if (input.plan !== "FREE") {
    const price = input.planPrice ?? DEFAULT_PLAN_PRICE[input.plan] ?? 0;
    return round2(input.plan === "ANNUAL" ? price / 12 : price);
  }

  const sub = input.subscription;
  if (sub && sub.status === "ACTIVE") {
    return round2(isAnnualPlanName(sub.planName) ? sub.amount / 12 : sub.amount);
  }
  return 0;
}
