import { Link2, Send, BarChart3 } from "lucide-react";

const steps = [
  {
    step: "01",
    icon: Link2,
    title: "Vincule seu código SAB-XXXX",
    description:
      "Ao criar sua conta, sua Banca Principal e seu código exclusivo SAB-XXXX nascem prontos. Envie o código uma única vez para o bot no WhatsApp ou Telegram.",
  },
  {
    step: "02",
    icon: Send,
    title: "Envie texto, print ou áudio",
    description:
      "Acabou de fazer a entrada? Mande o print do bilhete, uma mensagem rápida ou um áudio. Nossa orquestração n8n + IA extrai jogo, mercado, odd e stake automaticamente.",
  },
  {
    step: "03",
    icon: BarChart3,
    title: "Decida pelo Raio-X Estatístico",
    description:
      "Acompanhe banca em R$ e Unidades e descubra no Raio-X qual mercado e qual time dão lucro real — separando sua leitura de campo da sorte em múltiplas.",
  },
];

export function HowItWorks() {
  return (
    <section
      id="como-funciona"
      className="border-b border-zinc-800/80 bg-zinc-950 py-20"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
            Fluxo Sem Fricção
          </p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-zinc-50 sm:text-4xl">
            Da aposta no celular para o painel em segundos.
          </h2>
          <p className="mt-3 text-zinc-400">
            Chega de abrir planilhas pesadas no fim do domingo e esquecer metade
            das entradas da semana.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
          {steps.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="relative rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 transition-colors hover:border-zinc-700"
              >
                <div className="flex items-center justify-between mb-5">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="font-mono text-xs font-bold text-zinc-500 tabular-nums">
                    PASSO {item.step}
                  </span>
                </div>
                <h3 className="text-lg font-semibold text-zinc-50">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                  {item.description}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
