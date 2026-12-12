"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { BetStatus, MarketCategory } from "@prisma/client";
import { AlertTriangle, CalendarSearch, Layers, Loader2, Plus, ScanText, Trash2, Wand2 } from "lucide-react";
import { Modal, inputClass, labelClass } from "@/components/bets/Modal";
import { ImageBetImport } from "@/components/bets/ImageBetImport";
import type { ExtractedBetDraft, ExtractedLeg } from "@/lib/bet-image-types";
import {
  BET_TYPE_LABELS,
  CATEGORY_LABELS,
  FORM_CATEGORIES,
  STATUS_LABELS,
  parseDecimal,
  readApiError,
} from "@/lib/bet-ui";
import type { BankrollView, BetView, SelectionView } from "@/lib/view-types";
import { DepositForm } from "@/components/dashboard/AvulsoPanel";
import { formatPct, percentOf, type AvulsoSummary } from "@/lib/avulso";
import { MatchPicker } from "@/components/sports/MatchPicker";
import { SELECTION_SPORT, fetchMatchDetail, type MatchSummary } from "@/lib/sports-ui";
import { bankrollLabel } from "@/lib/bankroll-ui";
import {
  calculateUnits,
  classifyBetType,
  cn,
  formatBRL,
  formatOdd,
  formatUnits,
} from "@/lib/utils";

type EntityKind = "TEAM" | "PLAYER";

/** Jogo puxado da agenda (Etapa 2): preenche esporte, liga e times da seleção. */
interface PickedMatch {
  eventId: string;
  sport: string;
  league: string;
  homeTeam: string;
  awayTeam: string;
}

function pickedFromMatch(m: MatchSummary): PickedMatch {
  return {
    eventId: m.id,
    sport: SELECTION_SPORT[m.sport],
    league: m.leagueName,
    homeTeam: m.homeTeam,
    awayTeam: m.awayTeam,
  };
}

const pickedPayload = (p: PickedMatch | null) =>
  p ? { sport: p.sport, league: p.league, homeTeam: p.homeTeam, awayTeam: p.awayTeam } : {};

type PlayerOption = { name: string; team: string };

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
  /** Jogo escolhido na agenda; some se o usuário editar o nome do jogo à mão. */
  picked: PickedMatch | null;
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
    picked: null,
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
    picked: null,
  };
}

/** Pré-preenchimento vindo do Radar ("Apostar neste jogo"). */
export interface BetPrefill {
  match: MatchSummary;
  suggestion: {
    marketCategory: MarketCategory;
    market: string;
    line: number | null;
    teamName: string | null;
  } | null;
}

function selectionFromPrefill({ match, suggestion }: BetPrefill): SelectionDraft {
  const sel = emptySelection(match.matchName);
  sel.picked = pickedFromMatch(match);
  if (suggestion) {
    sel.marketCategory = suggestion.marketCategory;
    sel.market = suggestion.market;
    sel.line = numberToInput(suggestion.line);
    sel.entityKind = suggestion.marketCategory === "JOGADORES" ? "PLAYER" : "TEAM";
    sel.entityName = sel.entityKind === "TEAM" ? suggestion.teamName ?? "" : "";
  }
  return sel;
}

