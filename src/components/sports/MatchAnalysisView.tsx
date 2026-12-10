"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, CalendarClock, Database, FlaskConical, ShieldCheck, Swords, Target, Ticket, TrendingUp } from "lucide-react";
import type { MatchAnalysisResult } from "@/lib/analytics/matchup-data";
import type { TeamForm } from "@/lib/analytics/matchup";
import type { MatchSignal } from "@/lib/analytics/profile-matcher";
import type { NormalizedTeamStats, TeamGame } from "@/lib/sports-providers/types";
import type { MatchSummary } from "@/lib/sports-providers/service";
import type { BankrollView } from "@/lib/view-types";
import { NewBetDialog } from "@/components/bets/NewBetDialog";
import { InsightPanel, TeamName } from "@/components/sports/RadarView";
import { MATCH_STATUS_LABELS, SPORT_LABELS, formatKickoff, formatStat } from "@/lib/sports-ui";
import { cn } from "@/lib/utils";

const dayFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
});
const fullFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  weekday: "long",
  day: "2-digit",
  month: "long",
});

const TONE_DOT: Record<MatchSignal["tone"], string> = {
  positive: "bg-emerald-400",
  neutral: "bg-zinc-500",
  caution: "bg-amber-400",
};

/** Tela da Análise Profunda de Confronto (`/dashboard/radar/[matchId]`). */
export function MatchAnalysisView({
  result,
  bankrolls,
  defaultBankrollId,
}: {
  result: MatchAnalysisResult;
  bankrolls: BankrollView[];
  defaultBankrollId?: string;
}) {
  const { match, analysis, insight, source } = result;
  const [betOpen, setBetOpen] = useState(false);
  const isNba = match.sport === "NBA";
  const unit = isNba ? "pts" : "gols";
  const { home, away, h2h, projection } = analysis;
  const canBet = match.status !== "FINISHED" && bankrolls.length > 0;

  return (
    <div className="space-y-6">
      <Link
        href={`/dashboard/radar${match.eventDate ? `?date=${match.eventDate}` : ""}`}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-zinc-100"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Voltar ao Radar
      </Link>

      {/* Cabeçalho */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="font-semibold uppercase tracking-widest text-emerald-400">
            Análise do confronto · {SPORT_LABELS[match.sport]} · {match.leagueName}
          </span>
          <div className="flex items-center gap-1.5">
            {match.isMock && (
              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-semibold text-amber-400">
                DEMO
              </span>
            )}
            <span className="rounded-full border border-zinc-700 bg-zinc-800 px-2 py-0.5 font-semibold text-zinc-300">
              {MATCH_STATUS_LABELS[match.status]}
            </span>
          </div>
        </div>
        <p className="mt-1 text-xs capitalize text-zinc-500 tabular-nums">
          {fullFormatter.format(new Date(match.startsAt))} · {formatKickoff(match.startsAt)}
        </p>

        <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-4">
          <div>
            <TeamName name={match.homeTeam} form={match.stats?.home?.form ?? null} align="left" />
            <p className="mt-1 text-[10px] uppercase tracking-wider text-zinc-600">Mandante</p>
          </div>
          <span className="font-mono text-2xl font-bold text-zinc-100 tabular-nums">
            {match.status === "SCHEDULED" ? "x" : `${match.homeScore ?? "-"} – ${match.awayScore ?? "-"}`}
          </span>
          <div className="text-right">
            <TeamName name={match.awayTeam} form={match.stats?.away?.form ?? null} align="right" />
            <p className="mt-1 text-[10px] uppercase tracking-wider text-zinc-600">Visitante</p>
          </div>
        </div>

        <InsightPanel insight={insight} />

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <SourceBadge result={result} />
          {match.status !== "FINISHED" && (
            <button
              type="button"
              onClick={() => setBetOpen(true)}
              disabled={!canBet}
              title={canBet ? undefined : "Banca não encontrada"}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
            >
              <Ticket className="h-4 w-4" />
              Apostar neste jogo
            </button>
          )}
        </div>
      </section>

      {/* Médias recentes */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <AverageCard label={`${unit} feitos`} sub="média recente" home={home?.scoredAvg} away={away?.scoredAvg} higher />
        <AverageCard label={`${unit} sofridos`} sub="média recente" home={home?.concededAvg} away={away?.concededAvg} />
        <AverageCard
          label={`${unit} feitos`}
          sub="últimos 5"
          home={home?.last5ScoredAvg}
          away={away?.last5ScoredAvg}
          higher
        />
        <AverageCard
          label="Aproveitamento"
          sub={isNba ? "% de vitórias" : "% dos pontos"}
          home={home?.pointsPct}
          away={away?.pointsPct}
          suffix="%"
          decimals={0}
          higher
        />
      </section>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.2fr_1fr]">
        {/* Comparação direta */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <Swords className="h-4 w-4 text-emerald-400" /> {match.homeTeam} x {match.awayTeam}
          </h2>
          <ComparisonTable
            home={home}
            away={away}
            seasonHome={match.stats?.home ?? null}
            seasonAway={match.stats?.away ?? null}
            isNba={isNba}
            line={projection.line}
          />
          {match.stats?.note && <p className="mt-2 text-[10px] text-zinc-600">{match.stats.note}</p>}
        </section>

        {/* Leitura e projeção */}
        <section className="space-y-4">
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <Target className="h-4 w-4 text-emerald-400" /> Projeção simples
            </h2>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <Metric label={match.homeTeam} value={formatStat(projection.homeExpected)} />
              <Metric label={`Total (${unit})`} value={formatStat(projection.total)} accent />
              <Metric label={match.awayTeam} value={formatStat(projection.awayExpected)} />
            </div>
            <p className="mt-2 text-[10px] text-zinc-600">
              (Ataque de um + defesa do outro) ÷ 2 em cada lado. Linha de referência:{" "}
              <span className="tabular-nums">{formatStat(projection.line)}</span> {unit}. Não é a odd da casa.
            </p>
          </div>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <TrendingUp className="h-4 w-4 text-emerald-400" /> Desempenho e tendências
            </h2>
            <ul className="mt-3 space-y-2">
              {analysis.trends.map((t) => (
                <li key={t.text} className="flex items-start gap-2 text-xs leading-snug text-zinc-300">
                  <span className={cn("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", TONE_DOT[t.tone])} />
                  <span className="tabular-nums">{t.text}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>

      {/* Últimos jogos */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <GamesTable title={`Últimos jogos · ${match.homeTeam}`} form={home} />
        <GamesTable title={`Últimos jogos · ${match.awayTeam}`} form={away} />
      </section>

      {/* Próximos jogos (agenda em cache, sem gastar cota) */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <UpcomingTable title={`Próximos jogos · ${match.homeTeam}`} team={match.homeTeam} games={result.upcoming.home} />
        <UpcomingTable title={`Próximos jogos · ${match.awayTeam}`} team={match.awayTeam} games={result.upcoming.away} />
      </section>

      {/* Confronto direto */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
        <h2 className="text-sm font-semibold text-zinc-100">Confronto direto</h2>
        {!h2h ? (
          <p className="mt-2 text-xs text-zinc-500">
            Sem confrontos diretos recentes disponíveis {match.isMock ? "" : "no plano gratuito do provedor"}.
          </p>
        ) : (
          <>
            <div className="mt-3 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
              <Metric label={`Vitórias ${match.homeTeam}`} value={String(h2h.homeWins)} />
              {!isNba && <Metric label="Empates" value={String(h2h.draws)} />}
              <Metric label={`Vitórias ${match.awayTeam}`} value={String(h2h.awayWins)} />
              <Metric label={`Média total (${unit})`} value={formatStat(h2h.totalAvg)} accent />
            </div>
            <ul className="mt-3 divide-y divide-zinc-800/70">
              {h2h.games.map((g) => {
                const [left, right, ls, rs] = g.isHome
                  ? [match.homeTeam, match.awayTeam, g.scored, g.conceded]
                  : [match.awayTeam, match.homeTeam, g.conceded, g.scored];
                return (
                  <li key={g.date} className="grid grid-cols-[auto_1fr_auto_1fr] items-center gap-3 py-1.5 text-xs">
                    <span className="font-mono text-zinc-500 tabular-nums">{dayFormatter.format(new Date(g.date))}</span>
                    <span className="truncate text-right text-zinc-300">{left}</span>
                    <span className="font-mono font-semibold text-zinc-100 tabular-nums">
                      {ls} – {rs}
                    </span>
                    <span className="truncate text-zinc-300">{right}</span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      {(analysis.notes.length > 0 || source.notice) && (
        <ul className="space-y-1 text-[11px] text-zinc-500">
          {[source.notice, ...analysis.notes]
            .filter((n): n is string => Boolean(n))
            .filter((n, i, all) => all.indexOf(n) === i)
            .map((n) => (
              <li key={n}>• {n}</li>
            ))}
        </ul>
      )}

      <p className="flex items-center gap-1.5 text-[11px] text-zinc-600">
        <ShieldCheck className="h-3.5 w-3.5" />
        Médias, projeção e tendências são apoio analítico, não garantia de resultado. Aposte com responsabilidade (+18).
      </p>

      {betOpen && (
        <NewBetDialog
          open
          onClose={() => setBetOpen(false)}
          bankrolls={bankrolls}
          defaultBankrollId={defaultBankrollId}
          prefill={{ match, suggestion: insight.suggestion }}
        />
      )}
    </div>
  );
}

function SourceBadge({ result }: { result: MatchAnalysisResult }) {
  const { source, analysis } = result;
  const real = source.provider !== null && !source.isMock;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium",
        real ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400" : "border-amber-500/30 bg-amber-500/10 text-amber-400"
      )}
    >
      {real ? <Database className="h-3 w-3" /> : <FlaskConical className="h-3 w-3" />}
      {source.isMock
        ? "Histórico de demonstração"
        : real
          ? `Histórico real ${source.fromCache ? "em cache" : "atualizado agora"}`
          : "Histórico indisponível · usando médias em cache"}
      {real && source.fetchedAt && <span className="text-zinc-500 tabular-nums">· {formatKickoff(source.fetchedAt)}</span>}
      {real && !analysis.complete && <span className="text-zinc-500">· parcial</span>}
    </span>
  );
}

function AverageCard({
  label,
  sub,
  home,
  away,
  higher = false,
  suffix = "",
  decimals = 1,
}: {
  label: string;
  sub: string;
  home: number | null | undefined;
  away: number | null | undefined;
  /** true = maior é melhor (verde para quem tem mais); false = menor é melhor. */
  higher?: boolean;
  suffix?: string;
  decimals?: number;
}) {
  const homeBetter = isBetter(home, away, higher);
  const awayBetter = isBetter(away, home, higher);
  const show = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${formatStat(v, decimals)}${suffix}`);
  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
        {label} <span className="font-normal normal-case text-zinc-600">· {sub}</span>
      </p>
      <div className="mt-2 flex items-baseline justify-between gap-2">
        <span className={cn("text-xl font-bold tabular-nums", homeBetter ? "text-emerald-400" : "text-zinc-100")}>
          {show(home)}
        </span>
        <span className={cn("text-xl font-bold tabular-nums", awayBetter ? "text-emerald-400" : "text-zinc-100")}>
          {show(away)}
        </span>
      </div>
      <div className="mt-0.5 flex justify-between text-[10px] text-zinc-600">
        <span>Casa</span>
        <span>Fora</span>
      </div>
    </div>
  );
}

function isBetter(a: number | null | undefined, b: number | null | undefined, higher: boolean) {
  if (a === null || a === undefined || b === null || b === undefined || a === b) return false;
  return higher ? a > b : a < b;
}

function Metric({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-950/40 px-2 py-2">
      <p className={cn("text-lg font-bold tabular-nums", accent ? "text-emerald-400" : "text-zinc-100")}>{value}</p>
      <p className="truncate text-[10px] text-zinc-500">{label}</p>
    </div>
  );
}

type Row = {
  label: string;
  home: number | null | undefined;
  away: number | null | undefined;
  suffix?: string;
  decimals?: number;
  higher?: boolean;
};

function ComparisonTable({
  home,
  away,
  seasonHome,
  seasonAway,
  isNba,
  line,
}: {
  home: TeamForm | null;
  away: TeamForm | null;
  seasonHome: NormalizedTeamStats | null;
  seasonAway: NormalizedTeamStats | null;
  isNba: boolean;
  line: number;
}) {
  const unit = isNba ? "Pontos" : "Gols";
  const recent: Row[] = [
    { label: "Jogos na amostra", home: home?.sampleSize, away: away?.sampleSize, decimals: 0 },
    { label: `${unit} feitos / jogo`, home: home?.scoredAvg, away: away?.scoredAvg, higher: true },
    { label: `${unit} sofridos / jogo`, home: home?.concededAvg, away: away?.concededAvg, higher: false },
    { label: `Total ${unit.toLowerCase()} / jogo`, home: home?.totalAvg, away: away?.totalAvg },
    { label: "Vitórias", home: home?.wins, away: away?.wins, decimals: 0, higher: true },
    ...(!isNba ? [{ label: "Empates", home: home?.draws, away: away?.draws, decimals: 0 } as Row] : []),
    { label: "Derrotas", home: home?.losses, away: away?.losses, decimals: 0, higher: false },
    {
      label: "Recorte do jogo (casa / fora)",
      home: home?.home?.pointsPct,
      away: away?.away?.pointsPct,
      suffix: "%",
      decimals: 0,
      higher: true,
    },
    {
      label: `${unit} feitos no recorte`,
      home: home?.home?.scoredAvg,
      away: away?.away?.scoredAvg,
      higher: true,
    },
    {
      label: `Acima de ${formatStat(line)}`,
      home: home?.overRate,
      away: away?.overRate,
      suffix: "%",
      decimals: 0,
    },
    ...(!isNba
      ? ([
          { label: "Ambos marcam", home: home?.bttsRate, away: away?.bttsRate, suffix: "%", decimals: 0 },
          {
            label: "Sem sofrer gol",
            home: home?.cleanSheetRate,
            away: away?.cleanSheetRate,
            suffix: "%",
            decimals: 0,
            higher: true,
          },
        ] as Row[])
      : []),
  ];

  const seasonRows: Row[] = (
    isNba
      ? [
          { label: "Pontos feitos", home: seasonHome?.pointsForAvg, away: seasonAway?.pointsForAvg, higher: true },
          { label: "Pontos sofridos", home: seasonHome?.pointsAgainstAvg, away: seasonAway?.pointsAgainstAvg, higher: false },
          { label: "Rebotes", home: seasonHome?.reboundsAvg, away: seasonAway?.reboundsAvg, higher: true },
          { label: "Assistências", home: seasonHome?.assistsAvg, away: seasonAway?.assistsAvg, higher: true },
          { label: "Bolas de 3", home: seasonHome?.threesAvg, away: seasonAway?.threesAvg, higher: true },
        ]
      : [
          { label: "Gols feitos", home: seasonHome?.goalsForAvg, away: seasonAway?.goalsForAvg, higher: true },
          { label: "Gols sofridos", home: seasonHome?.goalsAgainstAvg, away: seasonAway?.goalsAgainstAvg, higher: false },
          { label: "Escanteios pró", home: seasonHome?.cornersForAvg, away: seasonAway?.cornersForAvg, higher: true },
          { label: "Escanteios contra", home: seasonHome?.cornersAgainstAvg, away: seasonAway?.cornersAgainstAvg, higher: false },
          { label: "Cartões", home: seasonHome?.cardsAvg, away: seasonAway?.cardsAvg },
          { label: "Chutes", home: seasonHome?.shotsAvg, away: seasonAway?.shotsAvg, higher: true },
        ]
  ).filter((r) => typeof r.home === "number" || typeof r.away === "number");

  const hasRecent = Boolean(home || away);
  return (
    <div className="mt-3 space-y-4">
      {hasRecent ? (
        <RowsTable caption="Últimos jogos" rows={recent} />
      ) : (
        <p className="rounded-lg border border-zinc-800 bg-zinc-950/40 px-3 py-2 text-[11px] text-zinc-500">
          Últimos jogos indisponíveis agora. Veja abaixo as médias da temporada em cache.
        </p>
      )}
      {seasonRows.length > 0 && <RowsTable caption="Médias da temporada (provedor)" rows={seasonRows} />}
    </div>
  );
}

function RowsTable({ caption, rows }: { caption: string; rows: Row[] }) {
  const show = (v: number | null | undefined, r: Row) =>
    v === null || v === undefined ? "—" : `${formatStat(v, r.decimals ?? 1)}${r.suffix ?? ""}`;
  return (
    <table className="w-full text-xs">
      <thead>
        <tr className="text-[10px] uppercase tracking-wider text-zinc-500">
          <th className="pb-1 text-left font-semibold">Casa</th>
          <th className="pb-1 text-center font-semibold">{caption}</th>
          <th className="pb-1 text-right font-semibold">Fora</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const hb = r.higher !== undefined && isBetter(r.home, r.away, r.higher);
          const ab = r.higher !== undefined && isBetter(r.away, r.home, r.higher);
          return (
            <tr key={r.label} className="border-t border-zinc-800/70">
              <td className={cn("py-1.5 font-semibold tabular-nums text-zinc-100", hb && "text-emerald-400")}>
                {show(r.home, r)}
              </td>
              <td className="py-1.5 text-center text-zinc-400">{r.label}</td>
              <td className={cn("py-1.5 text-right font-semibold tabular-nums text-zinc-100", ab && "text-emerald-400")}>
                {show(r.away, r)}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const RESULT_STYLE: Record<TeamGame["result"], string> = {
  W: "bg-emerald-500/15 text-emerald-400",
  D: "bg-zinc-800 text-zinc-400",
  L: "bg-red-500/15 text-red-400",
};
const RESULT_LABEL: Record<TeamGame["result"], string> = { W: "V", D: "E", L: "D" };
const STREAK_WORD: Record<TeamGame["result"], string> = { W: "vitórias", D: "empates", L: "derrotas" };

function UpcomingTable({ title, team, games }: { title: string; team: string; games: MatchSummary[] }) {
  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
      <h2 className="flex items-center gap-1.5 truncate text-sm font-semibold text-zinc-100">
        <CalendarClock className="h-4 w-4 shrink-0 text-zinc-500" />
        {title}
      </h2>
      {games.length === 0 ? (
        <p className="mt-2 text-xs text-zinc-500">
          Nenhum próximo jogo na agenda em cache (o Radar sincroniza até 7 dias à frente).
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-zinc-800/70">
          {games.map((g) => {
            const isHome = g.homeTeam === team;
            return (
              <li key={g.id}>
                <Link
                  href={`/dashboard/radar/${g.id}`}
                  className="grid grid-cols-[auto_1fr_auto] items-center gap-3 py-1.5 text-xs hover:text-emerald-300"
                >
                  <span className="font-mono text-zinc-500 tabular-nums">{dayFormatter.format(new Date(g.startsAt))}</span>
                  <span className="min-w-0 truncate text-zinc-300">
                    <span className="mr-1 text-[10px] text-zinc-600">{isHome ? "C" : "F"}</span>
                    {isHome ? g.awayTeam : g.homeTeam}
                  </span>
                  <span className="truncate text-[10px] text-zinc-500">{g.leagueName}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function GamesTable({ title, form }: { title: string; form: TeamForm | null }) {
  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="truncate text-sm font-semibold text-zinc-100">{title}</h2>
        {form?.streak && form.streak.count >= 2 && (
          <span className={cn("shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-semibold tabular-nums", RESULT_STYLE[form.streak.result])}>
            {form.streak.count} {STREAK_WORD[form.streak.result]} seguidas
          </span>
        )}
      </div>
      {!form ? (
        <p className="mt-2 text-xs text-zinc-500">Últimos jogos indisponíveis no momento.</p>
      ) : (
        <table className="mt-3 w-full text-xs">
          <thead>
            <tr className="text-[10px] uppercase tracking-wider text-zinc-500">
              <th className="pb-1 text-left font-semibold">Data</th>
              <th className="pb-1 text-left font-semibold">Adversário</th>
              <th className="pb-1 text-center font-semibold">Placar</th>
              <th className="pb-1 text-right font-semibold">Res.</th>
            </tr>
          </thead>
          <tbody>
            {form.games.map((g) => (
              <tr key={`${g.date}-${g.opponent}`} className="border-t border-zinc-800/70">
                <td className="py-1.5 font-mono text-zinc-500 tabular-nums">{dayFormatter.format(new Date(g.date))}</td>
                <td className="max-w-0 truncate py-1.5 text-zinc-300">
                  <span className="mr-1 text-[10px] text-zinc-600">{g.isHome ? "C" : "F"}</span>
                  {g.opponent}
                </td>
                <td className="py-1.5 text-center font-mono font-semibold text-zinc-100 tabular-nums">
                  {g.scored} – {g.conceded}
                </td>
                <td className="py-1.5 text-right">
                  <span
                    className={cn(
                      "inline-flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold",
                      RESULT_STYLE[g.result]
                    )}
                  >
                    {RESULT_LABEL[g.result]}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
