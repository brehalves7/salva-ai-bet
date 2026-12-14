import { Target, Receipt, Lightbulb, AlertCircle } from "lucide-react";
import { formatPercent } from "@/lib/utils";

interface ProbabilityCardsProps {
  fieldHitRate: number;
  fieldHits: number;
  fieldTotal: number;
  ticketHitRate: number;
  ticketHits: number;
  ticketTotal: number;
  multiLegLossCount: number;
  /** A mesma aposta no mesmo jogo contada uma vez. */
  uniqueHits: number;
  uniqueTotal: number;
}

export function ProbabilityCards({
  fieldHitRate,
  fieldHits,
  fieldTotal,
  ticketHitRate,
  ticketHits,
  ticketTotal,
  multiLegLossCount,
  uniqueHits,
  uniqueTotal,
}: ProbabilityCardsProps) {
  const gap = fieldHitRate - ticketHitRate;

  const insightMessage =
    fieldTotal === 0
      ? "Nenhuma seleção liquidada para os filtros atuais. Liquide as pernas dos seus bilhetes ou ajuste os filtros para ver o diagnóstico."
      : fieldTotal < 10
      ? `Amostra ainda pequena: ${fieldTotal} ${fieldTotal === 1 ? "seleção liquidada" : "seleções liquidadas"}. Com pelo menos 10 o diagnóstico fica mais confiável; por enquanto, ${formatPercent(fieldHitRate)} de acerto no campo e ${formatPercent(ticketHitRate)} dos bilhetes no lucro.`
      : gap >= 15
      ? `Sua leitura de campo é forte (${formatPercent(fieldHitRate)} de acerto real), mas bilhetes combinados derrubam sua taxa financeira para ${formatPercent(ticketHitRate)}. ${multiLegLossCount} seleções corretas foram perdidas por outra perna na múltipla — testar entradas simples pode destravar seu ROI.`
      : fieldHitRate < 50
      ? `Seu acerto no campo está em ${formatPercent(fieldHitRate)}. Use o ranking abaixo para cortar os mercados com pior taxa e concentrar a stake onde você acerta mais.`
      : `Excelente alinhamento entre leitura de campo (${formatPercent(fieldHitRate)}) e retorno financeiro do bilhete (${formatPercent(ticketHitRate)}). Continue priorizando mercados onde sua margem se sustenta.`;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Card 1: Taxa de Acerto Real (No Campo) */}
        <div className="rounded-2xl border border-emerald-500/35 bg-zinc-900/90 p-6 shadow-lg shadow-emerald-500/5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-400">
                Leitura Pura • Por Seleção
              </span>
              <h2 className="mt-2.5 text-sm font-semibold uppercase tracking-wider text-zinc-400">
                Taxa de Acerto Real (No Campo)
              </h2>
            </div>
            <div className="rounded-xl bg-emerald-500/15 p-2.5 text-emerald-400 border border-emerald-500/30">
              <Target className="h-5 w-5" />
            </div>
          </div>

          <div className="mt-4 flex items-baseline gap-3">
            <span className="text-4xl font-bold tracking-tight text-emerald-400 tabular-nums">
              {formatPercent(fieldHitRate)}
            </span>
            <span className="text-xs font-medium text-zinc-400 tabular-nums">
              {fieldHits} de {fieldTotal} seleções bateram
            </span>
          </div>

          <div className="mt-4 h-2 w-full rounded-full bg-zinc-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-500"
              style={{ width: `${Math.min(100, Math.max(0, fieldHitRate))}%` }}
            />
          </div>

          <p className="mt-3 text-xs text-zinc-400 leading-relaxed">
            Mede se o seu palpite aconteceu em campo, mesmo quando outra perna
            de uma dupla, tripla ou múltipla falhou.
          </p>
          {uniqueTotal > 0 && uniqueTotal < fieldTotal && (
            <p className="mt-1 text-xs tabular-nums text-zinc-400">
              Sem repetir a mesma aposta em vários bilhetes: {uniqueHits} de {uniqueTotal} (
              {formatPercent((uniqueHits / uniqueTotal) * 100)}).
            </p>
          )}
        </div>

        {/* Card 2: Taxa de Acerto do Bilhete (Financeiro) */}
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-800 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-300">
                Resultado do Caixa • Por Bilhete
              </span>
              <h2 className="mt-2.5 text-sm font-semibold uppercase tracking-wider text-zinc-400">
                Taxa de Acerto do Bilhete (Financeiro)
              </h2>
            </div>
            <div className="rounded-xl bg-zinc-800 p-2.5 text-zinc-300 border border-zinc-700">
              <Receipt className="h-5 w-5" />
            </div>
          </div>

          <div className="mt-4 flex items-baseline gap-3">
            <span className="text-4xl font-bold tracking-tight text-zinc-50 tabular-nums">
              {formatPercent(ticketHitRate)}
            </span>
            <span className="text-xs font-medium text-zinc-400 tabular-nums">
              {ticketHits} de {ticketTotal} bilhetes verdes
            </span>
          </div>

          <div className="mt-4 h-2 w-full rounded-full bg-zinc-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-amber-400 transition-all duration-500"
              style={{
                width: `${Math.min(100, Math.max(0, ticketHitRate))}%`,
              }}
            />
          </div>

          <p className="mt-3 text-xs text-zinc-400 leading-relaxed">
            Mede quantos bilhetes fecharam no verde financeiramente (exige que
            todas as seleções da aposta múltipla batam).
          </p>
        </div>
      </div>

      {/* Banner de Insight Prático */}
      <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4 flex items-start gap-3.5">
        <div className="rounded-xl bg-emerald-500/15 p-2 text-emerald-400 shrink-0">
          {fieldTotal === 0 ? (
            <AlertCircle className="h-4 w-4" />
          ) : (
            <Lightbulb className="h-4 w-4" />
          )}
        </div>
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
            Insight Prático do Raio-X
          </p>
          <p className="text-sm text-zinc-200 leading-relaxed">
            {insightMessage}
          </p>
        </div>
      </div>
    </div>
  );
}
