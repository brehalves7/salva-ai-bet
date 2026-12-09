"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, Loader2, MessageCircle, Send, ShieldCheck, Trash2, UserRound } from "lucide-react";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";
import { readApiError } from "@/lib/bet-ui";

interface AccountPrivacyViewProps {
  name: string;
  email: string;
  isAdmin: boolean;
  whatsapp: string | null;
  telegramLinked: boolean;
  createdAt: string;
  betCount: number;
  bankrollCount: number;
}

const card = "rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5 sm:p-6";
const input =
  "w-full rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-2.5 text-sm text-zinc-50 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none";
const CONFIRM_WORD = "EXCLUIR";

export function AccountPrivacyView(props: AccountPrivacyViewProps) {
  const router = useRouter();
  const [name, setName] = useState(props.name);
  const [savingName, setSavingName] = useState(false);
  const [unlinking, setUnlinking] = useState<"WHATSAPP" | "TELEGRAM" | null>(null);
  const [password, setPassword] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);

  const saveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 80) {
      toast.error("O nome deve ter entre 2 e 80 caracteres.");
      return;
    }
    setSavingName(true);
    const { error } = await authClient.updateUser({ name: trimmed });
    setSavingName(false);
    if (error) {
      toast.error(error.message || "Não foi possível salvar o nome.");
      return;
    }
    toast.success("Nome atualizado.");
    router.refresh();
  };

  const unlink = async (channel: "WHATSAPP" | "TELEGRAM") => {
    setUnlinking(channel);
    try {
      const res = await fetch(`/api/account/channels?channel=${channel}`, { method: "DELETE" });
      if (!res.ok) {
        toast.error(await readApiError(res, "Não foi possível desvincular."));
        return;
      }
      toast.success(`${channel === "WHATSAPP" ? "WhatsApp" : "Telegram"} desvinculado.`);
      router.refresh();
    } finally {
      setUnlinking(null);
    }
  };

  const deleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (confirmText.trim().toUpperCase() !== CONFIRM_WORD) {
      toast.error(`Digite ${CONFIRM_WORD} para confirmar.`);
      return;
    }
    setDeleting(true);
    const { error } = await authClient.deleteUser({ password });
    setDeleting(false);
    if (error) {
      toast.error(error.message || "Não foi possível excluir a conta. Confira a senha.");
      return;
    }
    toast.success("Conta e dados excluídos.");
    router.push("/");
    router.refresh();
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50">Minha conta e privacidade</h1>
        <p className="text-sm text-zinc-400">
          Seus direitos pela LGPD: ver, corrigir, levar e apagar seus dados. Detalhes na{" "}
          <Link href="/privacidade" className="text-emerald-400 hover:text-emerald-300">
            Política de Privacidade
          </Link>{" "}
          e nos{" "}
          <Link href="/termos" className="text-emerald-400 hover:text-emerald-300">
            Termos de Uso
          </Link>
          .
        </p>
      </header>

      <section className={card}>
        <div className="mb-4 flex items-center gap-2 text-zinc-100">
          <UserRound className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-semibold">Dados cadastrais</h2>
        </div>
        <form onSubmit={saveName} className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">Nome</span>
            <input className={input} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </label>
          <label className="space-y-1.5">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">E-mail</span>
            <input className={`${input} text-zinc-400`} value={props.email} readOnly />
          </label>
          <div className="flex items-center justify-between gap-3 sm:col-span-2">
            <p className="text-xs text-zinc-500">
              Conta criada em {new Date(props.createdAt).toLocaleDateString("pt-BR")} ·{" "}
              <span className="tabular-nums">{props.bankrollCount}</span> banca(s) ·{" "}
              <span className="tabular-nums">{props.betCount}</span> bilhete(s)
            </p>
            <button
              type="submit"
              disabled={savingName || name.trim() === props.name}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
            >
              {savingName && <Loader2 className="h-4 w-4 animate-spin" />}
              Salvar nome
            </button>
          </div>
        </form>
      </section>

      <section className={card}>
        <div className="mb-4 flex items-center gap-2 text-zinc-100">
          <MessageCircle className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-semibold">Canais do bot</h2>
        </div>
        <div className="space-y-3">
          {[
            { key: "WHATSAPP" as const, label: "WhatsApp", icon: MessageCircle, value: props.whatsapp },
            {
              key: "TELEGRAM" as const,
              label: "Telegram",
              icon: Send,
              value: props.telegramLinked ? "vinculado" : null,
            },
          ].map(({ key, label, icon: Icon, value }) => (
            <div
              key={key}
              className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-3"
            >
              <div className="flex items-center gap-3">
                <Icon className="h-4 w-4 text-zinc-500" />
                <div>
                  <p className="text-sm text-zinc-100">{label}</p>
                  <p className="text-xs text-zinc-500 tabular-nums">{value ?? "Não vinculado"}</p>
                </div>
              </div>
              {value && (
                <button
                  type="button"
                  onClick={() => unlink(key)}
                  disabled={unlinking !== null}
                  className="inline-flex items-center gap-2 rounded-xl border border-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
                >
                  {unlinking === key && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Desvincular
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className={card}>
        <div className="mb-2 flex items-center gap-2 text-zinc-100">
          <Download className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-semibold">Exportar meus dados</h2>
        </div>
        <p className="mb-4 text-sm text-zinc-400">
          Baixe um arquivo JSON com cadastro, bancas, bilhetes, seleções, perfil, assinaturas e histórico de
          atividade. Senhas e tokens não entram.
        </p>
        <a
          href="/api/account/export"
          className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-sm font-semibold text-emerald-300 hover:bg-emerald-500/20"
        >
          <Download className="h-4 w-4" />
          Baixar meus dados (JSON)
        </a>
      </section>

      <section className="rounded-2xl border border-red-500/30 bg-red-500/5 p-5 sm:p-6">
        <div className="mb-2 flex items-center gap-2 text-red-300">
          <Trash2 className="h-4 w-4" />
          <h2 className="text-sm font-semibold">Excluir conta</h2>
        </div>
        {props.isAdmin ? (
          <p className="text-sm text-zinc-400">
            Contas de Super Admin não podem ser excluídas pelo painel. Rebaixe a conta antes.
          </p>
        ) : (
          <>
            <p className="mb-4 text-sm text-zinc-400">
              Apaga de vez sua conta, bancas, bilhetes, seleções, perfil, vínculos do bot e histórico. Não dá para
              desfazer. Exporte seus dados antes se quiser guardar.
            </p>
            <form onSubmit={deleteAccount} className="grid gap-3 sm:grid-cols-2">
              <input
                type="password"
                className={input}
                placeholder="Sua senha"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
              <input
                className={input}
                placeholder={`Digite ${CONFIRM_WORD}`}
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                required
              />
              <button
                type="submit"
                disabled={deleting || !password || confirmText.trim().toUpperCase() !== CONFIRM_WORD}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-red-400 disabled:opacity-50 sm:col-span-2 cursor-pointer"
              >
                {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                Excluir minha conta e todos os dados
              </button>
            </form>
          </>
        )}
      </section>

      <p className="flex items-center gap-2 text-xs text-zinc-500">
        <ShieldCheck className="h-3.5 w-3.5" />
        Dúvidas ou pedidos sobre seus dados: veja o contato do encarregado na Política de Privacidade.
      </p>
    </div>
  );
}
