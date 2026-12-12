/**
 * Estilo Avulso: peso da aposta em porcentagem, sem unidade fixa.
 * Só cálculo e tipos (sem Prisma), usado pelo servidor e pelas telas.
 *
 * - % do saldo = stake ÷ saldo disponível logo ANTES da aposta. Fica gravado
 *   com a aposta: aportes posteriores não mudam o peso que ela teve.
 * - % do dia = stake ÷ base do dia (saldo que veio de dias anteriores +
 *   aportes do dia). É vivo: um novo aporte no mesmo dia aumenta a base.
 * Saldo disponível = aportes − stakes apostadas + retornos das liquidadas.
 * Sem saldo/aporte (base <= 0) o percentual é null, nunca divisão por zero.
 */

export interface AvulsoDeposit {
  id: string;
  amount: number;
  createdAt: string;
}

export interface LedgerBet {
  id: string;
  stake: number;
  returnAmount: number;
  profit: number;
  createdAt: string;
  settledAt: string | null;
}

/** Peso de uma aposta do Avulso (`null` na aposta = fora do controle de aportes). */
export interface AvulsoBetWeight {
  availableBefore: number;
  pctAvailable: number | null;
  dayBase: number;
  pctDay: number | null;
}

export interface AvulsoSummary {
  /** Livre para apostar agora (já descontadas as pendentes). */
  available: number;
  /** Aportes + lucro das apostas liquidadas (inclui o que está em jogo). */
  balance: number;
  totalDeposited: number;
  /** Saldo disponível na virada do dia (Brasília). */
  openingToday: number;
  depositedToday: number;
  stakedToday: number;
  dayBase: number;
  pctStakedToday: number | null;
  depositsToday: AvulsoDeposit[];
}

const DAY_MS = 86_400_000;
const brDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Início e fim (ms) do dia de Brasília que contém `at`. */
export function brDayRange(at: string | Date): { from: number; to: number } {
  const from = Date.parse(`${brDay.format(new Date(at))}T00:00:00-03:00`);
  return { from, to: from + DAY_MS };
}

const cents = (n: number) => Math.round(n * 100) / 100;

export function percentOf(stake: number, base: number): number | null {
  if (!Number.isFinite(stake) || !Number.isFinite(base) || base <= 0) return null;
  return Math.round((stake / base) * 10_000) / 100;
}

/** Saldo disponível imediatamente antes de `at` (ms). */
export function availableAt(deposits: AvulsoDeposit[], bets: LedgerBet[], at: number): number {
  let total = 0;
  for (const d of deposits) if (Date.parse(d.createdAt) < at) total += d.amount;
  for (const b of bets) {
    if (Date.parse(b.createdAt) < at) total -= b.stake;
    if (b.settledAt && Date.parse(b.settledAt) < at) total += b.returnAmount;
  }
  return cents(total);
}

const depositedBetween = (deposits: AvulsoDeposit[], from: number, to: number) =>
  deposits.filter((d) => Date.parse(d.createdAt) >= from && Date.parse(d.createdAt) < to);

/** Saldo que abriu o dia + aportes do dia. Saldo de abertura negativo não reduz a base. */
export function dayBaseAt(deposits: AvulsoDeposit[], bets: LedgerBet[], at: string | Date): number {
  const { from, to } = brDayRange(at);
  const opening = Math.max(0, availableAt(deposits, bets, from));
  return cents(opening + depositedBetween(deposits, from, to).reduce((a, d) => a + d.amount, 0));
}

export function summarizeAvulso(
  deposits: AvulsoDeposit[],
  bets: LedgerBet[],
  now: Date = new Date()
): AvulsoSummary {
  const { from, to } = brDayRange(now);
  const depositsToday = depositedBetween(deposits, from, to);
  const totalDeposited = cents(deposits.reduce((a, d) => a + d.amount, 0));
  const stakedToday = cents(
    bets.filter((b) => Date.parse(b.createdAt) >= from && Date.parse(b.createdAt) < to).reduce((a, b) => a + b.stake, 0)
  );
  const dayBase = dayBaseAt(deposits, bets, now);
  return {
    available: availableAt(deposits, bets, Infinity),
    balance: cents(totalDeposited + bets.reduce((a, b) => a + (b.settledAt ? b.profit : 0), 0)),
    totalDeposited,
    openingToday: availableAt(deposits, bets, from),
    depositedToday: cents(depositsToday.reduce((a, d) => a + d.amount, 0)),
    stakedToday,
    dayBase,
    pctStakedToday: percentOf(stakedToday, dayBase),
    depositsToday,
  };
}

/** Stake das apostas vinculadas ainda abertas (as "Fora dos aportes" não entram). */
export const avulsoInPlay = (summary: AvulsoSummary) => cents(summary.balance - summary.available);

/** "33,3% do saldo · 2,0% do dia" (ou aviso quando não há base). */
export function formatWeight(weight: AvulsoBetWeight | null): string {
  if (!weight) return "Fora dos aportes";
  if (weight.pctAvailable === null && weight.pctDay === null) return "sem saldo de aporte";
  return `${formatPct(weight.pctAvailable)} do saldo · ${formatPct(weight.pctDay)} do dia`;
}

export function formatPct(value: number | null): string {
  return value === null ? "—" : `${value.toFixed(1).replace(".", ",")}%`;
}