/** Perna lida do print vira seleção editável (NBA: jogador + estatística + linha). */
function selectionFromLeg(leg: ExtractedLeg): SelectionDraft {
  const sel = emptySelection(leg.matchName);
  sel.entityKind = leg.playerName ? "PLAYER" : "TEAM";
  sel.entityName = leg.playerName ?? leg.teamName ?? "";
  sel.marketCategory = leg.marketCategory;
  sel.market = leg.market;
  sel.line = numberToInput(leg.line);
  sel.odd = numberToInput(leg.odd);
  sel.status = leg.status;
  sel.extra = { sport: leg.sportLabel, league: leg.league, homeTeam: leg.homeTeam, awayTeam: leg.awayTeam };
  return sel;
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
  bankrolls,
  defaultBankrollId,
  bet,
  prefill,
  startWithImage = false,
}: {
  open: boolean;
  onClose: () => void;
  /** Bancas do usuário; o bilhete é salvo na escolhida no topo do formulário. */
  bankrolls: BankrollView[];
  /** Banca pré-selecionada (a ativa no painel, ou a do bilhete na edição). */
  defaultBankrollId?: string;
  bet?: BetView;
  /** Só na criação: jogo e mercado sugeridos pelo Radar. */
  prefill?: BetPrefill;
  /** Abre direto no "Salvar por Imagem / Print" (só na criação). */
  startWithImage?: boolean;
}) {
  const router = useRouter();
  const isEdit = Boolean(bet);
  const [bankrollId, setBankrollId] = useState(
    () =>
      (bankrolls.some((b) => b.id === (bet?.bankrollId ?? defaultBankrollId))
        ? bet?.bankrollId ?? defaultBankrollId
        : bankrolls[0]?.id) ?? ""
  );
  const bankroll: BankrollView | undefined = bankrolls.find((b) => b.id === bankrollId);
  const unitValue = bankroll?.unitValue ?? 0;
  /** Resumo devolvido por um aporte feito aqui dentro (antes de a tela recarregar). */
  const [avulsoAfterDeposit, setAvulsoAfterDeposit] = useState<AvulsoSummary | null>(null);
  const avulso = bankroll?.avulso ? avulsoAfterDeposit ?? bankroll.avulso : null;
  const keptWeight = bet && bet.bankrollId === bankrollId ? bet.avulso ?? null : null;
  /** Bilhete anterior ao Avulso: editar não o vincula aos aportes, então não há % para mostrar. */
  const outsideDeposits = Boolean(avulso && bet && bet.bankrollId === bankrollId && !bet.avulso);
  const [selections, setSelections] = useState<SelectionDraft[]>(() =>
    bet && bet.selections.length > 0
      ? bet.selections.map(selectionFromView)
      : prefill
        ? [selectionFromPrefill(prefill)]
        : [emptySelection()]
  );
  const [betBuilder, setBetBuilder] = useState(bet?.type === "CRIAR_APOSTA");
  const [builderMatch, setBuilderMatch] = useState(
    bet?.type === "CRIAR_APOSTA" ? bet.selections[0]?.matchName ?? "" : ""
  );
  const [stake, setStake] = useState(bet ? bet.stake.toFixed(2).replace(".", ",") : "");
  const [totalOddInput, setTotalOddInput] = useState(bet ? initialTotalOdd(bet) : "");
  const [bookmaker, setBookmaker] = useState(bet?.bookmaker ?? "");
  const [builderPicked, setBuilderPicked] = useState<PickedMatch | null>(null);
  /** Chave da seleção com a agenda aberta ("builder" = jogo do Criar Aposta). */
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const [playersByEvent, setPlayersByEvent] = useState<Record<string, PlayerOption[]>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** "image": só o cartão de leitura do print; "form": formulário de revisão/manual. */
  const [mode, setMode] = useState<"image" | "form">(startWithImage && !bet ? "image" : "form");
  const [showImport, setShowImport] = useState(false);
  const [imageDraft, setImageDraft] = useState<ExtractedBetDraft | null>(null);
  /** Motivo de a leitura do print não ter dado certo (o formulário manual fica aberto). */
  const [importNotice, setImportNotice] = useState<string | null>(null);

  function importFailed(message: string) {
    setImportNotice(message);
    setShowImport(false);
    setMode("form");
  }

  const isBuilder = betBuilder && selections.length >= 2;

  const pickedFor = (sel: SelectionDraft) => (isBuilder ? builderPicked : sel.picked);

  // Sugestões de jogadores: busca o elenco (cache do banco) dos jogos puxados da agenda
  // quando alguma seleção desse jogo está em modo Jogador.
  const neededEvents = useMemo(() => {
    const ids = new Set<string>();
    for (const sel of selections) {
      const picked = isBuilder ? builderPicked : sel.picked;
      if (picked && sel.entityKind === "PLAYER") ids.add(picked.eventId);
    }
    return [...ids].sort().join(",");
  }, [selections, isBuilder, builderPicked]);

  useEffect(() => {
    if (!neededEvents) return;
    let cancelled = false;
    for (const id of neededEvents.split(",")) {
      fetchMatchDetail(id)
        .then((detail) => {
          if (cancelled) return;
          setPlayersByEvent((prev) =>
            prev[id]
              ? prev
              : {
                  ...prev,
                  [id]: detail.players
                    .filter((p) => p.status !== "INJURED")
                    .map((p) => ({ name: p.name, team: p.team })),
                }
          );
        })
        .catch(() => {
          // Sem sugestões: a digitação manual continua funcionando.
        });
    }
    return () => {
      cancelled = true;
    };
  }, [neededEvents]);

  function suggestionsFor(sel: SelectionDraft): { value: string; label: string }[] {
    const picked = pickedFor(sel);
    if (!picked) return [];
    if (sel.entityKind === "TEAM") {
      return [picked.homeTeam, picked.awayTeam].map((t) => ({ value: t, label: t }));
    }
    return (playersByEvent[picked.eventId] ?? []).map((p) => ({ value: p.name, label: p.team }));
  }

  function applyMatch(key: string, match: MatchSummary) {
    const picked = pickedFromMatch(match);
    if (key === "builder") {
      setBuilderMatch(match.matchName);
      setBuilderPicked(picked);
    } else {
      setSelections((prev) =>
        prev.map((s) => (s.key === key ? { ...s, matchName: match.matchName, picked } : s))
      );
    }
    setPickerFor(null);
  }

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
      units: stakeValue !== null && unitValue > 0 ? calculateUnits(stakeValue, unitValue) : null,
    };
  }, [selections, stake, totalOddInput, isBuilder, unitValue]);

  function applyDraft(draft: ExtractedBetDraft) {
    const legs = draft.legs.map(selectionFromLeg);
    const builder = draft.isBetBuilder && legs.length >= 2;
    const odds = draft.legs.map((l) => l.odd);
    const product = odds.every((o) => o !== null)
      ? Math.round(odds.reduce<number>((acc, o) => acc * (o as number), 1) * 100) / 100
      : null;
    // Odd total só fica preenchida quando a casa mostra uma diferente do produto (turbinada / Criar Aposta).
    const keepTotal =
      draft.totalOdd !== null && (builder || product === null || Math.abs(product - draft.totalOdd) >= 0.01);

    setSelections(legs.length > 0 ? legs : [emptySelection()]);
    setBetBuilder(builder);
    setBuilderMatch(builder ? draft.legs[0]?.matchName ?? "" : "");
    setBuilderPicked(null);
    setStake(draft.stake !== null ? draft.stake.toFixed(2).replace(".", ",") : "");
    setTotalOddInput(keepTotal ? numberToInput(draft.totalOdd) : "");
    setBookmaker(draft.bookmaker ?? "");
    setImageDraft(draft);
    setImportNotice(null);
    setShowImport(false);
    setMode("form");
    setError(null);
    toast.success(
      draft.partial
        ? "Print lido em parte. Complete os campos destacados antes de salvar."
        : `Print lido: ${legs.length} seleç${legs.length === 1 ? "ão" : "ões"}. Revise e salve.`
    );
  }

  // Avulso: peso em % sobre o saldo do momento (na edição, o saldo que a aposta encontrou).
  const availableBase = keptWeight ? keptWeight.availableBefore : avulso?.available ?? 0;
  const dayBase = keptWeight ? keptWeight.dayBase : avulso?.dayBase ?? 0;
  const pctAvailable = summary.stake !== null ? percentOf(summary.stake, availableBase) : null;
  const pctDay = summary.stake !== null ? percentOf(summary.stake, dayBase) : null;
  const missingDeposit =
    avulso && !isEdit && (avulso.available <= 0 || (summary.stake ?? 0) > avulso.available)
      ? Math.max(0, Math.round(((summary.stake ?? 0) - avulso.available) * 100) / 100)
      : null;

  function reset() {
    setAvulsoAfterDeposit(null);
    setImageDraft(null);
    setImportNotice(null);
    setShowImport(false);
    setMode(startWithImage ? "image" : "form");
    setSelections([emptySelection()]);
    setBetBuilder(false);
    setBuilderMatch("");
    setBuilderPicked(null);
    setPickerFor(null);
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
    if (!bankroll) return "Escolha em qual banca salvar o bilhete.";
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
      ...pickedPayload(isBuilder ? builderPicked : sel.picked),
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
          bankrollId,
          stake: summary.stake,
          // Na edição a odd total é sempre enviada (a API manteria a antiga se omitida).
          totalOdd: summary.totalOdd,
          bookmaker: bookmaker.trim(),
          isBetBuilder: isBuilder,
          selections: selectionsPayload,
        }
      : {
          bankrollId,
          stake: summary.stake,
          totalOdd: parseDecimal(totalOddInput) ?? undefined,
          bookmaker: bookmaker.trim() || undefined,
          isBetBuilder: isBuilder,
          fromImage: Boolean(imageDraft),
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
          ? "Aposta atualizada. Banca e Raio-X recalculados."
          : `${BET_TYPE_LABELS[summary.type]} registrada em ${bankroll?.name ?? "sua banca"}.`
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
      title={isEdit ? "Editar aposta" : mode === "image" ? "Salvar por Imagem / Print" : "Nova Aposta"}
      description={
        isEdit
          ? "Corrija stake, odds, casa ou seleções. O resultado de cada perna é mantido; para mudá-lo use Liquidar/Corrigir."
          : mode === "image"
            ? "Envie o print do bilhete: a leitura preenche jogos, mercados, linhas, odds e valor para você revisar."
            : "Registre o bilhete com todas as seleções para alimentar o Raio-X."
      }
      className="sm:max-w-3xl"
      footer={
        mode === "image" ? undefined : (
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
              <dt className="text-zinc-500">{avulso ? "Peso da aposta" : "Unidades"}</dt>
              {outsideDeposits ? (
                <dd className="font-semibold text-zinc-400">Fora dos aportes</dd>
              ) : avulso ? (
                <dd className="font-semibold text-amber-400 tabular-nums">
                  <span className="mr-1 inline-block whitespace-nowrap">{formatPct(pctAvailable)} do saldo</span>
                  <span className="inline-block whitespace-nowrap text-[11px] font-normal text-zinc-500">({formatPct(pctDay)} do dia)</span>
                </dd>
              ) : (
                <dd className="font-semibold text-amber-400 tabular-nums">
                  {summary.units !== null ? formatUnits(summary.units) : "—"}
                  <span className="ml-1 text-[11px] font-normal text-zinc-500">
                    (1u = {formatBRL(unitValue)})
                  </span>
                </dd>
              )}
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
        )
      }
    >
      {!isEdit && mode === "image" && (
        <ImageBetImport large onDraft={applyDraft} onFailed={importFailed} onManual={() => setMode("form")} />
      )}
      {!isEdit && mode === "form" && (
        <div className="mb-5">
          {importNotice && !imageDraft && (
            <p className="mb-3 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{importNotice} O formulário manual está aberto abaixo.</span>
            </p>
          )}
          {imageDraft ? (
            <ImageDraftBanner draft={imageDraft} onReread={() => setShowImport(true)} />
          ) : !showImport ? (
            <button
              type="button"
              onClick={() => setShowImport(true)}
              className="flex w-full items-center gap-2 rounded-xl border border-dashed border-emerald-500/30 bg-emerald-500/5 px-3 py-2.5 text-left text-xs text-zinc-300 transition-colors hover:bg-emerald-500/10 cursor-pointer"
            >
              <ScanText className="h-4 w-4 text-emerald-400" />
              <span>
                <span className="font-semibold text-emerald-400">Tem o print?</span> Salve por imagem e só revise os campos.
              </span>
            </button>
          ) : null}
          {showImport && (
            <div className="mt-3">
              <ImageBetImport onDraft={applyDraft} onFailed={importFailed} />
            </div>
          )}
        </div>
      )}
      <form id="new-bet-form" onSubmit={submit} className={cn("space-y-5", mode === "image" && "hidden")} noValidate>
        {/* Banca do bilhete */}
        <div>
          <label className={labelClass} htmlFor="bet-bankroll">
            Salvar na banca
          </label>
          <select
            id="bet-bankroll"
            className={cn(inputClass, "cursor-pointer")}
            value={bankrollId}
            onChange={(e) => setBankrollId(e.target.value)}
            disabled={bankrolls.length === 0}
          >
            {bankrolls.length === 0 && <option value="">Nenhuma banca encontrada</option>}
            {bankrolls.map((b) => (
              <option key={b.id} value={b.id}>
                {bankrollLabel(b)} · {b.avulso ? "Avulso, em %" : `1u = ${formatBRL(b.unitValue)}`}
              </option>
            ))}
          </select>
          {isEdit && bet && bankrollId !== bet.bankrollId && (
            <p className="mt-1 text-[11px] text-amber-400">
              {avulso
                ? "O bilhete sai da banca atual e passa a contar em % dos seus aportes."
                : "O bilhete sai da banca atual e as unidades são recalculadas pela unidade da nova banca."}
            </p>
          )}
        </div>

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
            <div className="mb-1 flex items-center justify-between">
              <label className={cn(labelClass, "mb-0")} htmlFor="builder-match">
                Jogo
              </label>
              <AgendaButton
                active={pickerFor === "builder"}
                picked={Boolean(builderPicked)}
                onClick={() => setPickerFor(pickerFor === "builder" ? null : "builder")}
              />
            </div>
            <input
              id="builder-match"
              className={inputClass}
              placeholder="Ex.: Flamengo x Palmeiras"
              value={builderMatch}
              onChange={(e) => {
                setBuilderMatch(e.target.value);
                setBuilderPicked(null);
              }}
            />
            {pickerFor === "builder" && (
              <MatchPicker onPick={(m) => applyMatch("builder", m)} onClose={() => setPickerFor(null)} />
            )}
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
                  {sel.extra?.sport && sel.extra.sport !== "Futebol" && (
                    <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-400">
                      {sel.extra.sport === "Basquete" ? "NBA" : sel.extra.sport}
                    </span>
                  )}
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
                    <div className="mb-1 flex items-center justify-between">
                      <span className={cn(labelClass, "mb-0")}>Jogo</span>
                      <AgendaButton
                        active={pickerFor === sel.key}
                        picked={Boolean(sel.picked)}
                        onClick={() => setPickerFor(pickerFor === sel.key ? null : sel.key)}
                      />
                    </div>
                    <input
                      className={inputClass}
                      placeholder="Ex.: Flamengo x Palmeiras"
                      value={sel.matchName}
                      onChange={(e) =>
                        updateSelection(sel.key, { matchName: e.target.value, picked: null })
                      }
                    />
                  </div>
                )}

                {!isBuilder && pickerFor === sel.key && (
                  <div className="sm:col-span-6 -mt-2">
                    <MatchPicker
                      onPick={(m) => applyMatch(sel.key, m)}
                      onClose={() => setPickerFor(null)}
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
                    placeholder={
                      pickedFor(sel)
                        ? sel.entityKind === "TEAM"
                          ? "Escolha um dos times do jogo"
                          : "Comece a digitar o jogador"
                        : sel.entityKind === "TEAM"
                          ? "Ex.: Flamengo"
                          : "Ex.: Pedro"
                    }
                    list={pickedFor(sel) ? `sugg-${sel.key}` : undefined}
                    value={sel.entityName}
                    onChange={(e) => updateSelection(sel.key, { entityName: e.target.value })}
                  />
                  {pickedFor(sel) && (
                    <datalist id={`sugg-${sel.key}`}>
                      {suggestionsFor(sel).map((o) => (
                        <option key={`${o.value}-${o.label}`} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </datalist>
                  )}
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
          {avulso && !isEdit && (
            <div className="space-y-2 text-xs sm:col-span-3">
              <p className="text-zinc-400 tabular-nums">
                Disponível agora: <strong className="text-zinc-100">{formatBRL(avulso.available)}</strong> · Aportado hoje:{" "}
                <strong className="text-zinc-100">{formatBRL(avulso.depositedToday)}</strong>
              </p>
              {missingDeposit !== null && (
                <div className="space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-amber-300">
                  <p>
                    {avulso.available <= 0
                      ? "Você está sem saldo de aporte. Colocou mais dinheiro? Adicione aqui."
                      : "O valor passa do saldo disponível. Colocou mais dinheiro? Adicione aqui."}{" "}
                    Também dá para salvar a aposta assim mesmo.
                  </p>
                  <DepositForm
                    key={missingDeposit}
                    suggested={missingDeposit || undefined}
                    onAdded={setAvulsoAfterDeposit}
                  />
                </div>
              )}
            </div>
          )}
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

function AgendaButton({
  active,
  picked,
  onClick,
}: {
  active: boolean;
  picked: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="Puxar jogo da agenda (Futebol / NBA)"
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer",
        active || picked
          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
          : "border-zinc-800 text-zinc-400 hover:border-emerald-500/30 hover:text-emerald-400"
      )}
    >
      <CalendarSearch className="h-3 w-3" />
      {picked ? "Da agenda" : "Agenda"}
    </button>
  );
}

function ImageDraftBanner({ draft, onReread }: { draft: ExtractedBetDraft; onReread: () => void }) {
  const sports = [...new Set(draft.legs.map((l) => (l.sport === "NBA" ? "NBA" : l.sport === "FOOTBALL" ? "Futebol" : "Outro")))];
  const players = new Map<string, string[]>();
  for (const leg of draft.legs) {
    if (leg.sport === "NBA" && leg.playerName) {
      players.set(leg.playerName, [...(players.get(leg.playerName) ?? []), leg.market]);
    }
  }
  return (
    <div
      className={cn(
        "rounded-xl border p-3 text-xs",
        draft.partial ? "border-amber-500/30 bg-amber-500/5" : "border-emerald-500/30 bg-emerald-500/5"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="flex items-start gap-1.5 font-semibold text-zinc-100">
          <ScanText className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>
          Lido do print: <span className="tabular-nums">{draft.legs.length}</span> seleç{draft.legs.length === 1 ? "ão" : "ões"} · {sports.join(" + ")}
          {draft.bookmaker ? ` · ${draft.bookmaker}` : ""}
          </span>
        </p>
        <button
          type="button"
          onClick={onReread}
          className="shrink-0 font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer"
        >
          Ler outro print
        </button>
      </div>
      {players.size > 0 && (
        <ul className="mt-2 space-y-0.5 text-zinc-300">
          {[...players].map(([name, lines]) => (
            <li key={name}>
              <span className="font-semibold">{name}</span>: <span className="tabular-nums">{lines.join(" · ")}</span>
            </li>
          ))}
        </ul>
      )}
      {(draft.missing.length > 0 || draft.warnings.length > 0) && (
        <div className="mt-2 flex items-start gap-1.5 text-amber-300">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <div>
            {draft.missing.length > 0 && <p>Complete: {draft.missing.join(", ")}.</p>}
            {draft.warnings.map((w) => (
              <p key={w}>{w}</p>
            ))}
          </div>
        </div>
      )}
      <p className="mt-2 text-zinc-500">Confira cada campo abaixo antes de registrar. Nada é salvo sem a sua confirmação.</p>
    </div>
  );
}
