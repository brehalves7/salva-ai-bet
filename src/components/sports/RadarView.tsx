"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Database,
  FlaskConical,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Ticket,
  Users,
} from "lucide-react";
import type { MatchDetail } from "@/lib/sports-providers/service";
import type { MatchWithInsight, RadarResult } from "@/lib/analytics/profile-data";
import { BADGE_LABELS, type AdherenceBadge, type MatchInsight } from "@/lib/analytics/profile-matcher";
import type { BankrollView } from "@/lib/view-types";
import { NewBetDialog } from "@/components/bets/NewBetDialog";
import { BettingProfileForm } from "@/components/sports/BettingProfileForm";
import { RadarTour } from "@/components/sports/RadarTour";
import type { NormalizedPlayerStat, NormalizedTeamStats, Sport } from "@/lib/sports-providers/types";
import {
  MATCH_STATUS_LABELS,
  PLAYER_STATUS_LABELS,
  SPORT_LABELS,
  fetchMatchDetail,
  formatDayLabel,
  formatKickoff,
  formatStat,
  shiftDay,
  todayBrazil,
} from "@/lib/sports-ui";
import { normalizeEntityName } from "@/lib/normalize";
import { cn } from "@/lib/utils";

/**
 * Radar de Jogos: agenda do dia de Futebol e NBA com médias dos times e destaques de
 * jogadores (Etapa 2) + aderência ao perfil do apostador e ao histórico real (Etapa 3A).
 */
