"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarDays, Loader2, PiggyBank } from "lucide-react";
import { Modal, inputClass, labelClass } from "@/components/bets/Modal";
import { parseDecimal, readApiError } from "@/lib/bet-ui";
import type { PlayStyle, PlayStyleView } from "@/lib/onboarding";
import { cn, formatBRL } from "@/lib/utils";

const DEPOSIT_CHIPS = [30, 50, 100];
const UNIT_CHIPS = [10, 20, 30];

const toInput = (n: number) => String(n).replace(".", ",");

/**
 * Funil inicial do Free: "Qual é o seu estilo de jogo?"
 * Avulso (entra com valores diferentes a cada dia) x Banca Definida (banca
 * fechada com stake/unidade). Pular não trava nada; dá para mudar depois.
 */
export function PlayStyleDialog({
  open,
  onClose,
  current,
  unitValue,
  initialBalance,
}: {
  open: boolean;
  onClose: () => void;
  current: PlayStyleView | null;
  /** Valores atuais da banca padrão, para pré-preencher. */
  unitValue: number;
  initialBalance: number;
}) {
  const router = useRouter();
  const [style, setStyle] = useState<PlayStyle | null>(current?.style ?? null);
  const [deposit, setDeposit] = useState("");
  // Voltando do Avulso, a configuração da Banca Definida continua guardada: já vem preenchida.
  const [bankrollAmount, setBankrollAmount] = useState(
    current?.style && initialBalance > 0 ? toInput(initialBalance) : "300"
  );
  const [unit, setUnit] = useState(current?.style && initialBalance > 0 ? toInput(unitValue) : "10");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const amount = parseDecimal(bankrollAmount);
  const unitNum = parseDecimal(unit);
  const unitsInBank = amount && unitNum ? Math.floor(amount / unitNum) : null;

  async function save(body: Record<string, unknown>, success: string) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/onboarding/style", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        setError(await readApiError(res, "Não foi possível salvar o estilo."));
        return;
      }
      toast.success(success);
      onClose();
      router.refresh();
    } catch {
      setError("Falha de conexão. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  function confirm() {
    if (style === "AVULSO") {
      const firstDeposit = parseDecimal(deposit);
      if (deposit.trim() && (firstDeposit === null || firstDeposit <= 0)) {
        return setError("Aporte inválido. Informe um valor ou deixe em branco.");
      }
      void save(
        { style, firstDeposit },
        firstDeposit
          ? `Avulso ativo com aporte de ${formatBRL(firstDeposit)}. As apostas contam em %.`
          : "Avulso ativo. Adicione um aporte no painel para as apostas contarem em %."
      );
    } else if (style === "BANCA") {
      if (!amount || amount <= 0) return setError("Informe o valor da sua banca.");
      if (!unitNum || unitNum <= 0) return setError("Informe o valor da stake (unidade).");
      if (unitNum > amount) return setError("A stake não pode ser maior que a banca.");
      void save(
        { style, bankrollAmount: amount, unitValue: unitNum },
        `Banca Definida salva: ${formatBRL(amount)} com 1u = ${formatBRL(unitNum)}.`
      );
    }
  }

  function skip() {
    if (current) return onClose();
    void save({ style: "SKIP" }, "Tudo certo. Você pode escolher o estilo depois no painel.");
  }

  return (
    <Modal
      open={open}
      onClose={skip}
      busy={saving}
      title="Qual é o seu estilo de jogo?"
      description="Ajustamos sua banca para você já sair salvando apostas. Dá para mudar quando quiser."
      className="sm:max-w-xl"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <button
            type="button"
            onClick={skip}
            disabled={saving}
            className="rounded-xl px-4 py-2.5 text-sm font-medium text-zinc-400 transition-colors hover:text-zinc-200 disabled:opacity-50 cursor-pointer"
          >
            {current ? "Cancelar" : "Pular por agora"}
          </button>
          <button
            type="button"
            onClick={confirm}
            disabled={saving || !style}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Salvar e começar
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <StyleCard
            active={style === "AVULSO"}
            onClick={() => setStyle("AVULSO")}
            icon={<CalendarDays className="h-5 w-5" />}
            title="Avulso"
            text="Coloco dinheiro por dia ou ocasião, às vezes mais de uma vez. Hoje R$ 30 e depois mais R$ 20."
          />
          <StyleCard
            active={style === "BANCA"}
            onClick={() => setStyle("BANCA")}
            icon={<PiggyBank className="h-5 w-5" />}
            title="Banca Definida"
            text="Tenho uma banca (ex.: R$ 300) e quero acompanhar stakes, unidades e evolução."
          />
        </div>

        {style === "AVULSO" && (
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/40 p-3">
            <label className={labelClass} htmlFor="ps-deposit">
              Quanto você está colocando agora? (opcional)
            </label>
            <Chips values={DEPOSIT_CHIPS} current={parseDecimal(deposit)} onPick={(v) => setDeposit(toInput(v))} />
            <input
              id="ps-deposit"
              className={cn(inputClass, "mt-2 tabular-nums")}
              inputMode="decimal"
              placeholder="Ex.: 30,00"
              value={deposit}
              onChange={(e) => setDeposit(e.target.value)}
            />
            <p className="mt-2 text-[11px] text-zinc-500">
              Sem unidade fixa: cada aposta vira uma % do seu saldo na hora. Colocou mais dinheiro no mesmo dia? É só
              adicionar outro aporte no painel. Trocar de estilo não apaga aportes nem apostas.
            </p>
          </div>
        )}

        {style === "BANCA" && (
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-zinc-800 bg-zinc-950/40 p-3 sm:grid-cols-2">
            <div>
              <label className={labelClass} htmlFor="ps-bank">
                Valor da banca (R$)
              </label>
              <input
                id="ps-bank"
                className={cn(inputClass, "tabular-nums")}
                inputMode="decimal"
                value={bankrollAmount}
                onChange={(e) => setBankrollAmount(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="ps-unit">
                Stake padrão / 1u (R$)
              </label>
              <input
                id="ps-unit"
                className={cn(inputClass, "tabular-nums")}
                inputMode="decimal"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
              />
              <Chips values={UNIT_CHIPS} current={unitNum} onPick={(v) => setUnit(toInput(v))} />
            </div>
            {unitsInBank !== null && (
              <p className="text-[11px] text-zinc-400 sm:col-span-2">
                <span className="tabular-nums">{formatBRL(amount ?? 0)}</span> ={" "}
                <span className="font-semibold text-amber-400 tabular-nums">{unitsInBank}u</span> de{" "}
                <span className="tabular-nums">{formatBRL(unitNum ?? 0)}</span>. Uma aposta de{" "}
                <span className="tabular-nums">{formatBRL((unitNum ?? 0) * 2)}</span> conta 2u.
              </p>
            )}
          </div>
        )}

        {error && (
          <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">{error}</p>
        )}
      </div>
    </Modal>
  );
}

function StyleCard({
  active,
  onClick,
  icon,
  title,
  text,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  text: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-xl border p-4 text-left transition-colors cursor-pointer",
        active ? "border-emerald-500/50 bg-emerald-500/10" : "border-zinc-800 bg-zinc-950/40 hover:border-zinc-700"
      )}
    >
      <span className={cn("flex items-center gap-2 font-semibold", active ? "text-emerald-400" : "text-zinc-100")}>
        {icon}
        {title}
      </span>
      <span className="mt-1 block text-xs text-zinc-400">{text}</span>
    </button>
  );
}

function Chips({
  values,
  current,
  onPick,
}: {
  values: number[];
  current: number | null;
  onPick: (v: number) => void;
}) {
  return (
    <div className="mt-1 flex gap-1.5">
      {values.map((v) => (
        <button
          key={v}
          type="button"
          onClick={() => onPick(v)}
          className={cn(
            "rounded-lg border px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors cursor-pointer",
            current === v
              ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-400"
              : "border-zinc-800 text-zinc-400 hover:text-zinc-200"
          )}
        >
          {formatBRL(v)}
        </button>
      ))}
    </div>
  );
}
