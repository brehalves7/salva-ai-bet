import { ProviderError, ProviderLimitError } from "./types";

/** GET JSON com timeout e sem cache do Next (o cache é o PostgreSQL). */
export async function fetchJson(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 10_000
): Promise<{ body: unknown; headers: Headers }> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Accept: "application/json", ...headers },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    throw new ProviderError(
      `Falha de rede ao consultar o provedor: ${err instanceof Error ? err.message : String(err)}`
    );
  }
  if (res.status === 429) throw new ProviderLimitError("Limite de requisições do plano gratuito atingido (429).");
  if (res.status === 401 || res.status === 403) {
    throw new ProviderError(`Chave inválida ou endpoint fora do plano gratuito (${res.status}).`);
  }
  if (!res.ok) throw new ProviderError(`Provedor respondeu ${res.status}.`);
  try {
    return { body: await res.json(), headers: res.headers };
  } catch {
    throw new ProviderError("Resposta inválida do provedor (JSON).");
  }
}

export const asNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
};

export const asString = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
