import Link from "next/link";
import { Check, Sparkles } from "lucide-react";

const plans = [
  {
    name: "Trial 7 Dias",
    price: "R$ 0",
    period: "por 7 dias",
    description:
      "Teste o fluxo completo com WhatsApp, Telegram e Raio-X Estatístico sem compromisso.",
    highlight: false,
    cta: "Iniciar Teste Grátis",
    features: [
      "Banca Principal + código SAB-XXXX",
      "Captura por texto, print e áudio",
      "Raio-X completo por seleção",
      "Gestão em Reais (R$) e Unidades (u)",
    ],
  },
  {
    name: "Pro Mensal",
    price: "R$ 49,90",
    period: "/mês",
    description:
      "Para apostadores ativos que registram diariamente e querem maximizar o ROI.",
    highlight: true,
    cta: "Assinar Pro Mensal",
    features: [
      "Apostas e seleções ilimitadas",
      "WhatsApp + Telegram prioritário via IA",
      "Raio-X avançado por time, jogador e linha",
      "Múltiplas bancas e exportação de dados",
    ],
  },
  {
    name: "Pro Anual",
    price: "R$ 39,90",
    period: "/mês (anual)",
    description:
      "Economia de 20% para quem joga a temporada inteira com disciplina.",
    highlight: false,
    cta: "Garantir Plano Anual",
    features: [
      "Tudo do plano Pro Mensal",
      "20% de desconto no ciclo anual",
      "Prioridade em novos mercados de IA",
      "Suporte dedicado via WhatsApp",
    ],
  },
];

export function PricingSection() {
  return (
    <section
      id="planos"
      className="border-b border-zinc-800/80 bg-zinc-950 py-20"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto">
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
            Planos Transparentes
          </p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-zinc-50 sm:text-4xl">
            Menos que 1 unidade para proteger a banca o mês inteiro.
          </h2>
          <p className="mt-3 text-zinc-400">
            Comece gratuitamente por 7 dias. Cancele quando quiser sem letras
            miúdas.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-3">
          {plans.map((plan) => (
            <div
              key={plan.name}
              className={`relative flex flex-col justify-between rounded-2xl border p-7 ${
                plan.highlight
                  ? "border-emerald-500/50 bg-zinc-900 shadow-2xl shadow-emerald-500/10"
                  : "border-zinc-800 bg-zinc-900/60"
              }`}
            >
              {plan.highlight && (
                <div className="absolute -top-3 right-6 inline-flex items-center gap-1 rounded-full bg-emerald-500 px-3 py-0.5 text-[11px] font-bold text-zinc-950">
                  <Sparkles className="h-3 w-3" />
                  Mais Popular
                </div>
              )}

              <div>
                <h3 className="text-lg font-semibold text-zinc-50">
                  {plan.name}
                </h3>
                <div className="mt-4 flex items-baseline gap-1.5">
                  <span className="text-4xl font-bold tracking-tight text-zinc-50 tabular-nums">
                    {plan.price}
                  </span>
                  <span className="text-sm text-zinc-400">{plan.period}</span>
                </div>
                <p className="mt-3 text-sm text-zinc-400 leading-relaxed">
                  {plan.description}
                </p>

                <ul className="mt-6 space-y-3 border-t border-zinc-800 pt-6">
                  {plan.features.map((feat) => (
                    <li
                      key={feat}
                      className="flex items-start gap-2.5 text-sm text-zinc-300"
                    >
                      <Check className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Link
                href="/register"
                className={`mt-8 block w-full rounded-xl py-3 text-center text-sm font-semibold transition-all ${
                  plan.highlight
                    ? "bg-emerald-500 text-zinc-950 hover:bg-emerald-400 shadow-lg shadow-emerald-500/20"
                    : "border border-zinc-700 bg-zinc-800/80 text-zinc-100 hover:bg-zinc-800"
                }`}
              >
                {plan.cta}
              </Link>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
