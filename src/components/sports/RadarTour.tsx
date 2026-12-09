"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { CheckCircle2, ChevronDown, Compass, Filter, Ticket, UserRoundCog } from "lucide-react";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "sab:radar-tour-collapsed";
const listeners = new Set<() => void>();

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}
const getSnapshot = () => window.localStorage.getItem(STORAGE_KEY) === "1";
const getServerSnapshot = () => false;

function setCollapsed(value: boolean) {
  window.localStorage.setItem(STORAGE_KEY, value ? "1" : "0");
  listeners.forEach((l) => l());
}

/** Tour de 3 passos do Radar (Etapa 3A). O estado recolhido fica salvo no navegador. */
export function RadarTour({
  profileConfigured,
  onlyHighMatch,
  highMatchHref,
  onOpenProfile,
}: {
  profileConfigured: boolean;
  onlyHighMatch: boolean;
  highMatchHref: string;
  onOpenProfile: () => void;
}) {
  const collapsed = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const steps = [
    {
      icon: UserRoundCog,
      title: "Configurar perfil",
      text: "Escolha esportes, mercados, direção, faixa de odd, ligas e times.",
      done: profileConfigured,
      action: (
        <button type="button" onClick={onOpenProfile} className={actionCls}>
          {profileConfigured ? "Revisar perfil" : "Abrir Meu Perfil"}
        </button>
      ),
    },
    {
      icon: Filter,
      title: "Filtrar aderência",
      text: "Veja só os jogos com selo Alta aderência ao seu perfil e histórico.",
      done: onlyHighMatch,
      action: (
        <Link href={highMatchHref} className={actionCls}>
          {onlyHighMatch ? "Mostrar todos" : "Só alta aderência"}
        </Link>
      ),
    },
    {
      icon: Ticket,
      title: "Apostar",
      text: "No card, use “Apostar neste jogo”: o bilhete abre com jogo e mercado sugeridos.",
      done: false,
      action: null,
    },
  ];

  return (
    <section className="rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.04]">
      <button
        type="button"
        onClick={() => setCollapsed(!collapsed)}
        aria-expanded={!collapsed}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left cursor-pointer"
      >
        <span className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
          <Compass className="h-4 w-4 text-emerald-400" />
          Como usar o Radar em 3 passos
        </span>
        <ChevronDown className={cn("h-4 w-4 text-zinc-500 transition-transform", !collapsed && "rotate-180")} />
      </button>
      {!collapsed && (
        <ol className="grid grid-cols-1 gap-3 border-t border-emerald-500/10 px-4 pb-4 pt-3 md:grid-cols-3">
          {steps.map((s, i) => (
            <li key={s.title} className="rounded-xl border border-zinc-800 bg-zinc-950/40 p-3">
              <p className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
                <span
                  className={cn(
                    "flex h-5 w-5 items-center justify-center rounded-full text-[10px] tabular-nums",
                    s.done ? "bg-emerald-500 text-zinc-950" : "bg-zinc-800 text-zinc-300"
                  )}
                >
                  {s.done ? <CheckCircle2 className="h-3.5 w-3.5" /> : i + 1}
                </span>
                <s.icon className="h-3.5 w-3.5 text-zinc-500" />
                {s.title}
              </p>
              <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-400">{s.text}</p>
              {s.action && <div className="mt-2">{s.action}</div>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

const actionCls =
  "inline-flex items-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-400 transition-colors hover:bg-emerald-500/20 cursor-pointer";
