"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarDays,
  LayoutDashboard,
  Radar,
  Scale,
  Users,
  ShieldCheck,
  TrendingUp,
  Copy,
  Check,
  Bot,
  Menu,
  X,
  ArrowUpRight,
  LogOut,
  UserRound,
  BookOpen,
  Lock,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { authClient } from "@/lib/auth-client";
import { ACCESS_STATE_LABELS, type AccessState } from "@/lib/billing/access";

/** Resumo serializável do acesso (src/lib/billing) para a sidebar e o aviso de bloqueio. */
export interface ShellAccess {
  state: AccessState;
  daysLeft: number | null;
  /** Mensagem padrão de bloqueio/upgrade; presente quando BLOCKED. */
  blockedMessage: string | null;
}

interface DashboardShellProps {
  children: React.ReactNode;
  userName?: string;
  userEmail?: string;
  linkCode?: string;
  access?: ShellAccess;
  isAdmin?: boolean;
}

const ACCESS_BADGE: Record<AccessState, string> = {
  ACTIVE: "bg-emerald-500/15 text-emerald-400",
  TRIAL: "bg-sky-500/15 text-sky-400",
  FREE: "bg-zinc-700/40 text-zinc-300",
  BLOCKED: "bg-red-500/15 text-red-400",
  CANCELED: "bg-amber-500/15 text-amber-400",
};

const navItems = [
  {
    href: "/dashboard",
    label: "Visão Geral",
    description: "Banca, ROI e bilhetes",
    icon: LayoutDashboard,
  },
  {
    href: "/dashboard/analytics",
    label: "Raio-X & Probabilidades",
    description: "No campo vs. financeiro",
    icon: Radar,
  },
  {
    href: "/dashboard/radar",
    label: "Radar de Jogos",
    description: "Futebol e NBA do dia",
    icon: CalendarDays,
  },
  {
    href: "/dashboard/tipsters",
    label: "Auditoria de Tipsters",
    description: "Vale assinar o VIP?",
    icon: Scale,
  },
  {
    href: "/conteudos",
    label: "Livros & Cursos",
    description: "E-books, cursos e materiais",
    icon: BookOpen,
  },
  {
    href: "/dashboard/conta",
    label: "Minha Conta",
    description: "Dados, privacidade e LGPD",
    icon: UserRound,
  },
  {
    href: "/admin",
    label: "Super Admin",
    description: "Métricas, clientes e cota das APIs",
    icon: ShieldCheck,
    adminOnly: true,
  },
  {
    href: "/admin/crm",
    label: "CRM Admin",
    description: "Assinantes, MRR e alertas",
    icon: Users,
    adminOnly: true,
  },
];

export function DashboardShell({
  children,
  userName = "Apostador",
  userEmail = "",
  linkCode = "SAB-----",
  access,
  isAdmin = false,
}: DashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(linkCode);
      setCopied(true);
      toast.success(`Código ${linkCode} copiado para vincular seu bot!`);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Não foi possível copiar o código.");
    }
  };

  const handleSignOut = async () => {
    try {
      await authClient.signOut();
    } finally {
      // refresh descarta o cache do App Router com dados da sessão anterior.
      router.replace("/login");
      router.refresh();
    }
  };

  const initials = userName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-zinc-950 border-r border-zinc-800/80 p-4">
      <div className="space-y-6">
        {/* Marca */}
        <div className="flex items-center justify-between px-1">
          <Link href="/" className="flex items-center gap-2.5 group">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
              <TrendingUp className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold tracking-tight text-zinc-50 leading-none">
                Salva Aí <span className="text-emerald-400">Bet</span>
              </p>
              <p className="mt-1 text-[10px] font-medium uppercase tracking-widest text-zinc-500">
                Dark Fintech
              </p>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
            aria-label="Fechar menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Cartão de Vínculo SAB-XXXX + Status do Bot */}
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-400">
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              Bot em breve
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              <Bot className="h-3 w-3 text-emerald-400" />
              WA / TG
            </span>
          </div>

          <div>
            <p className="text-[10px] uppercase tracking-wider text-zinc-500">
              Código de Vínculo
            </p>
            <div className="mt-1 flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2">
              <span className="font-mono text-sm font-bold tracking-wider text-emerald-400 tabular-nums">
                {linkCode}
              </span>
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-2 py-1 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors cursor-pointer"
                title="Copiar código de vínculo"
              >
                {copied ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400" />
                    <span className="text-emerald-400">Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>Copiar</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <p className="text-[11px] leading-snug text-zinc-500">
            Guarde este código: ele vai vincular seu WhatsApp/Telegram quando o
            registro por chat for liberado. Por enquanto, registre pelo painel.
          </p>
        </div>

        {/* Navegação */}
        <nav className="space-y-1.5">
          <p className="px-2 text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
            Navegação
          </p>
          {navItems
            .filter((item) => !item.adminOnly || isAdmin)
            .map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/dashboard" || item.href === "/admin"
                ? pathname === item.href
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 transition-all border",
                  isActive
                    ? "border-emerald-500/30 bg-emerald-500/10 text-zinc-50 shadow-sm"
                    : "border-transparent text-zinc-400 hover:bg-zinc-900/70 hover:text-zinc-100"
                )}
              >
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0",
                    isActive ? "text-emerald-400" : "text-zinc-500"
                  )}
                />
                <div className="min-w-0">
                  <p className="text-sm font-medium leading-none truncate">
                    {item.label}
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-500 truncate">
                    {item.description}
                  </p>
                </div>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Rodapé — Perfil do Usuário */}
      <div className="space-y-3 border-t border-zinc-800/80 pt-4">
        <Link
          href="/"
          className="flex items-center justify-between rounded-xl border border-zinc-800/80 bg-zinc-900/50 px-3 py-2 text-xs font-medium text-zinc-400 hover:text-zinc-100 hover:border-zinc-700 transition-colors"
        >
          <span>Voltar à Landing Page</span>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>

        <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/80 p-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 border border-emerald-500/30 text-xs font-bold text-emerald-400">
              {initials || "SB"}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="truncate text-xs font-semibold text-zinc-100">
                  {userName}
                </p>
                {access && (
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tabular-nums",
                      ACCESS_BADGE[access.state]
                    )}
                    title={
                      access.daysLeft !== null
                        ? `${access.daysLeft} dia(s) restantes`
                        : undefined
                    }
                  >
                    {ACCESS_STATE_LABELS[access.state]}
                    {access.state === "TRIAL" && access.daysLeft !== null ? ` · ${access.daysLeft}d` : ""}
                  </span>
                )}
              </div>
              <p className="truncate text-[11px] text-zinc-500">{userEmail}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200 transition-colors cursor-pointer"
            title="Sair"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-50 flex">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:block w-72 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Drawer Mobile */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw] h-full">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Conteúdo Principal */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Topbar Mobile */}
        <header className="lg:hidden sticky top-0 z-40 flex h-14 items-center justify-between border-b border-zinc-800 bg-zinc-950/90 px-4 backdrop-blur-md">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200"
          >
            <Menu className="h-4 w-4" />
            <span>Menu</span>
          </button>
          <span className="font-mono text-xs font-bold text-emerald-400 tabular-nums">
            {linkCode}
          </span>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {access?.state === "BLOCKED" && access.blockedMessage && (
            <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <p className="text-sm leading-relaxed text-red-200">{access.blockedMessage}</p>
              </div>
              <Link
                href="/#planos"
                className="shrink-0 rounded-xl bg-emerald-500 px-4 py-2 text-center text-sm font-semibold text-zinc-950 hover:bg-emerald-400"
              >
                Renovar plano
              </Link>
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
