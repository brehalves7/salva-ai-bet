import type {
  BankrollType,
  BetSource,
  BetStatus,
  BetType,
  MarketCategory,
  MediaType,
  BillingCycle,
  CatalogProductType,
  Plan,
  Role,
  SubscriptionStatus,
} from "@prisma/client";
import type { AccessState } from "@/lib/billing/access";
import type { AvulsoBetWeight, AvulsoSummary } from "@/lib/avulso";

/**
 * Formatos serializáveis (sem Decimal/Date) que as telas recebem.
 * Usados tanto pelas consultas Prisma (src/lib/queries) quanto pelo demo-data.
 */

export interface BankrollView {
  id: string;
  name: string;
  type: BankrollType;
  tipsterName: string | null;
  /** Custo mensal do VIP do tipster em R$ (0 = grátis). */
  subscriptionCost: number;
  initialBalance: number;
  unitValue: number;
  currency: string;
  isDefault: boolean;
  createdAt: string;
  /** Presente só na banca que está no estilo Avulso (aportes e %, sem unidade). */
  avulso?: AvulsoSummary | null;
  /** Base do saldo (saldo = base + lucro) quando difere de `initialBalance` (Avulso). */
  balanceBase?: number;
}

/** Valor do seletor que significa "Todas as Bancas" (no lugar do id de uma banca). */
export const ALL_BANKROLLS = "all";
/** Cookie com a banca ativa escolhida no seletor (id ou ALL_BANKROLLS). */
export const BANKROLL_COOKIE = "sab_bankroll";

export interface SelectionView {
  id: string;
  betId: string;
  sport: string;
  league: string | null;
  matchName: string;
  homeTeam: string | null;
  awayTeam: string | null;
  teamName: string | null;
  normalizedTeamName: string | null;
  playerName: string | null;
  normalizedPlayerName: string | null;
  marketCategory: MarketCategory;
  market: string;
  lineValue: number | null;
  odd: number | null;
  status: BetStatus;
  ticketStatus: BetStatus;
  ticketType: BetType;
  ticketReason: string | null;
  createdAt: string;
}

export interface BetView {
  id: string;
  bankrollId: string;
  type: BetType;
  stake: number;
  units: number;
  totalOdd: number;
  potentialReturn: number;
  returnAmount: number;
  profit: number;
  status: BetStatus;
  bookmaker: string | null;
  source: BetSource;
  mediaType: MediaType;
  createdAt: string;
  selections: SelectionView[];
  /** Peso em % gravado no Avulso; null = aposta fora dos aportes. */
  avulso?: AvulsoBetWeight | null;
}

export interface SubscriberView {
  id: string;
  name: string;
  email: string;
  linkCode: string;
  whatsappPhone: string | null;
  telegramId: string | null;
  /** Estado efetivo de acesso (src/lib/billing/access.ts). */
  accessState: AccessState;
  planName: string;
  mrrAmount: number;
  betsLast30d: number;
  lastInteractionAt: string;
  trialEndsAt: string | null;
}

/** Linha da tabela de clientes do Super Admin (Etapa 3C). */
export interface AdminUserView {
  id: string;
  name: string;
  email: string;
  linkCode: string | null;
  role: Role;
  plan: Plan;
  /** Status gravado, já com o bloqueio D+1 aplicado. */
  subscriptionStatus: SubscriptionStatus;
  accessState: AccessState;
  billingCycle: BillingCycle | null;
  /** Valor por ciclo (mensal no MONTHLY, anual no ANNUAL). */
  planPrice: number | null;
  currentPeriodEnd: string | null;
  blockedAt: string | null;
  blockReason: string | null;
  /** Contribuição atual para o MRR (anual / 12). */
  mrrAmount: number;
  /** true quando o e-mail está em ADMIN_EMAIL (role não pode ser rebaixada). */
  isEnvAdmin: boolean;
  trialEndsAt: string | null;
  lastInteractionAt: string | null;
  createdAt: string;
  betsTotal: number;
}

export interface AdminApiQuotaView {
  provider: "API_FOOTBALL" | "BALLDONTLIE";
  label: string;
  keyConfigured: boolean;
  usedToday: number;
  limit: number;
  window: "dia" | "minuto";
  usedInWindow: number;
  reserve: number;
}

export interface AdminOverviewView {
  totalUsers: number;
  /** PAID + ACTIVE em dia. */
  activeSubscribers: number;
  /** Bloqueados por atraso (D+1 sem renovação). */
  blockedOverdue: number;
  /** Bloqueados manualmente pelo admin (ou pelo gateway). */
  blockedManual: number;
  /** Plano Free sem teste em andamento. */
  freeUsers: number;
  trialUsers: number;
  canceledUsers: number;
  /** Pagantes que vencem nos próximos 3 dias. */
  expiringSoon: number;
  mrr: number;
  /** Quanto do MRR vem de planos anuais (já divididos por 12). */
  mrrFromAnnual: number;
  totalBets: number;
  apiQuota: AdminApiQuotaView[];
  generatedAt: string;
}

/** Produto da vitrine de Livros & Cursos (admin e /conteudos). */
export interface CatalogProductView {
  id: string;
  title: string;
  slug: string;
  type: CatalogProductType;
  subtitle: string | null;
  description: string;
  coverUrl: string | null;
  price: number;
  checkoutUrl: string | null;
  includedInPaidPlan: boolean;
  isPublished: boolean;
  sortOrder: number;
  createdAt: string;
}
