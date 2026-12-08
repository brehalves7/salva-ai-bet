import Link from "next/link";
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Image as ImageIcon,
  MessageSquare,
  Mic,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from "lucide-react";

export function HeroSection() {
  return (
    <section className="relative overflow-hidden border-b border-zinc-800/80 bg-zinc-950 pt-14 pb-20 lg:pt-20 lg:pb-28">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-[480px] bg-[radial-gradient(ellipse_at_top,_rgba(16,185,129,0.14),_transparent_65%)]"
      />

      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          {/* Coluna Esquerda — Copy */}
          <div className="lg:col-span-6 space-y-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-semibold text-emerald-400">
              <Sparkles className="h-3.5 w-3.5" />
              <span>WhatsApp & Telegram + n8n IA + Raio-X Estatístico</span>
            </div>

            <h1 className="text-4xl font-bold tracking-tight text-zinc-50 sm:text-5xl lg:text-6xl leading-[1.08]">
              Pare de perder na planilha.{" "}
              <span className="text-emerald-400">
                Mande o print no WhatsApp
              </span>{" "}
              e domine sua banca.
            </h1>

            <p className="max-w-xl text-base text-zinc-400 sm:text-lg leading-relaxed">
              Registre apostas por texto, print de bilhete ou áudio sem abrir
              planilha. O <strong className="text-zinc-200">Salva Aí Bet</strong>{" "}
              calcula banca em <span className="text-zinc-200">R$</span> e{" "}
              <span className="text-zinc-200">Unidades (u)</span> e revela no{" "}
              <span className="text-emerald-400 font-medium">
                Raio-X Estatístico
              </span>{" "}
              onde você realmente acerta no campo — mesmo quando uma múltipla
              cai por uma perna.
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5">
              <Link
                href="/register"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-6 py-3.5 text-sm font-bold text-zinc-950 shadow-lg shadow-emerald-500/20 hover:bg-emerald-400 transition-all"
              >
                <span>Começar 7 Dias Grátis</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/dashboard"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/80 px-6 py-3.5 text-sm font-semibold text-zinc-100 hover:border-zinc-700 hover:bg-zinc-900 transition-all"
              >
                <span>Explorar Painel Demo</span>
              </Link>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-4 border-t border-zinc-800/80">
              <div>
                <p className="text-xl font-bold text-zinc-50 tabular-nums">
                  &lt; 4s
                </p>
                <p className="text-xs text-zinc-500">
                  Leitura de print via IA
                </p>
              </div>
              <div>
                <p className="text-xl font-bold text-emerald-400 tabular-nums">
                  R$ &amp; u
                </p>
                <p className="text-xs text-zinc-500">
                  Gestão dupla automática
                </p>
              </div>
              <div>
                <p className="text-xl font-bold text-zinc-50 tabular-nums">
                  100%
                </p>
                <p className="text-xs text-zinc-500">
                  Seleções no Raio-X
                </p>
              </div>
            </div>
          </div>

          {/* Coluna Direita — Prévia WhatsApp + Painel */}
          <div className="lg:col-span-6">
            <div className="relative rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 sm:p-5 shadow-2xl">
              {/* Barra superior estilo fintech */}
              <div className="mb-4 flex items-center justify-between border-b border-zinc-800 pb-3">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="text-xs font-semibold text-zinc-200">
                    Bot Salva Aí Bet • Ativo
                  </span>
                </div>
                <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-400 tabular-nums">
                  Vínculo: SAB-9421
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* Simulação WhatsApp */}
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/90 p-3.5 space-y-3">
                  <div className="flex items-center justify-between text-[11px] text-zinc-500">
                    <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                      <MessageSquare className="h-3.5 w-3.5" />
                      WhatsApp Ingest
                    </span>
                    <span>Agora</span>
                  </div>

                  {/* Mensagem enviada pelo apostador */}
                  <div className="ml-4 rounded-xl rounded-tr-sm border border-zinc-800 bg-zinc-900 p-2.5 text-xs text-zinc-200 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] text-sky-400 font-medium">
                      <ImageIcon className="h-3.5 w-3.5" />
                      <span>print-bilhete-bet365.jpg</span>
                    </div>
                    <p className="text-[11px] text-zinc-400 leading-snug">
                      &ldquo;Flamengo +5.5 escanteios &amp; Vini Jr 1+ chute —
                      R$ 100 @ 2.95&rdquo;
                    </p>
                  </div>

                  {/* Resposta automática do Bot */}
                  <div className="mr-3 rounded-xl rounded-tl-sm border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-zinc-100 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400">
                      <Bot className="h-3.5 w-3.5" />
                      <span>Registrado em Banca Principal</span>
                    </div>
                    <div className="space-y-0.5 text-[11px] text-zinc-300 tabular-nums">
                      <p>• Tipo: DUPLA (2 seleções)</p>
                      <p>• Stake: R$ 100,00 (2,00u)</p>
                      <p>• Retorno Potencial: R$ 295,00</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-1 text-[10px] text-zinc-500">
                    <Mic className="h-3 w-3 text-zinc-400" />
                    <span>Aceita texto, print de bilhete e áudio</span>
                  </div>
                </div>

                {/* Mini Painel Fintech */}
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/90 p-3.5 flex flex-col justify-between space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Painel em Tempo Real
                    </span>
                    <TrendingUp className="h-4 w-4 text-emerald-400" />
                  </div>

                  <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-2.5">
                    <p className="text-[11px] text-zinc-400">Banca Principal</p>
                    <div className="mt-0.5 flex items-baseline justify-between">
                      <span className="text-lg font-bold text-zinc-50 tabular-nums">
                        R$ 2.799,05
                      </span>
                      <span className="text-xs font-semibold text-emerald-400 tabular-nums">
                        +11,96%
                      </span>
                    </div>
                    <p className="text-[10px] text-zinc-500 tabular-nums mt-0.5">
                      Lucro: +5,98u • 1u = R$ 50,00
                    </p>
                  </div>

                  <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-emerald-400">
                        Raio-X: No Campo
                      </span>
                      <span className="font-bold text-emerald-400 tabular-nums">
                        77,8%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                      <div className="h-full w-[77.8%] rounded-full bg-emerald-500" />
                    </div>
                    <p className="text-[10px] text-zinc-400 leading-snug tabular-nums">
                      14 de 18 seleções bateram (vs. 44,4% nos bilhetes)
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                    <span className="truncate">
                      Escanteios: 83,3% de acerto histórico
                    </span>
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 ml-auto" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
