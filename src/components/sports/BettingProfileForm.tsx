"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDown, Loader2, Save, UserRoundCog, X } from "lucide-react";
import type { BettingProfileView } from "@/lib/analytics/profile-data";
import {
  MARKET_LABELS,
  PROFILE_MARKETS,
  type BetDirection,
  type ProfileMarket,
} from "@/lib/analytics/profile-matcher";
import type { Sport } from "@/lib/sports-providers/types";
import { SPORT_LABELS } from "@/lib/sports-ui";
import { parseDecimal, readApiError } from "@/lib/bet-ui";
import { normalizeEntityName } from "@/lib/normalize";
import { cn } from "@/lib/utils";

const DIRECTION_LABELS: Record<BetDirection, string> = { OVER: "Over (mais)", UNDER: "Under (menos)", BOTH: "Ambos" };

const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
const oddToInput = (v: number | null) => (v === null ? "" : String(v).replace(".", ","));

/**
 * "Meu Perfil" no Radar (Etapa 3A): preferências salvas em `PUT /api/profile/betting`
 * e usadas para calcular a aderência de cada jogo.
 */
export function BettingProfileForm({
  profile,
  open,
  onToggle,
  leagueOptions,
  teamOptions,
}: {
  profile: BettingProfileView;
  open: boolean;
  onToggle: () => void;
  leagueOptions: string[];
  teamOptions: string[];
}) {
  const router = useRouter();
  const [sports, setSports] = useState<Sport[]>(profile.preferredSports);
  const [markets, setMarkets] = useState<ProfileMarket[]>(profile.favoriteMarkets);
  const [direction, setDirection] = useState<BetDirection>(profile.preferredDirection);
  const [minOdd, setMinOdd] = useState(oddToInput(profile.minOdd));
  const [maxOdd, setMaxOdd] = useState(oddToInput(profile.maxOdd));
  const [leagues, setLeagues] = useState<string[]>(profile.favoriteLeagues);
  const [teams, setTeams] = useState<string[]>(profile.favoriteTeams);
  const [minSample, setMinSample] = useState(String(profile.minSampleSize));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const summary = [
    sports.length ? sports.map((s) => SPORT_LABELS[s]).join(", ") : null,
    markets.length ? `${markets.length} mercado${markets.length > 1 ? "s" : ""}` : null,
    teams.length ? `${teams.length} time${teams.length > 1 ? "s" : ""}` : null,
    direction !== "BOTH" ? DIRECTION_LABELS[direction].split(" ")[0] : null,
  ].filter(Boolean);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const min = minOdd.trim() ? parseDecimal(minOdd) : null;
    const max = maxOdd.trim() ? parseDecimal(maxOdd) : null;
    const sample = Number(minSample);
    if ((minOdd.trim() && (min === null || min < 1)) || (maxOdd.trim() && (max === null || max < 1))) {
      setError("Odds devem ser números a partir de 1,00.");
      return;
    }
    if (min !== null && max !== null && min > max) {
      setError("A odd mínima não pode ser maior que a máxima.");
      return;
    }
    if (!Number.isInteger(sample) || sample < 1 || sample > 100) {
      setError("Amostra mínima: número inteiro de 1 a 100.");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/profile/betting", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preferredSports: sports,
          favoriteMarkets: markets,
          preferredDirection: direction,
          minOdd: min,
          maxOdd: max,
          favoriteLeagues: leagues,
          favoriteTeams: teams,
          minSampleSize: sample,
        }),
      });
      if (!res.ok) {
        const message = await readApiError(res, "Não foi possível salvar o perfil.");
        setError(message);
        toast.error(message);
        return;
      }
      toast.success("Perfil salvo. Aderência dos jogos recalculada.");
      router.refresh();
    } catch {
      setError("Falha de conexão. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section id="meu-perfil" className="rounded-2xl border border-zinc-800 bg-zinc-900/80">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left cursor-pointer"
      >
        <span className="flex items-center gap-2">
          <UserRoundCog className="h-4 w-4 text-emerald-400" />
          <span className="text-sm font-semibold text-zinc-100">Meu Perfil</span>
          <span className="hidden text-xs text-zinc-500 sm:inline">
            {profile.configured ? summary.join(" · ") || "Configurado" : "Ainda não configurado"}
          </span>
        </span>
        <ChevronDown className={cn("h-4 w-4 text-zinc-500 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <form onSubmit={save} noValidate className="space-y-4 border-t border-zinc-800 px-4 pb-4 pt-3">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Field label="Esportes">
              <div className="flex flex-wrap gap-1.5">
                {(["FOOTBALL", "NBA"] as const).map((s) => (
                  <Chip key={s} active={sports.includes(s)} onClick={() => setSports(toggle(sports, s))}>
                    {SPORT_LABELS[s]}
                  </Chip>
                ))}
              </div>
            </Field>
            <Field label="Direção preferida (totais)">
              <div className="flex flex-wrap gap-1.5">
                {(["OVER", "UNDER", "BOTH"] as const).map((d) => (
                  <Chip key={d} active={direction === d} onClick={() => setDirection(d)}>
                    {DIRECTION_LABELS[d]}
                  </Chip>
                ))}
              </div>
            </Field>
            <Field label="Mercados favoritos" className="lg:col-span-2">
              <div className="flex flex-wrap gap-1.5">
                {PROFILE_MARKETS.map((m) => (
                  <Chip key={m} active={markets.includes(m)} onClick={() => setMarkets(toggle(markets, m))}>
                    {MARKET_LABELS[m]}
                  </Chip>
                ))}
              </div>
            </Field>
            <Field label="Ligas favoritas">
              <ChipInput
                id="fav-leagues"
                values={leagues}
                onChange={setLeagues}
                options={leagueOptions}
                placeholder="Ex.: Brasileirão (Enter para adicionar)"
                max={15}
              />
            </Field>
            <Field label="Times favoritos">
              <ChipInput
                id="fav-teams"
                values={teams}
                onChange={setTeams}
                options={teamOptions}
                placeholder="Ex.: Flamengo (Enter para adicionar)"
                max={30}
              />
            </Field>
            <div className="grid grid-cols-3 gap-3 lg:col-span-2 lg:max-w-md">
              <Field label="Odd mín.">
                <input
                  className={inputCls}
                  inputMode="decimal"
                  placeholder="1,50"
                  value={minOdd}
                  onChange={(e) => setMinOdd(e.target.value)}
                />
              </Field>
              <Field label="Odd máx.">
                <input
                  className={inputCls}
                  inputMode="decimal"
                  placeholder="2,20"
                  value={maxOdd}
                  onChange={(e) => setMaxOdd(e.target.value)}
                />
              </Field>
              <Field label="Amostra mín.">
                <input
                  className={inputCls}
                  inputMode="numeric"
                  value={minSample}
                  onChange={(e) => setMinSample(e.target.value)}
                />
              </Field>
            </div>
          </div>

          <p className="text-[11px] text-zinc-500">
            A faixa de odd filtra o seu histórico; a amostra mínima é quantas seleções liquidadas são necessárias para
            a taxa histórica contar na nota.
          </p>

          {error && (
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">{error}</p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Salvar perfil
          </button>
        </form>
      )}
    </section>
  );
}

const inputCls =
  "w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-emerald-500/60 tabular-nums";

function Field({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">{label}</p>
      {children}
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer",
        active
          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
          : "border-zinc-800 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
      )}
    >
      {children}
    </button>
  );
}

