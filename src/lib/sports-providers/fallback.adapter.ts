import { normalizeEntityName } from "@/lib/normalize";
import {
  emptyAverages,
  emptyTeamStats,
  resultOf,
  round1,
  type MatchDetailsEnrichment,
  type MatchHistoryRaw,
  type TeamGame,
  type NormalizedMatch,
  type NormalizedPlayerStat,
  type NormalizedTeamStats,
  type Sport,
  type SportsDataProvider,
} from "./types";

/**
 * Modo demonstração: usado quando a chave do provedor não está no .env ou a cota
 * gratuita acabou. Gera uma agenda determinística por data (mesmo dia = mesmos jogos)
 * com médias e jogadores fictícios. Tudo sai com provider "MOCK" (`isMock`).
 * Os nomes de jogadores são inventados de propósito para não atribuir números falsos a pessoas reais.
 */

function seededRandom(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const between = (rnd: () => number, min: number, max: number) => round1(min + rnd() * (max - min));
const pick = <T,>(rnd: () => number, list: readonly T[]) => list[Math.floor(rnd() * list.length)];

function shuffle<T>(rnd: () => number, list: readonly T[]): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const FOOTBALL_LEAGUES: { league: string; teams: string[]; hours: number[] }[] = [
  {
    league: "Brasileirão Série A (Brazil)",
    teams: [
      "Flamengo", "Palmeiras", "São Paulo", "Corinthians", "Atlético Mineiro", "Botafogo",
      "Fluminense", "Grêmio", "Internacional", "Cruzeiro", "Vasco da Gama", "Bahia",
      "Fortaleza", "Athletico Paranaense", "Santos", "Red Bull Bragantino",
    ],
    hours: [16, 18, 19, 21],
  },
  {
    league: "Premier League (England)",
    teams: [
      "Manchester City", "Arsenal", "Liverpool", "Chelsea", "Manchester United",
      "Tottenham", "Newcastle", "Aston Villa", "Brighton", "West Ham",
    ],
    hours: [9, 11, 14, 17],
  },
  {
    league: "La Liga (Spain)",
    teams: ["Real Madrid", "Barcelona", "Atlético Madrid", "Sevilla", "Real Sociedad", "Villarreal", "Real Betis", "Athletic Club"],
    hours: [10, 12, 15, 17],
  },
];

const NBA_TEAMS = [
  "Boston Celtics", "Denver Nuggets", "Milwaukee Bucks", "Phoenix Suns", "Golden State Warriors",
  "Los Angeles Lakers", "Miami Heat", "New York Knicks", "Philadelphia 76ers", "Dallas Mavericks",
  "Oklahoma City Thunder", "Minnesota Timberwolves", "Cleveland Cavaliers", "Sacramento Kings",
];

const FIRST_NAMES = ["Gabriel", "Lucas", "Matheus", "Rafael", "Pedro", "Thiago", "Bruno", "Diego", "Caio", "Vitor", "Igor", "Felipe"];
const LAST_NAMES = ["Souza", "Ferreira", "Almeida", "Ribeiro", "Carvalho", "Moraes", "Teixeira", "Barros", "Cardoso", "Pires", "Rocha", "Nunes"];
const NBA_FIRST = ["Jalen", "Marcus", "Tyrese", "Derrick", "Jordan", "Malik", "Cameron", "Isaiah", "Devin", "Andre"];
const NBA_LAST = ["Walker", "Brooks", "Hayes", "Coleman", "Mitchell", "Grant", "Foster", "Reed", "Bishop", "Sanders"];

function footballStats(rnd: () => number, team: string): NormalizedTeamStats {
  const s = emptyTeamStats(team, normalizeEntityName(team));
  s.sampleSize = 10;
  s.form = Array.from({ length: 5 }, () => pick(rnd, ["W", "W", "D", "L"])).join("");
  s.goalsForAvg = between(rnd, 0.8, 2.3);
  s.goalsAgainstAvg = between(rnd, 0.6, 1.8);
  s.cornersForAvg = between(rnd, 3.5, 7.2);
  s.cornersAgainstAvg = between(rnd, 3.0, 6.5);
  s.cardsAvg = between(rnd, 1.6, 3.4);
  s.shotsAvg = between(rnd, 9, 17);
  return s;
}

function nbaStats(rnd: () => number, team: string): NormalizedTeamStats {
  const s = emptyTeamStats(team, normalizeEntityName(team));
  s.sampleSize = 10;
  s.form = Array.from({ length: 5 }, () => pick(rnd, ["W", "L"])).join("");
  s.pointsForAvg = between(rnd, 106, 122);
  s.pointsAgainstAvg = between(rnd, 105, 120);
  s.reboundsAvg = between(rnd, 40, 48);
  s.assistsAvg = between(rnd, 23, 30);
  s.threesAvg = between(rnd, 11, 16);
  return s;
}

function footballPlayers(rnd: () => number, team: string): NormalizedPlayerStat[] {
  const roles: [string, number, number][] = [
    ["Attacker", 9, 0.55], ["Attacker", 11, 0.35], ["Midfielder", 10, 0.3],
    ["Midfielder", 8, 0.15], ["Defender", 4, 0.05], ["Goalkeeper", 1, 0],
  ];
  return roles.map(([position, number, goalRate]) => {
    const name = `${pick(rnd, FIRST_NAMES)} ${pick(rnd, LAST_NAMES)}`;
    const averages = emptyAverages();
    averages.goals = round1(goalRate * (0.7 + rnd() * 0.6));
    averages.shots = position === "Goalkeeper" ? 0 : between(rnd, 0.4, 3.4);
    averages.minutes = between(rnd, 62, 90);
    return {
      name,
      normalizedName: normalizeEntityName(name),
      team,
      normalizedTeam: normalizeEntityName(team),
      position,
      number,
      status: rnd() < 0.12 ? "DOUBTFUL" : "AVAILABLE",
      averages,
    } satisfies NormalizedPlayerStat;
  });
}

function nbaPlayers(rnd: () => number, team: string): NormalizedPlayerStat[] {
  const roles: [string, number][] = [["G", 26], ["G", 18], ["F", 22], ["F", 14], ["C", 16]];
  return roles.map(([position, base]) => {
    const name = `${pick(rnd, NBA_FIRST)} ${pick(rnd, NBA_LAST)}`;
    const averages = emptyAverages();
    averages.points = between(rnd, base - 5, base + 5);
    averages.rebounds = position === "C" ? between(rnd, 8, 12) : between(rnd, 3, 7);
    averages.assists = position === "G" ? between(rnd, 5, 9) : between(rnd, 1.5, 4);
    averages.threes = position === "C" ? between(rnd, 0, 1) : between(rnd, 1.2, 3.6);
    averages.minutes = between(rnd, 28, 37);
    return {
      name,
      normalizedName: normalizeEntityName(name),
      team,
      normalizedTeam: normalizeEntityName(team),
      position,
      number: Math.floor(rnd() * 40) + 1,
      status: rnd() < 0.1 ? "INJURED" : rnd() < 0.15 ? "DOUBTFUL" : "AVAILABLE",
      averages,
    } satisfies NormalizedPlayerStat;
  });
}

/** Horário em Brasília (UTC-3) convertido para Date. */
const brt = (date: string, hour: number, minute = 0) =>
  new Date(`${date}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00-03:00`);

export class FallbackAdapter implements SportsDataProvider {
  readonly id = "MOCK" as const;
  readonly isMock = true;

  constructor(readonly sport: Sport) {}

  async getMatchesByDate(date: string): Promise<NormalizedMatch[]> {
    const rnd = seededRandom(`${this.sport}:${date}`);
    const now = Date.now();
    const matches: NormalizedMatch[] = [];

    const status = (startsAt: Date, durationMin: number) => {
      const t = startsAt.getTime();
      if (now < t) return "SCHEDULED" as const;
      if (now < t + durationMin * 60_000) return "LIVE" as const;
      return "FINISHED" as const;
    };

    if (this.sport === "FOOTBALL") {
      for (const { league, teams, hours } of FOOTBALL_LEAGUES) {
        const shuffled = shuffle(rnd, teams);
        const count = 2 + Math.floor(rnd() * 2);
        for (let i = 0; i < count && i * 2 + 1 < shuffled.length; i++) {
          const home = shuffled[i * 2];
          const away = shuffled[i * 2 + 1];
          const startsAt = brt(date, pick(rnd, hours), pick(rnd, [0, 30]));
          const st = status(startsAt, 110);
          matches.push({
            sport: "FOOTBALL",
            provider: "MOCK",
            externalEventId: `demo-fb-${date}-${normalizeEntityName(home)}-${normalizeEntityName(away)}`,
            eventDate: date,
            leagueName: league,
            homeTeam: home,
            awayTeam: away,
            startsAt,
            status: st,
            homeScore: st === "SCHEDULED" ? null : Math.floor(rnd() * 4),
            awayScore: st === "SCHEDULED" ? null : Math.floor(rnd() * 3),
            stats: {
              home: footballStats(rnd, home),
              away: footballStats(rnd, away),
              note: "Dados de demonstração.",
              fetchedAt: new Date().toISOString(),
            },
            players: [...footballPlayers(rnd, home), ...footballPlayers(rnd, away)],
          });
        }
      }
    } else {
      const shuffled = shuffle(rnd, NBA_TEAMS);
      const count = 4 + Math.floor(rnd() * 3);
      for (let i = 0; i < count && i * 2 + 1 < shuffled.length; i++) {
        const home = shuffled[i * 2];
        const away = shuffled[i * 2 + 1];
        const startsAt = brt(date, pick(rnd, [20, 21, 22, 23]), pick(rnd, [0, 30]));
        const st = status(startsAt, 150);
        matches.push({
          sport: "NBA",
          provider: "MOCK",
          externalEventId: `demo-nba-${date}-${normalizeEntityName(home)}-${normalizeEntityName(away)}`,
          eventDate: date,
          leagueName: "NBA",
          homeTeam: home,
          awayTeam: away,
          startsAt,
          status: st,
          homeScore: st === "SCHEDULED" ? null : 98 + Math.floor(rnd() * 30),
          awayScore: st === "SCHEDULED" ? null : 96 + Math.floor(rnd() * 30),
          stats: {
            home: nbaStats(rnd, home),
            away: nbaStats(rnd, away),
            note: "Dados de demonstração.",
            fetchedAt: new Date().toISOString(),
          },
          players: [...nbaPlayers(rnd, home), ...nbaPlayers(rnd, away)],
        });
      }
    }

    return matches.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  }

  /** No modo demonstração tudo já vem preenchido na agenda. */
  async getMatchDetails(): Promise<MatchDetailsEnrichment> {
    return {};
  }

  /**
   * Histórico de demonstração determinístico (mesmo confronto = mesmos jogos), coerente
   * com as médias do card: placares sorteados em torno de gols/pontos feitos e sofridos.
   */
  async getMatchHistory(match: NormalizedMatch): Promise<MatchHistoryRaw> {
    const isNba = this.sport === "NBA";
    const before = match.startsAt.getTime();
    const pool = isNba
      ? NBA_TEAMS
      : (FOOTBALL_LEAGUES.find((l) => l.teams.includes(match.homeTeam))?.teams ??
        FOOTBALL_LEAGUES.flatMap((l) => l.teams));

    const score = (rnd: () => number, avg: number | null | undefined, fallback: number) => {
      const mean = avg ?? fallback;
      return isNba ? Math.round(mean - 12 + rnd() * 24) : poisson(rnd, mean);
    };

    const history = (team: string, stats: NormalizedTeamStats | null | undefined, rival: string): TeamGame[] => {
      const rnd = seededRandom(`hist:${this.sport}:${team}:${match.eventDate}`);
      const opponents = pool.filter((t) => t !== team && t !== rival);
      const games: TeamGame[] = [];
      for (let i = 0; i < 10; i++) {
        const daysAgo = isNba ? 2 + i * 2 + Math.floor(rnd() * 2) : 4 + i * 6 + Math.floor(rnd() * 3);
        const isHome = rnd() < 0.5;
        let scored = score(rnd, isNba ? stats?.pointsForAvg : stats?.goalsForAvg, isNba ? 113 : 1.4);
        let conceded = score(rnd, isNba ? stats?.pointsAgainstAvg : stats?.goalsAgainstAvg, isNba ? 112 : 1.1);
        if (isNba && scored === conceded) scored += 1 + Math.floor(rnd() * 5);
        if (isNba) conceded = Math.max(80, conceded);
        games.push({
          date: new Date(before - daysAgo * 86_400_000).toISOString(),
          opponent: pick(rnd, opponents.length > 0 ? opponents : ["Adversário"]),
          isHome,
          scored,
          conceded,
          result: resultOf(scored, conceded),
          competition: match.leagueName,
        });
      }
      return games;
    };

    const pair = [match.homeTeam, match.awayTeam].sort().join("|");
    const rnd = seededRandom(`h2h:${this.sport}:${pair}`);
    const h2h: TeamGame[] = [];
    for (let i = 0; i < 5; i++) {
      const isHome = rnd() < 0.55;
      let scored = score(rnd, isNba ? match.stats?.home?.pointsForAvg : match.stats?.home?.goalsForAvg, isNba ? 113 : 1.4);
      const conceded = score(rnd, isNba ? match.stats?.away?.pointsForAvg : match.stats?.away?.goalsForAvg, isNba ? 112 : 1.2);
      if (isNba && scored === conceded) scored += 2;
      h2h.push({
        date: new Date(before - (60 + i * (isNba ? 70 : 120)) * 86_400_000).toISOString(),
        opponent: match.awayTeam,
        isHome,
        scored,
        conceded,
        result: resultOf(scored, conceded),
        competition: match.leagueName,
      });
    }

    return {
      home: history(match.homeTeam, match.stats?.home, match.awayTeam),
      away: history(match.awayTeam, match.stats?.away, match.homeTeam),
      h2h,
      notes: ["Histórico de demonstração (sem chave de API): placares fictícios coerentes com as médias."],
    };
  }
}

/** Amostra de Poisson (algoritmo de Knuth), suficiente para médias de gols. */
function poisson(rnd: () => number, mean: number): number {
  const limit = Math.exp(-Math.max(0.05, mean));
  let k = 0;
  let p = 1;
  do {
    k += 1;
    p *= rnd();
  } while (p > limit && k < 12);
  return k - 1;
}
