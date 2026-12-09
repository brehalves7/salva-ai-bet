import type { Bankroll } from "@prisma/client";
import { normalizeEntityName } from "@/lib/normalize";

/**
 * Escolhe a banca do bilhete vindo do chat (Etapa 4).
 *
 * Ordem: dica da IA (`tipsterName`/`bankrollName`) → canal de onde a mensagem
 * foi encaminhada → texto/legenda/transcrição. Compara sempre por
 * normalizeEntityName e por palavra inteira, para "Rafa" não casar com "Rafael".
 * Sem citação reconhecida, vai para a banca padrão.
 */

export type BankrollMatch = {
  bankroll: Bankroll;
  matchedBy: "HINT" | "FORWARDED_FROM" | "TEXT" | "DEFAULT";
  /** Tipster citado pela IA mas sem banca cadastrada (avisado na resposta). */
  unknownTipster: string | null;
};

/** Minúsculas, sem acento, "@joao_tips" → "joao tips". */
export function normalizeForMatch(value?: string | null): string {
  return normalizeEntityName((value ?? "").replace(/[@#_\-.]/g, " ")).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

function containsWord(haystack: string, needle: string): boolean {
  return needle.length >= 3 && ` ${haystack} `.includes(` ${needle} `);
}

function bankrollKeys(b: Bankroll): string[] {
  const keys = [normalizeForMatch(b.tipsterName)];
  // O nome da banca também vale, exceto o genérico da padrão.
  if (!b.isDefault) keys.push(normalizeForMatch(b.name));
  return keys.filter((k) => k.length >= 3);
}

/** Banca citada no texto; em empate, vence o nome mais longo (mais específico). */
export function findBankrollInText(bankrolls: Bankroll[], text?: string | null): Bankroll | null {
  const haystack = normalizeForMatch(text);
  if (!haystack) return null;
  let best: { bankroll: Bankroll; length: number } | null = null;
  for (const b of bankrolls) {
    for (const key of bankrollKeys(b)) {
      if (containsWord(haystack, key) && (!best || key.length > best.length)) {
        best = { bankroll: b, length: key.length };
      }
    }
  }
  return best?.bankroll ?? null;
}

/** Busca por nome digitado em comando ("roi tipster joao"): igual, depois contém. */
export function findBankrollByName(bankrolls: Bankroll[], query: string): Bankroll | null {
  const q = normalizeForMatch(query);
  if (!q) return null;
  const exact = bankrolls.find((b) => bankrollKeys(b).includes(q) || normalizeForMatch(b.name) === q);
  if (exact) return exact;
  return (
    bankrolls.find((b) =>
      [normalizeForMatch(b.tipsterName), normalizeForMatch(b.name)].some((k) => k.length >= 3 && (k.includes(q) || q.includes(k)))
    ) ?? null
  );
}

export function resolveBankroll(params: {
  bankrolls: Bankroll[];
  hints: (string | null | undefined)[];
  forwardedFrom?: string | null;
  text?: string | null;
}): BankrollMatch | null {
  const { bankrolls } = params;
  const fallback = bankrolls.find((b) => b.isDefault) ?? bankrolls[0];
  if (!fallback) return null;

  const hints = params.hints.filter((h): h is string => Boolean(h?.trim()));
  for (const hint of hints) {
    const found = findBankrollByName(bankrolls, hint);
    if (found) return { bankroll: found, matchedBy: "HINT", unknownTipster: null };
  }

  const forwarded = findBankrollInText(bankrolls, params.forwardedFrom);
  if (forwarded) return { bankroll: forwarded, matchedBy: "FORWARDED_FROM", unknownTipster: null };

  const inText = findBankrollInText(bankrolls, params.text);
  if (inText) return { bankroll: inText, matchedBy: "TEXT", unknownTipster: null };

  return { bankroll: fallback, matchedBy: "DEFAULT", unknownTipster: hints[0] ?? null };
}
