import type {
  BankrollType,
  BetSource,
  BetStatus,
  BetType,
  MarketCategory,
  MediaType,
  PlanStatus,
} from "@prisma/client";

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
}

export interface SubscriberView {
  id: string;
  name: string;
  email: string;
  linkCode: string;
  whatsappPhone: string | null;
  telegramId: string | null;
  planStatus: PlanStatus;
  planName: string;
  mrrAmount: number;
  betsLast30d: number;
  lastInteractionAt: string;
  trialEndsAt: string | null;
}
