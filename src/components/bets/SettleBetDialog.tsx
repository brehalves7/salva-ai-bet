"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { BetStatus } from "@prisma/client";
import { AlertTriangle, CheckCircle2, Loader2, Trash2 } from "lucide-react";
import { formatWeight } from "@/lib/avulso";
import { Modal, inputClass, labelClass } from "@/components/bets/Modal";
import {
  BET_TYPE_LABELS,
  CATEGORY_LABELS,
  STATUS_LABELS,
  parseDecimal,
  readApiError,
} from "@/lib/bet-ui";
import { BetValidationError, deriveSettlement } from "@/lib/settlement";
import type { BankrollView, BetView, SelectionView } from "@/lib/view-types";
import {
  calculateSettlementAmounts,
  cn,
  formatBRL,
  formatOdd,
  formatUnits,
} from "@/lib/utils";

/** Status por seleção oferecidos no painel. */
const LEG_OPTIONS: { value: BetStatus; label: string; className: string }[] = [
  { value: "GREEN", label: "Green", className: "border-emerald-500/50 bg-emerald-500/15 text-emerald-400" },
  { value: "RED", label: "Red", className: "border-red-500/50 bg-red-500/15 text-red-400" },
  { value: "VOID", label: "Void", className: "border-zinc-600 bg-zinc-800 text-zinc-200" },
  { value: "HALF_GREEN", label: "½ Green", className: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" },
  { value: "HALF_RED", label: "½ Red", className: "border-red-500/40 bg-red-500/10 text-red-300" },
  { value: "PENDING", label: "Pendente", className: "border-amber-500/50 bg-amber-500/15 text-amber-400" },
];

type Mode = "AUTO" | "CASHOUT" | "HALF_GREEN" | "HALF_RED";

const MODE_OPTIONS: { value: Mode; label: string; hint: string }[] = [
  { value: "AUTO", label: "Pelas seleções", hint: "Resultado calculado a partir de cada perna." },
  { value: "CASHOUT", label: "Cashout", hint: "Encerrado antes do fim; informe o valor recebido." },
  { value: "HALF_GREEN", label: "Meio Green", hint: "Metade do lucro pela odd total (linhas asiáticas)." },
  { value: "HALF_RED", label: "Meio Red", hint: "Metade da stake devolvida." },
];

type Preview =
  | { kind: "ok"; status: BetStatus; returnAmount: number; profit: number }
  | { kind: "manual"; message: string };

/** Payload completo da seleção para o PATCH /api/bets/[id] (que substitui as pernas). */
function selectionPayload(sel: SelectionView, status: BetStatus, odd: number | null) {
  return {
    sport: sel.sport,
    league: sel.league,
    matchName: sel.matchName,
    homeTeam: sel.homeTeam,
    awayTeam: sel.awayTeam,
    teamName: sel.teamName,
    playerName: sel.playerName,
    marketCategory: sel.marketCategory,
    market: sel.market,
    lineValue: sel.lineValue,
    odd,
    status,
  };
}

function initialMode(bet: BetView): Mode {
  if (bet.status === "CASHOUT") return "CASHOUT";
  // Meio Green/Red sem perna "meio" só pode ter vindo de liquidação manual.
  const hasHalfLeg = bet.selections.some((s) => s.status === "HALF_GREEN" || s.status === "HALF_RED");
  if ((bet.status === "HALF_GREEN" || bet.status === "HALF_RED") && !hasHalfLeg) return bet.status;
  return "AUTO";
}

export function SettleBetDialog({
  bet,
  bankroll,
  onClose,
}: {
  bet: BetView;
  bankroll: BankrollView;
  onClose: () => void;
}) {
  const router = useRouter();
  const [statuses, setStatuses] = useState<Record<string, BetStatus>>(() =>
    Object.fromEntries(bet.selections.map((s) => [s.id, s.status]))
  );
  const [oddInputs, setOddInputs] = useState<Record<string, string>>({});
  const [mode, setMode] = useState<Mode>(() => initialMode(bet));
  const [cashout, setCashout] = useState(() =>
    bet.status === "CASHOUT" ? String(bet.returnAmount).replace(".", ",") : ""
  );
  const [busy, setBusy] = useState<"save" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const typedOdds = useMemo(() => {
    const result: Record<string, number> = {};
    for (const sel of bet.selections) {
      const value = parseDecimal(oddInputs[sel.id] ?? "");
      if (sel.odd === null && value !== null && value >= 1) result[sel.id] = value;
    }
    return result;
  }, [oddInputs, bet.selections]);

  // Pernas sem odd que precisam dela para o cálculo automático (VOID / meio em múltipla).
  const missingOddIds = useMemo(() => {
    try {
      deriveSettlement({
        stake: bet.stake,
        totalOdd: bet.totalOdd,
        selections: bet.selections.map((s) => ({ status: statuses[s.id], odd: s.odd })),
      });
      return new Set<string>();
    } catch {
      return new Set(
        bet.selections
          .filter((s) => s.odd === null && statuses[s.id] !== "VOID")
          .map((s) => s.id)
      );
    }
  }, [bet, statuses]);

  const preview: Preview = useMemo(() => {
    if (mode !== "AUTO") {
      const cashoutReturn = mode === "CASHOUT" ? parseDecimal(cashout) ?? undefined : undefined;
      const amounts = calculateSettlementAmounts({
        status: mode,
        stake: bet.stake,
        totalOdd: bet.totalOdd,
        cashoutReturn,
      });
      return { kind: "ok", status: mode, ...amounts };
    }
    try {
      const result = deriveSettlement({
        stake: bet.stake,
        totalOdd: bet.totalOdd,
        selections: bet.selections.map((s) => ({
          status: statuses[s.id],
          odd: s.odd ?? typedOdds[s.id] ?? null,
        })),
      });
      return { kind: "ok", status: result.status, returnAmount: result.returnAmount, profit: result.profit };
    } catch (err) {
      return {
        kind: "manual",
        message: err instanceof BetValidationError ? err.message : "Defina o resultado manualmente.",
      };
    }
  }, [mode, cashout, bet, statuses, typedOdds]);

  const pendingLegs = bet.selections.filter((s) => statuses[s.id] === "PENDING").length;

  function setAll(status: BetStatus) {
    setStatuses(Object.fromEntries(bet.selections.map((s) => [s.id, status])));
  }

  async function request(url: string, method: string, body?: unknown) {
    const res = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new Error(await readApiError(res, "Não foi possível salvar a liquidação."));
    return res;
  }

  async function save() {
    setError(null);
    if (mode === "CASHOUT") {
      const value = parseDecimal(cashout);
      if (value === null || value < 0) {
        setError("Informe o valor retornado no cashout (R$).");
        return;
      }
    }
    if (mode === "AUTO" && preview.kind === "manual") {
      setError("Informe a odd das seleções destacadas ou escolha Cashout / Meio Green / Meio Red.");
      return;
    }

    setBusy("save");
    try {
      const legs = bet.selections.map((s) => ({ id: s.id, status: statuses[s.id] }));
      const hasTypedOdds = Object.keys(typedOdds).length > 0;

      if (mode === "AUTO" && hasTypedOdds) {
        // Grava as odds que faltavam junto com os status (substitui as pernas) e
        // depois volta o bilhete para o cálculo automático se estava em cashout.
        await request(`/api/bets/${bet.id}`, "PATCH", {
          selections: bet.selections.map((s) =>
            selectionPayload(s, statuses[s.id], s.odd ?? typedOdds[s.id] ?? null)
          ),
        });
        if (bet.status === "CASHOUT") {
          await request(`/api/bets/${bet.id}/settle`, "PATCH", { status: "AUTO" });
        }
      } else {
        await request(`/api/bets/${bet.id}/settle`, "PATCH", {
          selections: legs,
          status: mode,
          ...(mode === "CASHOUT" ? { cashoutReturn: parseDecimal(cashout) } : {}),
        });
      }

      toast.success(
        preview.kind === "ok" && preview.status !== "PENDING"
          ? `Bilhete liquidado: ${STATUS_LABELS[preview.status]}.`
          : "Seleções salvas. O bilhete segue pendente."
      );
      onClose();
      router.refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Falha ao salvar.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    setBusy("delete");
    try {
      await request(`/api/bets/${bet.id}`, "DELETE");
      toast.success("Bilhete excluído. Banca e Raio-X atualizados.");
      onClose();
      router.refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Falha ao excluir.";
      setError(message);
      toast.error(message);
      setConfirmDelete(false);
    } finally {
      setBusy(null);
    }
  }

  const isSettled = bet.status !== "PENDING";

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy !== null}
      title={isSettled ? "Corrigir liquidação" : "Liquidar bilhete"}
      description={`${BET_TYPE_LABELS[bet.type]} • ${formatOdd(bet.totalOdd)} • Stake ${formatBRL(bet.stake)} (${bankroll.avulso ? formatWeight(bet.avulso ?? null) : formatUnits(bet.units)})`}
      footer={
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-xs">
            {preview.kind === "ok" ? (
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 tabular-nums">
                <span className="text-zinc-500">
                  Resultado:{" "}
                  <strong
                    className={cn(
                      preview.status === "PENDING"
                        ? "text-amber-400"
                        : preview.profit > 0
                          ? "text-emerald-400"
                          : preview.profit < 0
                            ? "text-red-400"
                            : "text-zinc-200"
                    )}
                  >
                    {STATUS_LABELS[preview.status]}
                  </strong>
                </span>
                {preview.status !== "PENDING" && (
                  <>
                    <span className="text-zinc-500">
                      Retorno <strong className="text-zinc-100">{formatBRL(preview.returnAmount)}</strong>
                    </span>
                    <span className="text-zinc-500">
                      Lucro{" "}
                      <strong className={preview.profit >= 0 ? "text-emerald-400" : "text-red-400"}>
                        {formatBRL(preview.profit, { showSign: true })}
                        {!bankroll.avulso &&
                          ` (${formatUnits(bankroll.unitValue > 0 ? preview.profit / bankroll.unitValue : 0, { showSign: true })})`}
                      </strong>
                    </span>
                  </>
                )}
              </div>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-amber-400">
                <AlertTriangle className="h-3.5 w-3.5" />
                Resultado manual necessário
              </span>
            )}
          </div>
          {confirmDelete ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <span className="text-xs text-red-300">Excluir o bilhete e todas as seleções? Não dá para desfazer.</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  disabled={busy !== null}
                  className="rounded-xl border border-zinc-800 px-4 py-2.5 text-sm font-medium text-zinc-300 transition-colors hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
                >
                  Manter
                </button>
                <button
                  type="button"
                  onClick={remove}
                  disabled={busy !== null}
                  className="inline-flex items-center gap-2 rounded-xl bg-red-500 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-400 disabled:opacity-60 cursor-pointer"
                >
                  {busy === "delete" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                  Excluir
                </button>
              </div>
            </div>
          ) : (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              disabled={busy !== null}
              title="Excluir bilhete"
              aria-label="Excluir bilhete"
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 px-3 py-2.5 text-sm text-zinc-400 transition-colors hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-400 disabled:opacity-50 cursor-pointer"
            >
              {busy === "delete" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={busy !== null}
              className="rounded-xl border border-zinc-800 px-4 py-2.5 text-sm font-medium text-zinc-300 transition-colors hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={save}
              disabled={busy !== null}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
            >
              {busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Salvar
            </button>
          </div>
          )}
        </div>
      }
    >
      <div className="space-y-5">
        {/* Pernas */}
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-zinc-200">Resultado de cada seleção</h3>
            <div className="flex gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => setAll("GREEN")}
                className="rounded-md border border-zinc-800 px-2 py-1 text-zinc-400 transition-colors hover:text-emerald-400 cursor-pointer"
              >
                Todas Green
              </button>
              <button
                type="button"
                onClick={() => setAll("RED")}
                className="rounded-md border border-zinc-800 px-2 py-1 text-zinc-400 transition-colors hover:text-red-400 cursor-pointer"
              >
                Todas Red
              </button>
            </div>
          </div>
          <p className="text-[11px] text-zinc-500">
            Marque cada perna mesmo se o bilhete caiu: as que bateram ficam como Green no Raio-X.
          </p>

          <ul className="space-y-2">
            {bet.selections.map((sel, i) => {
              const needsOdd = mode === "AUTO" && missingOddIds.has(sel.id);
              return (
                <li
                  key={sel.id}
                  className={cn(
                    "rounded-xl border bg-zinc-950/40 p-3",
                    needsOdd && !typedOdds[sel.id] ? "border-amber-500/40" : "border-zinc-800"
                  )}
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-zinc-100">
                        <span className="mr-1.5 text-zinc-500 tabular-nums">{i + 1}.</span>
                        {sel.matchName}
                      </p>
                      <p className="mt-0.5 text-xs text-zinc-400">
                        {sel.market}
                        {sel.lineValue !== null && (
                          <span className="ml-1 text-zinc-500 tabular-nums">• linha {sel.lineValue}</span>
                        )}
                      </p>
                      <p className="mt-0.5 text-[11px] text-zinc-500">
                        {CATEGORY_LABELS[sel.marketCategory]}
                        {(sel.teamName || sel.playerName) && ` • ${sel.playerName ?? sel.teamName}`}
                        {sel.odd !== null && (
                          <span className="ml-1 font-mono text-zinc-300 tabular-nums">{formatOdd(sel.odd)}</span>
                        )}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1 sm:justify-end">
                      {LEG_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setStatuses((prev) => ({ ...prev, [sel.id]: opt.value }))}
                          className={cn(
                            "rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer",
                            statuses[sel.id] === opt.value
                              ? opt.className
                              : "border-zinc-800 text-zinc-500 hover:text-zinc-200"
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {needsOdd && (
                    <div className="mt-2 flex items-center gap-2">
                      <label className="text-[11px] text-amber-400" htmlFor={`odd-${sel.id}`}>
                        Odd desta seleção
                      </label>
                      <input
                        id={`odd-${sel.id}`}
                        className={cn(inputClass, "w-28 py-1 font-mono tabular-nums")}
                        inputMode="decimal"
                        placeholder="Ex.: 1.80"
                        value={oddInputs[sel.id] ?? ""}
                        onChange={(e) => setOddInputs((prev) => ({ ...prev, [sel.id]: e.target.value }))}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        {/* Resultado do bilhete */}
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-zinc-200">Resultado do bilhete</h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {MODE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setMode(opt.value)}
                title={opt.hint}
                className={cn(
                  "rounded-xl border px-3 py-2 text-left text-xs transition-colors cursor-pointer",
                  mode === opt.value
                    ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-300"
                    : "border-zinc-800 text-zinc-400 hover:text-zinc-200"
                )}
              >
                <span className="block font-semibold">{opt.label}</span>
              </button>
            ))}
          </div>
          <p className="text-[11px] text-zinc-500">
            {MODE_OPTIONS.find((o) => o.value === mode)?.hint}
          </p>

          {mode === "CASHOUT" && (
            <div className="max-w-xs">
              <label className={labelClass} htmlFor="cashout">
                Valor retornado (R$)
              </label>
              <input
                id="cashout"
                className={cn(inputClass, "tabular-nums")}
                inputMode="decimal"
                placeholder="Ex.: 72,50"
                value={cashout}
                onChange={(e) => setCashout(e.target.value)}
              />
            </div>
          )}

          {mode === "AUTO" && preview.kind === "manual" && (
            <p className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Há perna anulada ou meio green/red numa múltipla sem odd por seleção. Informe a odd das seleções
                destacadas ou escolha Cashout / Meio Green / Meio Red.
              </span>
            </p>
          )}

          {mode === "AUTO" && preview.kind === "ok" && pendingLegs > 0 && preview.status === "PENDING" && (
            <p className="text-xs text-amber-400">
              {pendingLegs} {pendingLegs === 1 ? "seleção segue pendente" : "seleções seguem pendentes"}: o
              bilhete continua em aberto.
            </p>
          )}
          {mode !== "AUTO" && pendingLegs > 0 && (
            <p className="text-xs text-zinc-500">
              Seleções marcadas como pendentes ficam fora do Raio-X até serem liquidadas.
            </p>
          )}
        </section>

        {error && (
          <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
