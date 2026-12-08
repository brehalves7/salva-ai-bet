import {
  Radar,
  Layers,
  Wallet,
  MessageCircle,
  ShieldAlert,
  LineChart,
} from "lucide-react";

const features = [
  {
    icon: Radar,
    badge: "Exclusivo",
    title: "Raio-X Estatístico (No Campo vs. Bilhete)",
    description:
      "Registramos 100% das seleções individualmente. Saiba se você acertou 77,8% das suas leituras em campo mesmo quando bilhetes múltiplos perderam por outra perna.",
  },
  {
    icon: Layers,
    badge: "Granular",
    title: "Classificação Automática de Bilhetes",
    description:
      "Separação precisa entre Simples, Dupla, Tripla, Múltipla e Criar Aposta (Bet Builder) com histórico de liquidação por seleção.",
  },
  {
    icon: Wallet,
    badge: "Fintech",
    title: "Gestão Dupla em Reais (R$) e Unidades (u)",
    description:
      "Configure o valor da sua unidade base (ex.: 1u = R$ 50) e acompanhe ROI, Winrate, Cashout, Meio Green, Meio Red e Void automaticamente.",
  },
  {
    icon: MessageCircle,
    badge: "n8n + IA",
    title: "Captura por WhatsApp & Telegram",
    description:
      "Envie texto livre, print do bilhete ou áudio. A IA normaliza nomes de clubes (sem FC, CF, acentos) para consolidar estatísticas sem duplicidade.",
  },
  {
    icon: LineChart,
    badge: "Ranking",
    title: "Ranking de Mercados e Times",
    description:
      "Descubra imediatamente sua taxa de acerto em Escanteios, Gols, Cartões, Jogadores, Resultado e Handicap com filtros por odd e linha.",
  },
  {
    icon: ShieldAlert,
    badge: "Disciplina",
    title: "Controle Anti-Tilt & Alertas",
    description:
      "Enxergue em segundos quando múltiplas estão drenando seu ROI positivo de entradas simples para ajustar sua gestão antes de quebrar a banca.",
  },
];

export function FeaturesGrid() {
  return (
    <section
      id="recursos"
      className="border-b border-zinc-800/80 bg-zinc-950 py-20"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
            Inteligência de Banca
          </p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-zinc-50 sm:text-4xl">
            Construído para quem trata aposta como investimento de dados.
          </h2>
          <p className="mt-3 text-zinc-400">
            Cada detalhe do painel foi pensado para transformar bilhetes soltos
            em inteligência acionável.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => {
            const Icon = feature.icon;
            return (
              <div
                key={feature.title}
                className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6 transition-all hover:border-emerald-500/40"
              >
                <div className="flex items-center justify-between mb-4">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-800/80 text-emerald-400 border border-zinc-700/60">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="rounded-full border border-zinc-700 bg-zinc-800/80 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-300">
                    {feature.badge}
                  </span>
                </div>
                <h3 className="text-base font-semibold text-zinc-50">
                  {feature.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                  {feature.description}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
