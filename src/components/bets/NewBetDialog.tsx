"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { BetStatus, MarketCategory } from "@prisma/client";
import { Layers, Loader2, Plus, Trash2, Wand2 } from "lucide-react";
import { Modal, inputClass, labelClass } from "@/components/bets/Modal";
import {
  BET_TYPE_LABELS,
  CATEGORY_LABELS,
  FORM_CATEGORIES,
  STATUS_LABELS,
  parseDecimal,
  readApiError,
} from "@/lib/bet-ui";
import type { BankrollView, BetView, SelectionView } from "@/lib/view-types";
import {
  calculateUnits,
  classifyBetType,
  cn,
  formatBRL,
  formatOdd,
  formatUnits,
} from "@/lib/utils";

type EntityKind = "TEAM" | "PLAYER";

interface SelectionDraft {
  key: string;
  matchName: string;
  entityKind: EntityKind;
  entityName: string;
  marketCategory: MarketCategory;
  market: string;
  line: string;
  odd: string;
  /** Resultado já gravado da perna (preservado ao editar o bilhete). */
  status: BetStatus;
  /** Campos vindos de outros canais que o formulário não edita, mas não pode perder. */
  extra: Pick<SelectionView, "sport" | "league" | "homeTeam" | "awayTeam"> | null;
}

let draftCounter = 0;
function emptySelection(matchName = ""): SelectionDraft {
  draftCounter += 1;
  return {
    key: `sel-${draftCounter}`,
    matchName,
    entityKind: "TEAM",
    entityName: "",
    marketCategory: "ESCANTEIOS",
    market: "",
    line: "",
    odd: "",
    status: "PENDING",
    extra: null,
  };
}

const numberToInput = (value: number | null) => (value === null ? "" : String(value));

function selectionFromView(sel: SelectionView): SelectionDraft {
  draftCounter += 1;
  return {
    key: `sel-${draftCounter}`,
    matchName: sel.matchName,
    entityKind: sel.playerName ? "PLAYER" : "TEAM",
    entityName: sel.playerName ?? sel.teamName ?? "",
    marketCategory: sel.marketCategory,
    market: sel.market,
    line: numberToInput(sel.lineValue),
    odd: numberToInput(sel.odd),
    status: sel.status,
    extra: { sport: sel.sport, league: sel.league, homeTeam: sel.homeTeam, awayTeam: sel.awayTeam },
  };
}

/** Odd total só vira campo preenchido quando difere do produto das odds (odd turbinada / Criar Aposta). */
function initialTotalOdd(bet: BetView): string {
  if (bet.type === "CRIAR_APOSTA") return numberToInput(bet.totalOdd);
  const odds = bet.selections.map((s) => s.odd);
  if (odds.some((o) => o === null)) return numberToInput(bet.totalOdd);
  const product = Math.round(odds.reduce<number>((acc, o) => acc * (o as number), 1) * 100) / 100;
  return Math.abs(product - bet.totalOdd) < 0.005 ? "" : numberToInput(bet.totalOdd);
}

/** Descrição do mercado quando o usuário não escreve uma (ex.: "Escanteios 8.5 - Flamengo"). */
function autoMarket(sel: SelectionDraft): string {
  const parts = [CATEGORY_LABELS[sel.marketCategory]];
  const line = parseDecimal(sel.line);
  if (line !== null) parts.push(String(line));
  let text = parts.join(" ");
  if (sel.entityName.trim()) text += ` - ${sel.entityName.trim()}`;
  return text;
}

/**
 * Formulário de bilhete: cria (`POST /api/bets`) ou, com `bet`, edita
 * (`PATCH /api/bets/[id]`) mantendo o resultado já gravado de cada perna.
 */
