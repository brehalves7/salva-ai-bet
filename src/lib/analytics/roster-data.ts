import { logServerError } from "@/lib/log";
import { normalizeEntityName } from "@/lib/normalize";
import prisma from "@/lib/prisma";
import type { BetView } from "@/lib/view-types";

/**
 * Time dos jogadores apostados, lido dos elencos que o Radar já deixou em cache.
 * Não chama provedor nem gasta cota; elenco de demonstração fica de fora.
 */
export async function getCachedRosterTeams(bets: BetView[]): Promise<Record<string, string>> {
  const names = new Set<string>();
  for (const bet of bets) {
    for (const sel of bet.selections) {
      const key = sel.normalizedPlayerName || normalizeEntityName(sel.playerName);
      if (key) names.add(key);
    }
  }
  if (names.size === 0) return {};

  try {
    const rows = await prisma.$queryRaw<{ name: string; team: string }[]>`
      SELECT DISTINCT ON (p->>'normalizedName') p->>'normalizedName' AS name, p->>'team' AS team
      FROM "SportsEventCache" e
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(e."playersJson") = 'array' THEN e."playersJson" ELSE '[]'::jsonb END
      ) p
      WHERE e."provider"::text <> 'MOCK' AND p->>'normalizedName' = ANY(${[...names]})
      ORDER BY p->>'normalizedName', e."eventDate" DESC`;
    return Object.fromEntries(rows.filter((r) => r.team).map((r) => [r.name, r.team]));
  } catch (error) {
    // Só melhora o vínculo com o time: sem ela o Raio-X segue pelos confrontos.
    logServerError("[raio-x elenco]", error);
    return {};
  }
}
