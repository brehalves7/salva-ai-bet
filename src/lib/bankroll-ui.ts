import type { BankrollType } from "@prisma/client";
import { BANKROLL_COOKIE, type BankrollView } from "@/lib/view-types";

/** Guarda a banca ativa do seletor (lido no servidor por resolveBankrollScope). Só no navegador. */
export function setActiveBankrollCookie(value: string) {
  document.cookie = `${BANKROLL_COOKIE}=${encodeURIComponent(value)}; path=/; max-age=31536000; samesite=lax`;
}

export const BANKROLL_TYPE_LABELS: Record<BankrollType, string> = {
  PERSONAL: "Própria",
  TIPSTER: "Tipster",
};

/** Rótulo curto para listas e selects: "Banca X · Tipster (VIP)". */
export function bankrollLabel(b: BankrollView): string {
  if (b.type !== "TIPSTER") return b.name;
  const kind = b.subscriptionCost > 0 ? "VIP" : "grátis";
  const tipster = b.tipsterName && b.tipsterName !== b.name ? ` · ${b.tipsterName}` : "";
  return `${b.name}${tipster} (${kind})`;
}
