import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { BetStatus, BetType } from "@prisma/client";

/**
 * Combina classes CSS condicionais resolvendo conflitos do Tailwind.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/**
 * Formata valores numéricos em Real Brasileiro (R$) com padrão pt-BR.
 */
export function formatBRL(
  value: number,
  options?: { showSign?: boolean }
): string {
  const formatted = new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(value));

  if (value < 0) return `-${formatted}`;
  if (options?.showSign && value > 0) return `+${formatted}`;
  return formatted;
}

/**
 * Formata unidades (u) com duas casas decimais.
 */
export function formatUnits(
  value: number,
  options?: { showSign?: boolean }
): string {
  const fixed = Math.abs(value).toFixed(2).replace(".", ",");
  if (value < 0) return `-${fixed}u`;
  if (options?.showSign && value > 0) return `+${fixed}u`;
  return `${fixed}u`;
}

/**
 * Formata percentuais com padrão pt-BR (vírgula decimal).
 */
export function formatPercent(value: number, decimals = 1): string {
  return `${value.toFixed(decimals).replace(".", ",")}%`;
}

/**
 * Formata cotações (odds) com duas casas decimais.
 */
export function formatOdd(value: number): string {
  return `@${value.toFixed(2)}`;
}

/**
 * Calcula a quantidade de unidades de uma stake com base no unitValue da banca.
 */
export function calculateUnits(stake: number, unitValue: number): number {
  if (!Number.isFinite(unitValue) || unitValue <= 0) return 0;
  return Number((stake / unitValue).toFixed(2));
}

/**
 * Calcula retorno e lucro/prejuízo líquido a partir do status de liquidação.
 */
export function calculateSettlementAmounts(params: {
  status: BetStatus;
  stake: number;
  totalOdd: number;
  cashoutReturn?: number;
}): { returnAmount: number; profit: number } {
  const { status, stake, totalOdd, cashoutReturn } = params;

  switch (status) {
    case "GREEN": {
      const returnAmount = Number((stake * totalOdd).toFixed(2));
      return { returnAmount, profit: Number((returnAmount - stake).toFixed(2)) };
    }
    case "RED":
      return { returnAmount: 0, profit: Number((-stake).toFixed(2)) };
    case "VOID":
      return { returnAmount: stake, profit: 0 };
    case "HALF_GREEN": {
      const fullProfit = stake * (totalOdd - 1);
      const profit = Number((fullProfit / 2).toFixed(2));
      return { returnAmount: Number((stake + profit).toFixed(2)), profit };
    }
    case "HALF_RED": {
      const returnAmount = Number((stake / 2).toFixed(2));
      return { returnAmount, profit: Number((-returnAmount).toFixed(2)) };
    }
    case "CASHOUT": {
      const returnAmount = Number((cashoutReturn ?? stake).toFixed(2));
      return { returnAmount, profit: Number((returnAmount - stake).toFixed(2)) };
    }
    case "PENDING":
    default:
      return { returnAmount: 0, profit: 0 };
  }
}

/**
 * Classifica o tipo do bilhete a partir da quantidade de seleções e flag Bet Builder.
 */
export function classifyBetType(
  selectionCount: number,
  isBetBuilder = false
): BetType {
  if (isBetBuilder) return "CRIAR_APOSTA";
  if (selectionCount <= 1) return "SIMPLES";
  if (selectionCount === 2) return "DUPLA";
  if (selectionCount === 3) return "TRIPLA";
  return "MULTIPLA";
}

/**
 * Gera um código de vínculo legível no padrão SAB-XXXX.
 */
export function generateLinkCode(): string {
  // 32 símbolos: 256 é múltiplo de 32, então `byte % 32` não tem viés.
  // Web Crypto (CSPRNG) em vez de Math.random: o código dá acesso ao bot.
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(4);
  globalThis.crypto.getRandomValues(bytes);
  let code = "";
  for (const byte of bytes) code += alphabet.charAt(byte % alphabet.length);
  return `SAB-${code}`;
}
