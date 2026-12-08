import type { BetStatus, BetType, MarketCategory } from "@prisma/client";

/**
 * Rótulos e helpers dos formulários de apostas no painel (client-safe).
 */

export const BET_TYPE_LABELS: Record<BetType, string> = {
  SIMPLES: "Simples",
  DUPLA: "Dupla",
  TRIPLA: "Tripla",
  MULTIPLA: "Múltipla",
  CRIAR_APOSTA: "Criar Aposta",
};

/** Categorias oferecidas no formulário (OUTROS fica por último). */
export const FORM_CATEGORIES: { value: MarketCategory; label: string }[] = [
  { value: "ESCANTEIOS", label: "Escanteios" },
  { value: "GOLS", label: "Gols" },
  { value: "CARTOES", label: "Cartões" },
  { value: "RESULTADO", label: "Resultado" },
  { value: "JOGADORES", label: "Jogadores" },
  { value: "HANDICAP", label: "Handicap" },
  { value: "OUTROS", label: "Outros" },
];

export const CATEGORY_LABELS = Object.fromEntries(
  FORM_CATEGORIES.map((c) => [c.value, c.label])
) as Record<MarketCategory, string>;

export const STATUS_LABELS: Record<BetStatus, string> = {
  PENDING: "Pendente",
  GREEN: "Green",
  RED: "Red",
  VOID: "Void",
  CASHOUT: "Cashout",
  HALF_GREEN: "Meio Green",
  HALF_RED: "Meio Red",
};

/**
 * Converte texto digitado em número aceitando vírgula decimal ("8,5", "1.234,50").
 * Retorna null para vazio ou inválido.
 */
export function parseDecimal(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const normalized = trimmed.includes(",")
    ? trimmed.replace(/\./g, "").replace(",", ".")
    : trimmed;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

/** Lê a mensagem de erro do JSON da API (`{ error }`). */
export async function readApiError(res: Response, fallback: string) {
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  return data?.error ?? fallback;
}
