import { normalizeEntityName } from "@/lib/normalize";
import type { SelectionView } from "@/lib/view-types";

/**
 * Times e jogos do Raio-X (puro, client-safe): lê os dois times de cada seleção
 * e dá a mesma chave para nomes diferentes do mesmo time ("Lakers", "LAL" e
 * "Los Angeles Lakers"), para cruzar o histórico com a agenda do dia.
 */

export interface TeamRef {
  key: string;
  label: string;
}

/** Apelido, depois cidade, sigla e outras formas. Só vale em jogo de basquete. */
const NBA: [string, ...string[]][] = [
  ["Hawks", "atlanta", "atl"],
  ["Celtics", "boston", "bos"],
  ["Nets", "brooklyn", "bkn", "brk"],
  ["Hornets", "charlotte", "cha"],
  ["Bulls", "chicago", "chi"],
  ["Cavaliers", "cleveland", "cle", "cavs"],
  ["Mavericks", "dallas", "dal", "mavs"],
  ["Nuggets", "denver", "den"],
  ["Pistons", "detroit", "det"],
  ["Warriors", "golden state", "gsw", "gs"],
  ["Rockets", "houston", "hou"],
  ["Pacers", "indiana", "ind"],
  ["Clippers", "lac"],
  ["Lakers", "lal"],
  ["Grizzlies", "memphis", "mem"],
  ["Heat", "miami", "mia"],
  ["Bucks", "milwaukee", "mil"],
  ["Timberwolves", "minnesota", "min", "wolves"],
  ["Pelicans", "new orleans", "nop", "no"],
  ["Knicks", "new york", "nyk", "ny"],
  ["Thunder", "oklahoma city", "oklahoma", "okc"],
  ["Magic", "orlando", "orl"],
  ["76ers", "philadelphia", "phi", "sixers"],
  ["Suns", "phoenix", "phx", "pho"],
  ["Trail Blazers", "portland", "por", "blazers"],
  ["Kings", "sacramento", "sac"],
  ["Spurs", "san antonio", "sas", "sa"],
  ["Raptors", "toronto", "tor"],
  ["Jazz", "utah", "uta"],
  ["Wizards", "washington", "was"],
];

/** Clubes que a casa de aposta e o provedor da agenda costumam escrever de formas diferentes. */
const CLUB_ALIASES: Record<string, string> = {
  "atletico-mg": "atletico mineiro",
  "atletico mg": "atletico mineiro",
  galo: "atletico mineiro",
  "athletico-pr": "athletico paranaense",
  "athletico pr": "athletico paranaense",
  "atletico paranaense": "athletico paranaense",
  vasco: "vasco da gama",
  bragantino: "red bull bragantino",
  "rb bragantino": "red bull bragantino",
  "man city": "manchester city",
  "man united": "manchester united",
  "man utd": "manchester united",
  "tottenham hotspur": "tottenham",
  "newcastle united": "newcastle",
  "west ham united": "west ham",
  psg: "paris saint germain",
  "paris saint-germain": "paris saint germain",
  "inter de milao": "inter",
  "inter milan": "inter",
  "atletico de madrid": "atletico madrid",
  "bayern": "bayern munchen",
  "bayern de munique": "bayern munchen",
  "bayern munich": "bayern munchen",
};

const hasWord = (text: string, word: string) => ` ${text} `.includes(` ${word} `);

const nbaTeam = (text: string) =>
  NBA.find(([nickname]) => hasWord(text, nickname.toLowerCase())) ??
  NBA.find(([, ...aliases]) => aliases.includes(text));

export function teamRef(name: string | null | undefined, basketball: boolean): TeamRef | null {
  const label = name?.replace(/\s+/g, " ").trim();
  const text = normalizeEntityName(label);
  if (!label || !text) return null;
  if (basketball) {
    const team = nbaTeam(text);
    if (team) return { key: `nba:${team[0].toLowerCase()}`, label: team[0] };
  }
  return { key: CLUB_ALIASES[text] ?? text, label };
}

/** "Lakers x Celtics", "Lakers vs Celtics", "Lakers @ Celtics", "Lakers - Celtics". */
const VERSUS = /\s+(?:x|vs?\.?|@|at|contra|[-–—])\s+/i;

type MatchNames = Pick<SelectionView, "matchName" | "homeTeam" | "awayTeam">;

const sidesOf = (sel: MatchNames) =>
  sel.homeTeam && sel.awayTeam ? [sel.homeTeam, sel.awayTeam] : sel.matchName.trim().split(VERSUS);

/** Dois times da NBA no confronto: é basquete mesmo se o esporte ficou no padrão "Futebol". */
export function isNbaMatch(sel: MatchNames): boolean {
  const sides = sidesOf(sel);
  return sides.length === 2 && sides.every((side) => nbaTeam(normalizeEntityName(side)));
}

/** Os dois times do confronto; vazio quando o nome do jogo não traz os dois. */
export function teamsOfMatch(sel: MatchNames, basketball: boolean): TeamRef[] {
  const sides = sidesOf(sel);
  if (sides.length !== 2) return [];
  const teams = sides.flatMap((side) => teamRef(side, basketball) ?? []);
  return teams.length === 2 && teams[0].key !== teams[1].key ? teams : [];
}

const dayFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * Mesmo confronto no mesmo dia = um jogo só, com os times em qualquer ordem.
 * O dia é o do registro do bilhete: a data da partida não é gravada na aposta.
 */
export function gameKeyOf(matchName: string, teams: TeamRef[], createdAt: string): string {
  const match = teams.length === 2 ? teams.map((t) => t.key).sort().join(" x ") : normalizeEntityName(matchName);
  return `${dayFmt.format(new Date(createdAt))}|${match}`;
}