export function RadarView({
  result,
  sport,
  onlyHighMatch,
  bankrolls,
  defaultBankrollId,
}: {
  result: RadarResult;
  sport: Sport | null;
  onlyHighMatch: boolean;
  bankrolls: BankrollView[];
  defaultBankrollId?: string;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [refreshing, startRefresh] = useTransition();
  const [profileOpen, setProfileOpen] = useState(!result.profileConfigured);
  const [betFor, setBetFor] = useState<MatchWithInsight | null>(null);
  const date = result.date;

  const href = (next: { date?: string; sport?: Sport | null; high?: boolean }) => {
    const params = new URLSearchParams();
    const d = next.date ?? date;
    const s = next.sport === undefined ? sport : next.sport;
    const h = next.high === undefined ? onlyHighMatch : next.high;
    if (d !== todayBrazil()) params.set("date", d);
    if (s) params.set("sport", s);
    if (h) params.set("onlyHighMatch", "true");
    const qs = params.toString();
    return `/dashboard/radar${qs ? `?${qs}` : ""}`;
  };

  // Sugestões do formulário de perfil: ligas e times da agenda carregada.
  const leagueOptions = useMemo(
    () => [...new Set(result.matches.map((m) => m.leagueName))].sort(),
    [result.matches]
  );
  const teamOptions = useMemo(
    () => [...new Set(result.matches.flatMap((m) => [m.homeTeam, m.awayTeam]))].sort(),
    [result.matches]
  );

  function openProfile() {
    setProfileOpen(true);
    requestAnimationFrame(() =>
      document.getElementById("meu-perfil")?.scrollIntoView({ behavior: "smooth", block: "start" })
    );
  }

  const filtered = useMemo(() => {
    const term = normalizeEntityName(search);
    if (!term) return result.matches;
    return result.matches.filter(
      (m) =>
        normalizeEntityName(m.homeTeam).includes(term) ||
        normalizeEntityName(m.awayTeam).includes(term) ||
        normalizeEntityName(m.leagueName).includes(term)
    );
  }, [result.matches, search]);

  const grouped = useMemo(() => {
    const map = new Map<string, MatchWithInsight[]>();
    for (const m of filtered) {
      const key = `${SPORT_LABELS[m.sport]} · ${m.leagueName}`;
      map.set(key, [...(map.get(key) ?? []), m]);
    }
    return [...map.entries()];
  }, [filtered]);

  function refresh() {
    startRefresh(async () => {
      const params = new URLSearchParams({ date, refresh: "1" });
      if (sport) params.set("sport", sport);
      try {
        const res = await fetch(`/api/sports/matches?${params}`);
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.error ?? "Não foi possível atualizar.");
        toast.success("Agenda atualizada (respeitando a cota gratuita).");
        router.refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Falha de conexão.");
      }
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-zinc-800/80 pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">Radar de Jogos</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">
            Agenda · <span className="capitalize">{formatDayLabel(date)}</span>
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Futebol e NBA com médias, destaques e a aderência de cada jogo ao seu perfil e ao seu histórico real.
          </p>
        </div>
        <button
          type="button"
          onClick={refresh}
          disabled={refreshing}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-800 px-4 py-2.5 text-sm font-medium text-zinc-300 transition-colors hover:bg-zinc-800 disabled:opacity-60 cursor-pointer"
        >
          {refreshing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          Atualizar
        </button>
      </div>

      <RadarTour
        profileConfigured={result.profileConfigured}
        onlyHighMatch={onlyHighMatch}
        highMatchHref={href({ high: !onlyHighMatch })}
        onOpenProfile={openProfile}
      />

      <BettingProfileForm
        key={result.profile.updatedAt ?? "novo"}
        profile={result.profile}
        open={profileOpen}
        onToggle={() => setProfileOpen((v) => !v)}
        leagueOptions={leagueOptions}
        teamOptions={teamOptions}
      />

      {/* Filtros */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-xl border border-zinc-800 bg-zinc-900/80 p-1">
            <Link
              href={href({ date: shiftDay(date, -1) })}
              aria-label="Dia anterior"
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <ChevronLeft className="h-4 w-4" />
            </Link>
            <span className="min-w-24 px-2 text-center text-sm font-semibold capitalize text-zinc-100 tabular-nums">
              {formatDayLabel(date)}
            </span>
            <Link
              href={href({ date: shiftDay(date, 1) })}
              aria-label="Próximo dia"
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <ChevronRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="flex rounded-xl border border-zinc-800 bg-zinc-900/80 p-1 text-xs">
            {([null, "FOOTBALL", "NBA"] as const).map((s) => (
              <Link
                key={s ?? "ALL"}
                href={href({ sport: s })}
                className={cn(
                  "rounded-lg px-3 py-1.5 font-semibold transition-colors",
                  sport === s ? "bg-zinc-800 text-zinc-50" : "text-zinc-500 hover:text-zinc-200"
                )}
              >
                {s ? SPORT_LABELS[s] : "Todos"}
              </Link>
            ))}
          </div>
          <Link
            href={href({ high: !onlyHighMatch })}
            aria-pressed={onlyHighMatch}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors",
              onlyHighMatch
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                : "border-zinc-800 bg-zinc-900/80 text-zinc-400 hover:text-zinc-200"
            )}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Só alta aderência
            {onlyHighMatch && (
              <span className="text-zinc-500 tabular-nums">
                ({result.matches.length}/{result.totalMatches})
              </span>
            )}
          </Link>
        </div>
        <div className="relative sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-600" />
          <input
            className="w-full rounded-xl border border-zinc-800 bg-zinc-900/80 py-2 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-emerald-500/60"
            placeholder="Buscar time ou liga"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Origem dos dados */}
      <div className="flex flex-wrap gap-2">
        {result.sources.map((src) => (
          <span
            key={src.sport}
            title={src.notice ?? undefined}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium",
              src.isMock
                ? "border-amber-500/30 bg-amber-500/10 text-amber-400"
                : "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
            )}
          >
            {src.isMock ? <FlaskConical className="h-3 w-3" /> : <Database className="h-3 w-3" />}
            {SPORT_LABELS[src.sport]}: {src.isMock ? "modo demonstração" : "dados reais em cache"}
            {src.syncedAt && (
              <span className="text-zinc-500 tabular-nums">· {formatKickoff(src.syncedAt)}</span>
            )}
            {src.quota && (
              <span className="text-zinc-500 tabular-nums">
                · {src.quota.used}/{src.quota.limit} req/{src.quota.window}
              </span>
            )}
          </span>
        ))}
      </div>
      {result.sources.some((s) => s.notice) && (
        <p className="text-xs text-zinc-500">
          {result.sources
            .filter((s) => s.notice)
            .map((s) => s.notice)
            .join(" ")}
        </p>
      )}

      {grouped.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-10 text-center">
          <p className="text-sm font-semibold text-zinc-200">Nenhum jogo encontrado</p>
          <p className="mt-1 text-xs text-zinc-500">
            {search
              ? "Ajuste a busca ou troque o dia."
              : onlyHighMatch
                ? `Nenhum dos ${result.totalMatches} jogos do dia tem alta aderência ao seu perfil. Ajuste o perfil ou mostre todos.`
                : "Sem jogos nas ligas acompanhadas neste dia. Troque o dia acima."}
          </p>
          {onlyHighMatch && !search && (
            <Link href={href({ high: false })} className="mt-3 inline-block text-xs font-semibold text-emerald-400">
              Mostrar todos os jogos
            </Link>
          )}
        </div>
      ) : (
        grouped.map(([group, matches]) => (
          <section key={group} className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-widest text-zinc-500">{group}</h2>
            <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
              {matches.map((m) => (
                <MatchCard key={m.id} match={m} onBet={() => setBetFor(m)} canBet={bankrolls.length > 0} />
              ))}
            </div>
          </section>
        ))
      )}

      <p className="flex items-center gap-1.5 text-[11px] text-zinc-600">
        <ShieldCheck className="h-3.5 w-3.5" />
        Aderência e sinais são apoio analítico com base em médias e no seu histórico. Não são garantia de resultado.
        Aposte com responsabilidade (+18).
      </p>

      {betFor && (
        <NewBetDialog
          key={betFor.id}
          open
          onClose={() => setBetFor(null)}
          bankrolls={bankrolls}
          defaultBankrollId={defaultBankrollId}
          prefill={{ match: betFor, suggestion: betFor.insight.suggestion }}
        />
      )}
    </div>
  );
}