function ChipInput({
  id,
  values,
  onChange,
  options,
  placeholder,
  max,
}: {
  id: string;
  values: string[];
  onChange: (next: string[]) => void;
  options: string[];
  placeholder: string;
  max: number;
}) {
  const [text, setText] = useState("");

  function add(raw: string) {
    const name = raw.trim().slice(0, 60);
    const key = normalizeEntityName(name);
    if (!key || values.length >= max || values.some((v) => normalizeEntityName(v) === key)) {
      setText("");
      return;
    }
    onChange([...values, name]);
    setText("");
  }

  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-1.5 focus-within:border-emerald-500/60">
      {values.length > 0 && (
        <div className="mb-1 flex flex-wrap gap-1">
          {values.map((v) => (
            <span
              key={v}
              className="inline-flex items-center gap-1 rounded-md bg-zinc-800 px-2 py-0.5 text-xs text-zinc-200"
            >
              {v}
              <button
                type="button"
                aria-label={`Remover ${v}`}
                onClick={() => onChange(values.filter((x) => x !== v))}
                className="text-zinc-500 hover:text-red-400 cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <input
        className="w-full bg-transparent px-1 py-0.5 text-sm text-zinc-100 placeholder:text-zinc-600 outline-none"
        list={`${id}-options`}
        placeholder={values.length >= max ? `Limite de ${max} atingido` : placeholder}
        disabled={values.length >= max}
        value={text}
        onChange={(e) => {
          const v = e.target.value;
          // Escolher uma opção do datalist já adiciona.
          if (options.includes(v)) add(v);
          else setText(v);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            add(text);
          } else if (e.key === "Backspace" && !text && values.length) {
            onChange(values.slice(0, -1));
          }
        }}
        onBlur={() => text.trim() && add(text)}
      />
      <datalist id={`${id}-options`}>
        {options.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
    </div>
  );
}
