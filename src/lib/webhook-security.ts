import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Compara o segredo recebido no header com o do `.env` em tempo constante.
 * Os dois lados passam por SHA-256 antes, então o tamanho do segredo também
 * não vaza pelo tempo de resposta. Segredo ausente no `.env` nega sempre.
 */
export function secretMatches(received: string | null, expected: string | undefined): boolean {
  if (!expected || !received) return false;
  const a = createHash("sha256").update(received).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}