function MatchCard({ match, onBet, canBet }: { match: MatchWithInsight; onBet: () => void; canBet: boolean }) {
  const [detail, setDetail] = useState<MatchDetail | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stats = detail?.stats ?? match.stats;
  const isNba = match.sport === "NBA";

  async function togglePlayers() {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    if (detail) return;
    setLoading(true);
    setError(null);
    try {
      setDetail(await fetchMatchDetail(match.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar jogadores.");
    } finally {
      setLoading(false);
    }
  }

  const rows: { label: string; key: keyof NormalizedTeamStats }[] = isNba
    ? [
        { label: "Pontos feitos", key: "pointsForAvg" },
        { label: "Pontos sofridos", key: "pointsAgainstAvg" },
        { label: "Rebotes", key: "reboundsAvg" },
        { label: "Assistências", key: "assistsAvg" },
        { label: "Bolas de 3", key: "threesAvg" },
      ]
    : [
        { label: "Gols feitos", key: "goalsForAvg" },
        { label: "Gols sofridos", key: "goalsAgainstAvg" },
        { label: "Escanteios pró", key: "cornersForAvg" },
        { label: "Escanteios contra", key: "cornersAgainstAvg" },
        { label: "Cartões", key: "cardsAvg" },
        { label: "Chutes", key: "shotsAvg" },
      ];
  // Esconde linhas que o plano gratuito não fornece para nenhum dos lados.
  const isNum = (v: unknown) => typeof v === "number";
  const visibleRows = rows.filter((r) => isNum(stats?.home?.[r.key]) || isNum(stats?.away?.[r.key]));

  const highlights = detail ? topPlayers(detail.players) : match.highlights;

  return (
    <article className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="font-mono text-zinc-400 tabular-nums">{formatKickoff(match.startsAt)}</span>
        <div className="flex items-center gap-1.5">
          {match.isMock && (
            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-amber-400">
              DEMO
            </span>
          )}
          <span
            className={cn(
              "rounded-full border px-2 py-0.5 font-semibold",
              match.status === "LIVE"
                ? "border-amber-500/30 bg-amber-500/10 text-amber-400"
                : match.status === "FINISHED"
                  ? "border-zinc-700 bg-zinc-800 text-zinc-400"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
            )}
          >
            {MATCH_STATUS_LABELS[match.status]}
          </span>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <TeamName name={match.homeTeam} form={stats?.home?.form ?? null} align="left" />
        <span className="font-mono text-lg font-bold text-zinc-100 tabular-nums">
          {match.status === "SCHEDULED" ? "x" : `${match.homeScore ?? "-"} – ${match.awayScore ?? "-"}`}
        </span>
        <TeamName name={match.awayTeam} form={stats?.away?.form ?? null} align="right" />
      </div>

      <InsightPanel insight={match.insight} />

      {visibleRows.length > 0 ? (
        <table className="mt-4 w-full text-xs">
          <thead>
            <tr className="text-[10px] uppercase tracking-wider text-zinc-500">
              <th className="pb-1 text-left font-semibold">Casa</th>
              <th className="pb-1 text-center font-semibold">Média por jogo</th>
              <th className="pb-1 text-right font-semibold">Fora</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((r) => {
              const h = stats?.home?.[r.key] as number | null | undefined;
              const a = stats?.away?.[r.key] as number | null | undefined;
              return (
                <tr key={r.key} className="border-t border-zinc-800/70">
                  <td className={cn("py-1.5 font-semibold tabular-nums", better(h, a, r.key) && "text-emerald-400")}>
                    {formatStat(h)}
                  </td>
                  <td className="py-1.5 text-center text-zinc-400">{r.label}</td>
                  <td
                    className={cn(
                      "py-1.5 text-right font-semibold tabular-nums",
                      better(a, h, r.key) && "text-emerald-400"
                    )}
                  >
                    {formatStat(a)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="mt-4 rounded-lg border border-zinc-800 bg-zinc-950/40 px-3 py-2 text-[11px] text-zinc-500">
          Médias ainda não carregadas para este jogo (cota gratuita priorizada para as ligas principais).
          Abra os jogadores para tentar buscar.
        </p>
      )}
      {stats?.note && <p className="mt-2 text-[10px] text-zinc-600">{stats.note}</p>}

      {highlights.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {highlights.map((p) => (
            <span
              key={`${p.normalizedTeam}-${p.normalizedName}`}
              className="rounded-lg border border-zinc-800 bg-zinc-950/60 px-2 py-1 text-[11px] text-zinc-300"
            >
              <span className="font-semibold text-zinc-100">{p.name}</span>{" "}
              <span className="text-zinc-500 tabular-nums">{playerLine(p, isNba)}</span>
            </span>
          ))}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={togglePlayers}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer"
        >
          <Users className="h-3.5 w-3.5" />
          {open ? "Ocultar jogadores" : "Ver jogadores"}
          {match.playerCount !== null && !open && (
            <span className="text-zinc-500 tabular-nums">({match.playerCount})</span>
          )}
        </button>
        <div className="flex flex-wrap items-center gap-2">
        <Link
          href={`/dashboard/radar/${match.id}`}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition-colors hover:border-emerald-500/50 hover:text-emerald-300"
        >
          <BarChart3 className="h-3.5 w-3.5" />
          Ver Confronto
        </Link>
        {match.status !== "FINISHED" && (
          <button
            type="button"
            onClick={onBet}
            disabled={!canBet}
            title={canBet ? undefined : "Banca não encontrada"}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
          >
            <Ticket className="h-3.5 w-3.5" />
            Apostar neste jogo
          </button>
        )}
        </div>
      </div>

      {open && (
        <div className="mt-2 rounded-xl border border-zinc-800 bg-zinc-950/40 p-2">
          {loading && (
            <p className="flex items-center gap-2 p-2 text-xs text-zinc-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando elenco…
            </p>
          )}
          {error && <p className="p-2 text-xs text-red-400">{error}</p>}
          {detail?.notice && <p className="p-2 text-xs text-amber-400">{detail.notice}</p>}
          {detail && detail.players.length === 0 && !detail.notice && (
            <p className="p-2 text-xs text-zinc-500">Elenco indisponível no plano gratuito para este jogo.</p>
          )}
          {detail && detail.players.length > 0 && (
            <div className="grid max-h-72 grid-cols-1 gap-x-4 overflow-y-auto sm:grid-cols-2">
              {[match.homeTeam, match.awayTeam].map((team) => (
                <ul key={team} className="space-y-0.5">
                  <li className="px-1 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    {team}
                  </li>
                  {detail.players
                    .filter((p) => p.normalizedTeam === normalizeEntityName(team))
                    .map((p) => (
                      <li
                        key={`${p.normalizedName}-${p.number ?? ""}`}
                        className="flex items-center justify-between gap-2 rounded px-1 py-0.5 text-[11px]"
                      >
                        <span className="truncate text-zinc-200">
                          {p.number !== null && (
                            <span className="mr-1 font-mono text-zinc-600 tabular-nums">{p.number}</span>
                          )}
                          {p.name}
                          {p.position && <span className="ml-1 text-zinc-600">{p.position}</span>}
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          <span className="text-zinc-500 tabular-nums">{playerLine(p, isNba)}</span>
                          {p.status !== "AVAILABLE" && p.status !== "UNKNOWN" && (
                            <span
                              className={cn(
                                "rounded px-1 text-[9px] font-semibold",
                                p.status === "INJURED" ? "bg-red-500/10 text-red-400" : "bg-amber-500/10 text-amber-400"
                              )}
                            >
                              {PLAYER_STATUS_LABELS[p.status]}
                            </span>
                          )}
                        </span>
                      </li>
                    ))}
                </ul>
              ))}
            </div>
          )}
        </div>
      )}
    </article>
  );
}

const BADGE_STYLES: Record<AdherenceBadge, string> = {
  ALTA_ADERENCIA: "border-emerald-500/40 bg-emerald-500/10 text-emerald-400",
  MODERADA: "border-amber-500/40 bg-amber-500/10 text-amber-400",
  FORA_DO_PERFIL: "border-zinc-700 bg-zinc-800 text-zinc-400",
};

const SIGNAL_DOT = {
  positive: "bg-emerald-400",
  neutral: "bg-zinc-500",
  caution: "bg-amber-400",
} as const;

export function InsightPanel({ insight }: { insight: MatchInsight }) {
  const h = insight.history;
  return (
    <div className="mt-3 rounded-xl border border-zinc-800 bg-zinc-950/40 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
            BADGE_STYLES[insight.badge]
          )}
        >
          <Sparkles className="h-3 w-3" />
          {BADGE_LABELS[insight.badge]}
          <span className="tabular-nums opacity-80">{insight.adherenceScore}/100</span>
        </span>
        <span
          className="text-[11px] text-zinc-400"
          title={h.warning ?? `Recorte: ${h.scopeLabel}. VOID fora da taxa (${h.voids}).`}
        >
          Seu histórico:{" "}
          {h.winrate === null ? (
            <span className="text-zinc-500">sem dados</span>
          ) : (
            <span
              className={cn(
                "font-semibold tabular-nums",
                !h.sampleOk ? "text-amber-400" : h.winrate >= 50 ? "text-emerald-400" : "text-red-400"
              )}
            >
              {formatStat(h.winrate)}% <span className="font-normal text-zinc-500">({h.hits}/{h.total})</span>
            </span>
          )}
        </span>
      </div>
      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-zinc-800">
        <div
          className={cn(
            "h-full rounded-full",
            insight.badge === "ALTA_ADERENCIA"
              ? "bg-emerald-500"
              : insight.badge === "MODERADA"
                ? "bg-amber-500"
                : "bg-zinc-600"
          )}
          style={{ width: `${insight.adherenceScore}%` }}
        />
      </div>
      {insight.signals.length > 0 && (
        <ul className="mt-2 space-y-1">
          {insight.signals.map((s) => (
            <li key={s.text} className="flex items-start gap-2 text-[11px] leading-snug text-zinc-400">
              <span className={cn("mt-1 h-1.5 w-1.5 shrink-0 rounded-full", SIGNAL_DOT[s.tone])} />
              <span className="tabular-nums">{s.text}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function TeamName({ name, form, align }: { name: string; form: string | null; align: "left" | "right" }) {
  return (
    <div className={cn("min-w-0", align === "right" && "text-right")}>
      <p className="truncate text-sm font-semibold text-zinc-50">{name}</p>
      {form && (
        <p className={cn("mt-1 flex gap-0.5", align === "right" && "justify-end")}>
          {form.split("").map((r, i) => (
            <span
              key={i}
              className={cn(
                "flex h-4 w-4 items-center justify-center rounded text-[9px] font-bold",
                r === "W" ? "bg-emerald-500/15 text-emerald-400" : r === "L" ? "bg-red-500/15 text-red-400" : "bg-zinc-800 text-zinc-400"
              )}
            >
              {r === "W" ? "V" : r === "L" ? "D" : "E"}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

/** Maior é melhor, exceto nas métricas "sofridos/contra". */
function better(a: number | null | undefined, b: number | null | undefined, key: keyof NormalizedTeamStats) {
  if (a === null || a === undefined || b === null || b === undefined || a === b) return false;
  const lowerIsBetter = key === "goalsAgainstAvg" || key === "pointsAgainstAvg" || key === "cornersAgainstAvg";
  return lowerIsBetter ? a < b : a > b;
}

function playerLine(p: NormalizedPlayerStat, isNba: boolean) {
  const a = p.averages;
  if (isNba) {
    const parts = [
      a.points !== null && `${formatStat(a.points)} pts`,
      a.rebounds !== null && `${formatStat(a.rebounds)} reb`,
      a.assists !== null && `${formatStat(a.assists)} ast`,
    ].filter(Boolean);
    return parts.join(" · ");
  }
  const parts = [
    a.goals !== null && `${formatStat(a.goals, 2)} gols/j`,
    a.shots !== null && `${formatStat(a.shots)} chutes`,
  ].filter(Boolean);
  return parts.join(" · ");
}

function topPlayers(players: NormalizedPlayerStat[]) {
  const score = (p: NormalizedPlayerStat) =>
    (p.averages.points ?? 0) + (p.averages.goals ?? 0) * 40 + (p.averages.shots ?? 0) * 5;
  const byTeam = new Map<string, NormalizedPlayerStat[]>();
  for (const p of players) {
    if (p.status === "INJURED") continue;
    byTeam.set(p.normalizedTeam, [...(byTeam.get(p.normalizedTeam) ?? []), p]);
  }
  return [...byTeam.values()].flatMap((list) =>
    list.some((p) => score(p) > 0) ? [...list].sort((a, b) => score(b) - score(a)).slice(0, 3) : []
  );
}