export function NewBetDialog({
  open,
  onClose,
  bankroll,
  bet,
}: {
  open: boolean;
  onClose: () => void;
  bankroll: BankrollView;
  bet?: BetView;
}) {
  const router = useRouter();
  const isEdit = Boolean(bet);
  const [selections, setSelections] = useState<SelectionDraft[]>(() =>
    bet && bet.selections.length > 0 ? bet.selections.map(selectionFromView) : [emptySelection()]
  );
  const [betBuilder, setBetBuilder] = useState(bet?.type === "CRIAR_APOSTA");
  const [builderMatch, setBuilderMatch] = useState(
    bet?.type === "CRIAR_APOSTA" ? bet.selections[0]?.matchName ?? "" : ""
  );
  const [stake, setStake] = useState(bet ? bet.stake.toFixed(2).replace(".", ",") : "");
  const [totalOddInput, setTotalOddInput] = useState(bet ? initialTotalOdd(bet) : "");
  const [bookmaker, setBookmaker] = useState(bet?.bookmaker ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isBuilder = betBuilder && selections.length >= 2;

  const summary = useMemo(() => {
    const stakeValue = parseDecimal(stake);
    const odds = selections.map((s) => parseDecimal(s.odd));
    const allOdds = odds.every((o) => o !== null && o >= 1);
    const productOdd = allOdds
      ? Math.round(odds.reduce<number>((acc, o) => acc * (o as number), 1) * 100) / 100
      : null;
    const typedOdd = parseDecimal(totalOddInput);
    const totalOdd = typedOdd ?? (isBuilder ? null : productOdd);
    const potentialReturn =
      stakeValue !== null && totalOdd !== null ? stakeValue * totalOdd : null;

    return {
      type: classifyBetType(selections.length, isBuilder),
      stake: stakeValue,
      productOdd,
      totalOdd,
      potentialReturn,
      profit: potentialReturn !== null && stakeValue !== null ? potentialReturn - stakeValue : null,
      units: stakeValue !== null ? calculateUnits(stakeValue, bankroll.unitValue) : null,
    };
  }, [selections, stake, totalOddInput, isBuilder, bankroll.unitValue]);

  function reset() {
    setSelections([emptySelection()]);
    setBetBuilder(false);
    setBuilderMatch("");
    setStake("");
    setTotalOddInput("");
    setBookmaker("");
    setError(null);
  }

  function close() {
    if (submitting) return;
    if (!isEdit) reset();
    onClose();
  }

  function updateSelection(key: string, patch: Partial<SelectionDraft>) {
    setSelections((prev) => prev.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  }

  function addSelection() {
    setSelections((prev) => [
      ...prev,
      emptySelection(betBuilder ? "" : prev[prev.length - 1]?.matchName ?? ""),
    ]);
  }

  function removeSelection(key: string) {
    setSelections((prev) => (prev.length > 1 ? prev.filter((s) => s.key !== key) : prev));
  }

  function validate(): string | null {
    if (!bankroll.id) return "Banca não encontrada. Recarregue a página.";
    if (summary.stake === null || summary.stake <= 0) return "Informe o valor apostado (R$).";
    if (isBuilder && !builderMatch.trim()) return "Informe o jogo do Criar Aposta.";

    for (const [i, sel] of selections.entries()) {
      const label = `Seleção ${i + 1}`;
      if (!isBuilder && !sel.matchName.trim()) return `${label}: informe o jogo.`;
      const odd = parseDecimal(sel.odd);
      if (sel.odd.trim() && (odd === null || odd < 1)) return `${label}: odd inválida.`;
      if (!isBuilder && odd === null && parseDecimal(totalOddInput) === null) {
        return `${label}: informe a odd (ou a odd total do bilhete).`;
      }
      if (sel.line.trim() && parseDecimal(sel.line) === null) return `${label}: linha inválida.`;
    }

    if (summary.totalOdd === null) {
      return isBuilder
        ? "Informe a odd total do Criar Aposta (a casa calcula a odd combinada)."
        : "Informe a odd total do bilhete.";
    }
    if (summary.totalOdd < 1) return "A odd total deve ser maior ou igual a 1.";
    return null;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setSubmitting(true);

    const selectionsPayload = selections.map((sel) => ({
      ...(sel.extra ?? {}),
      matchName: (isBuilder ? builderMatch : sel.matchName).trim(),
      teamName: sel.entityKind === "TEAM" ? sel.entityName.trim() || null : null,
      playerName: sel.entityKind === "PLAYER" ? sel.entityName.trim() || null : null,
      marketCategory: sel.marketCategory,
      market: sel.market.trim() || autoMarket(sel),
      lineValue: parseDecimal(sel.line),
      odd: parseDecimal(sel.odd),
      status: sel.status,
    }));

    const payload = isEdit
      ? {
          stake: summary.stake,
          // Na edição a odd total é sempre enviada (a API manteria a antiga se omitida).
          totalOdd: summary.totalOdd,
          bookmaker: bookmaker.trim(),
          isBetBuilder: isBuilder,
          selections: selectionsPayload,
        }
      : {
          bankrollId: bankroll.id,
          stake: summary.stake,
          totalOdd: parseDecimal(totalOddInput) ?? undefined,
          bookmaker: bookmaker.trim() || undefined,
          isBetBuilder: isBuilder,
          selections: selectionsPayload,
        };

    try {
      const res = await fetch(isEdit ? `/api/bets/${bet!.id}` : "/api/bets", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const message = await readApiError(
          res,
          isEdit ? "Não foi possível salvar as alterações." : "Não foi possível registrar a aposta."
        );
        setError(message);
        toast.error(message);
        return;
      }
      toast.success(
        isEdit
          ? "Aposta atualizada. Banca, unidades e Raio-X recalculados."
          : `${BET_TYPE_LABELS[summary.type]} registrada na ${bankroll.name}.`
      );
      if (!isEdit) reset();
      onClose();
      router.refresh();
    } catch {
      setError("Falha de conexão. Verifique a internet e tente novamente.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={close}
      busy={submitting}
      title={isEdit ? "Editar aposta" : "Nova Aposta"}
      description={
        isEdit
          ? "Corrija stake, odds, casa ou seleções. O resultado de cada perna é mantido; para mudá-lo use Liquidar/Corrigir."
          : "Registre o bilhete com todas as seleções para alimentar o Raio-X."
      }
      className="sm:max-w-3xl"
      footer={
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs sm:grid-cols-4">
            <div>
              <dt className="text-zinc-500">Tipo</dt>
              <dd className="font-semibold text-emerald-400">{BET_TYPE_LABELS[summary.type]}</dd>
            </div>
            <div>
              <dt className="text-zinc-500">Odd total</dt>
              <dd className="font-mono font-semibold text-zinc-100 tabular-nums">
                {summary.totalOdd !== null ? formatOdd(summary.totalOdd) : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-zinc-500">Retorno potencial</dt>
              <dd className="font-semibold text-zinc-100 tabular-nums">
                {summary.potentialReturn !== null ? formatBRL(summary.potentialReturn) : "—"}
                {summary.profit !== null && (
                  <span className="ml-1 text-[11px] font-medium text-emerald-400">
                    ({formatBRL(summary.profit, { showSign: true })})
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-zinc-500">Unidades</dt>
              <dd className="font-semibold text-amber-400 tabular-nums">
                {summary.units !== null ? formatUnits(summary.units) : "—"}
                <span className="ml-1 text-[11px] font-normal text-zinc-500">
                  (1u = {formatBRL(bankroll.unitValue)})
                </span>
              </dd>
            </div>
          </dl>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={close}
              disabled={submitting}
              className="rounded-xl border border-zinc-800 px-4 py-2.5 text-sm font-medium text-zinc-300 transition-colors hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="new-bet-form"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isEdit ? "Salvar alterações" : "Registrar aposta"}
            </button>
          </div>
        </div>
      }
    >
      <form id="new-bet-form" onSubmit={submit} className="space-y-5" noValidate>
        {/* Criar Aposta */}
        <label
          className={cn(
            "flex items-start gap-3 rounded-xl border p-3 transition-colors cursor-pointer",
            betBuilder ? "border-emerald-500/40 bg-emerald-500/5" : "border-zinc-800 bg-zinc-950/40"
          )}
        >
          <input
            type="checkbox"
            checked={betBuilder}
            onChange={(e) => {
              const checked = e.target.checked;
              setBetBuilder(checked);
              if (checked && !builderMatch) setBuilderMatch(selections[0]?.matchName ?? "");
              if (checked && selections.length < 2) {
                setSelections((prev) => [...prev, emptySelection()]);
              }
            }}
            className="mt-0.5 h-4 w-4 accent-emerald-500"
          />
          <span>
            <span className="flex items-center gap-1.5 text-sm font-semibold text-zinc-100">
              <Wand2 className="h-4 w-4 text-emerald-400" />
              Criar Aposta / Bet Builder
            </span>
            <span className="mt-0.5 block text-xs text-zinc-400">
              Várias seleções no mesmo jogo com odd combinada pela casa. A odd de cada perna é opcional.
            </span>
          </span>
        </label>

        {isBuilder && (
          <div>
            <label className={labelClass} htmlFor="builder-match">
              Jogo
            </label>
            <input
              id="builder-match"
              className={inputClass}
              placeholder="Ex.: Flamengo x Palmeiras"
              value={builderMatch}
              onChange={(e) => setBuilderMatch(e.target.value)}
            />
          </div>
        )}

        {/* Seleções */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-zinc-200">
              <Layers className="h-4 w-4 text-zinc-500" />
              Seleções <span className="text-zinc-500 tabular-nums">({selections.length})</span>
            </h3>
            <button
              type="button"
              onClick={addSelection}
              disabled={selections.length >= 30}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-semibold text-emerald-400 transition-colors hover:bg-emerald-500/20 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Adicionar seleção
            </button>
          </div>

          {selections.map((sel, i) => (
            <div
              key={sel.key}
              className="rounded-xl border border-zinc-800 bg-zinc-950/40 p-3"
            >
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-2 text-xs font-semibold text-zinc-400">
                  Seleção {i + 1}
                  {isEdit && sel.status !== "PENDING" && (
                    <span
                      className={cn(
                        "rounded-full border px-2 py-0.5 text-[10px]",
                        sel.status === "GREEN" || sel.status === "HALF_GREEN"
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                          : sel.status === "RED" || sel.status === "HALF_RED"
                            ? "border-red-500/30 bg-red-500/10 text-red-400"
                            : "border-zinc-700 bg-zinc-800 text-zinc-300"
                      )}
                    >
                      {STATUS_LABELS[sel.status]}
                    </span>
                  )}
                </span>
                {selections.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeSelection(sel.key)}
                    aria-label={`Remover seleção ${i + 1}`}
                    className="rounded-md p-1 text-zinc-500 transition-colors hover:bg-red-500/10 hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-6">
                {!isBuilder && (
                  <div className="sm:col-span-3">
                    <label className={labelClass}>Jogo</label>
                    <input
                      className={inputClass}
                      placeholder="Ex.: Flamengo x Palmeiras"
                      value={sel.matchName}
                      onChange={(e) => updateSelection(sel.key, { matchName: e.target.value })}
                    />
                  </div>
                )}

                <div className={isBuilder ? "sm:col-span-4" : "sm:col-span-3"}>
                  <div className="mb-1 flex items-center justify-between">
                    <span className={cn(labelClass, "mb-0")}>
                      {sel.entityKind === "TEAM" ? "Time" : "Jogador"}
                    </span>
                    <div className="flex rounded-md border border-zinc-800 bg-zinc-950 p-0.5 text-[10px]">
                      {(["TEAM", "PLAYER"] as const).map((kind) => (
                        <button
                          key={kind}
                          type="button"
                          onClick={() => updateSelection(sel.key, { entityKind: kind })}
                          className={cn(
                            "rounded px-1.5 py-0.5 font-semibold transition-colors cursor-pointer",
                            sel.entityKind === kind
                              ? "bg-zinc-800 text-zinc-100"
                              : "text-zinc-500 hover:text-zinc-300"
                          )}
                        >
                          {kind === "TEAM" ? "Time" : "Jogador"}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    className={inputClass}
                    placeholder={sel.entityKind === "TEAM" ? "Ex.: Flamengo" : "Ex.: Pedro"}
                    value={sel.entityName}
                    onChange={(e) => updateSelection(sel.key, { entityName: e.target.value })}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className={labelClass}>Categoria</label>
                  <select
                    className={inputClass}
                    value={sel.marketCategory}
                    onChange={(e) => {
                      const marketCategory = e.target.value as MarketCategory;
                      updateSelection(sel.key, {
                        marketCategory,
                        ...(marketCategory === "JOGADORES" ? { entityKind: "PLAYER" as const } : {}),
                      });
                    }}
                  >
                    {FORM_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className={isBuilder ? "sm:col-span-6" : "sm:col-span-4"}>
                  <label className={labelClass}>Mercado (opcional)</label>
                  <input
                    className={inputClass}
                    placeholder={`Ex.: Mais de 8.5 escanteios — vazio usa "${autoMarket(sel)}"`}
                    value={sel.market}
                    onChange={(e) => updateSelection(sel.key, { market: e.target.value })}
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className={labelClass}>Linha</label>
                  <input
                    className={cn(inputClass, "tabular-nums")}
                    inputMode="decimal"
                    placeholder="Ex.: 8.5"
                    value={sel.line}
                    onChange={(e) => updateSelection(sel.key, { line: e.target.value })}
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className={labelClass}>Odd{isBuilder ? " (opcional)" : ""}</label>
                  <input
                    className={cn(inputClass, "font-mono tabular-nums")}
                    inputMode="decimal"
                    placeholder="Ex.: 1.85"
                    value={sel.odd}
                    onChange={(e) => updateSelection(sel.key, { odd: e.target.value })}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Bilhete */}
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-zinc-800 bg-zinc-950/40 p-3 sm:grid-cols-3">
          <div>
            <label className={labelClass} htmlFor="stake">
              Valor apostado (R$)
            </label>
            <input
              id="stake"
              className={cn(inputClass, "tabular-nums")}
              inputMode="decimal"
              placeholder="Ex.: 50,00"
              value={stake}
              onChange={(e) => setStake(e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="total-odd">
              Odd total{isBuilder ? "" : " (opcional)"}
            </label>
            <input
              id="total-odd"
              className={cn(inputClass, "font-mono tabular-nums")}
              inputMode="decimal"
              placeholder={
                !isBuilder && summary.productOdd !== null
                  ? `Calculada: ${summary.productOdd.toFixed(2)}`
                  : "Ex.: 3.40"
              }
              value={totalOddInput}
              onChange={(e) => setTotalOddInput(e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="bookmaker">
              Casa (opcional)
            </label>
            <input
              id="bookmaker"
              className={inputClass}
              placeholder="Ex.: Bet365"
              value={bookmaker}
              onChange={(e) => setBookmaker(e.target.value)}
            />
          </div>
          {!isBuilder && (
            <p className="text-[11px] text-zinc-500 sm:col-span-3">
              Sem odd total, o bilhete usa o produto das odds das seleções. Preencha só se a casa deu odd turbinada.
            </p>
          )}
        </div>

        {error && (
          <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
