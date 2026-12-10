"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Eye, EyeOff, ImageOff, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Modal } from "@/components/bets/Modal";
import { parseDecimal, readApiError } from "@/lib/bet-ui";
import { CATALOG_TYPES, CATALOG_TYPE_LABELS, type CatalogType } from "@/lib/catalog-labels";
import { cn, formatBRL } from "@/lib/utils";
import type { CatalogProductView } from "@/lib/view-types";

type Draft = {
  title: string;
  slug: string;
  type: CatalogType;
  subtitle: string;
  description: string;
  coverUrl: string;
  price: string;
  checkoutUrl: string;
  includedInPaidPlan: boolean;
  isPublished: boolean;
};

const emptyDraft: Draft = {
  title: "",
  slug: "",
  type: "EBOOK",
  subtitle: "",
  description: "",
  coverUrl: "",
  price: "",
  checkoutUrl: "",
  includedInPaidPlan: false,
  isPublished: false,
};

const toDraft = (p: CatalogProductView): Draft => ({
  title: p.title,
  slug: p.slug,
  type: p.type,
  subtitle: p.subtitle ?? "",
  description: p.description,
  coverUrl: p.coverUrl ?? "",
  price: String(p.price).replace(".", ","),
  checkoutUrl: p.checkoutUrl ?? "",
  includedInPaidPlan: p.includedInPaidPlan,
  isPublished: p.isPublished,
});

/** Aba "Livros & Cursos" do /admin: CRUD, publicar/ocultar e ordenar a vitrine. */
export function CatalogAdminView({ products }: { products: CatalogProductView[] }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ product: CatalogProductView | null } | null>(null);

  async function request(url: string, init: RequestInit, success: string, busyKey: string) {
    setBusyId(busyKey);
    try {
      const res = await fetch(url, {
        ...init,
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) {
        toast.error(await readApiError(res, "Não foi possível salvar o produto."));
        return false;
      }
      toast.success(success);
      startTransition(() => router.refresh());
      return true;
    } catch {
      toast.error("Falha de rede. Tente de novo.");
      return false;
    } finally {
      setBusyId(null);
    }
  }

  const patch = (p: CatalogProductView, body: object, success: string) =>
    request(`/api/admin/catalog/${p.id}`, { method: "PATCH", body: JSON.stringify(body) }, success, p.id);

  const remove = (p: CatalogProductView) => {
    if (!window.confirm(`Excluir "${p.title}" da vitrine? Essa ação não pode ser desfeita.`)) return;
    void request(`/api/admin/catalog/${p.id}`, { method: "DELETE" }, "Produto excluído.", p.id);
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-zinc-400">
          {products.filter((p) => p.isPublished).length} publicados de {products.length}. A ordem abaixo é a da
          vitrine <span className="text-zinc-300">/conteudos</span> e da home.
        </p>
        <button
          type="button"
          onClick={() => setEditing({ product: null })}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-emerald-400 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Novo produto
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/80">
        {products.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-zinc-500">
            Nenhum produto ainda. Crie o primeiro livro, curso ou material.
          </p>
        ) : (
          <ul className="divide-y divide-zinc-800/70">
            {products.map((p, index) => {
              const busy = busyId === p.id;
              return (
                <li key={p.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                  <div className="flex items-center gap-3 sm:flex-1 min-w-0">
                    <div className="flex h-16 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950">
                      {p.coverUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- capa por URL externa (CSP img-src https:)
                        <img src={p.coverUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
                      ) : (
                        <ImageOff className="h-4 w-4 text-zinc-600" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate font-medium text-zinc-100">{p.title}</p>
                        <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-zinc-300">
                          {CATALOG_TYPE_LABELS[p.type]}
                        </span>
                        {p.includedInPaidPlan && (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-400">
                            Incluso no Pro
                          </span>
                        )}
                        <span
                          className={cn(
                            "rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase",
                            p.isPublished ? "bg-sky-500/15 text-sky-400" : "bg-zinc-800 text-zinc-500"
                          )}
                        >
                          {p.isPublished ? "Publicado" : "Oculto"}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-zinc-500">
                        /{p.slug} • <span className="tabular-nums">{p.price > 0 ? formatBRL(p.price) : "Grátis"}</span>
                        {!p.checkoutUrl && p.price > 0 && <span className="text-amber-400"> • sem link de compra</span>}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy || index === 0}
                      onClick={() => patch(p, { move: "up" }, "Ordem atualizada.")}
                      className="rounded-lg border border-zinc-700 p-1.5 text-zinc-300 hover:bg-zinc-800 disabled:opacity-30 cursor-pointer"
                      title="Subir"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busy || index === products.length - 1}
                      onClick={() => patch(p, { move: "down" }, "Ordem atualizada.")}
                      className="rounded-lg border border-zinc-700 p-1.5 text-zinc-300 hover:bg-zinc-800 disabled:opacity-30 cursor-pointer"
                      title="Descer"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        patch(p, { isPublished: !p.isPublished }, p.isPublished ? "Produto oculto." : "Produto publicado.")
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-sky-500/30 px-2 py-1 text-[11px] font-medium text-sky-400 hover:bg-sky-500/10 disabled:opacity-50 cursor-pointer"
                    >
                      {p.isPublished ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                      {p.isPublished ? "Ocultar" : "Publicar"}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setEditing({ product: p })}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 px-2 py-1 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
                    >
                      <Pencil className="h-3 w-3" />
                      Editar
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => remove(p)}
                      className="rounded-lg border border-red-500/30 p-1.5 text-red-400 hover:bg-red-500/10 disabled:opacity-50 cursor-pointer"
                      title="Excluir"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {editing && (
        <ProductDialog
          key={editing.product?.id ?? "new"}
          product={editing.product}
          busy={busyId === (editing.product?.id ?? "new")}
          onClose={() => setEditing(null)}
          onSave={async (body) => {
            const ok = editing.product
              ? await patch(editing.product, body, "Produto atualizado.")
              : await request("/api/admin/catalog", { method: "POST", body: JSON.stringify(body) }, "Produto criado.", "new");
            if (ok) setEditing(null);
          }}
        />
      )}
    </section>
  );
}

const field =
  "w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none";

const isHttps = (value: string) => {
  if (!value.trim()) return true;
  try {
    return new URL(value.trim()).protocol === "https:";
  } catch {
    return false;
  }
};

function ProductDialog({
  product,
  busy,
  onClose,
  onSave,
}: {
  product: CatalogProductView | null;
  busy: boolean;
  onClose: () => void;
  onSave: (body: object) => void;
}) {
  const [draft, setDraft] = useState<Draft>(product ? toDraft(product) : emptyDraft);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const price = draft.price.trim() === "" ? 0 : parseDecimal(draft.price);
  const errors = {
    title: draft.title.trim().length < 3,
    description: draft.description.trim().length < 10,
    price: price === null || price < 0,
    coverUrl: !isHttps(draft.coverUrl),
    checkoutUrl: !isHttps(draft.checkoutUrl),
  };
  const invalid = Object.values(errors).some(Boolean);

  const submit = () => {
    if (invalid) return;
    onSave({
      title: draft.title.trim(),
      ...(draft.slug.trim() ? { slug: draft.slug.trim().toLowerCase() } : {}),
      type: draft.type,
      subtitle: draft.subtitle.trim() || null,
      description: draft.description.trim(),
      coverUrl: draft.coverUrl.trim() || null,
      price: price ?? 0,
      checkoutUrl: draft.checkoutUrl.trim() || null,
      includedInPaidPlan: draft.includedInPaidPlan,
      isPublished: draft.isPublished,
    });
  };

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      title={product ? `Editar ${product.title}` : "Novo produto"}
      description="Capa e link de compra por URL https (Hotmart, Kiwify, Eduzz, CDN da capa...)."
      footer={
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-xl border border-zinc-800 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-900 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={busy || invalid}
            className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
          >
            {busy ? "Salvando..." : "Salvar"}
          </button>
        </div>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1.5 sm:col-span-2">
          <span className="text-xs font-medium text-zinc-400">Título</span>
          <input
            value={draft.title}
            onChange={(e) => set("title", e.target.value)}
            maxLength={120}
            className={cn(field, errors.title && draft.title && "border-red-500")}
          />
        </label>
        <label className="space-y-1.5">
          <span className="text-xs font-medium text-zinc-400">Tipo</span>
          <select value={draft.type} onChange={(e) => set("type", e.target.value as CatalogType)} className={field}>
            {CATALOG_TYPES.map((t) => (
              <option key={t} value={t}>
                {CATALOG_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1.5">
          <span className="text-xs font-medium text-zinc-400">Slug (opcional)</span>
          <input
            value={draft.slug}
            onChange={(e) => set("slug", e.target.value)}
            placeholder="gerado pelo título"
            maxLength={80}
            className={field}
          />
        </label>
        <label className="space-y-1.5 sm:col-span-2">
          <span className="text-xs font-medium text-zinc-400">Subtítulo</span>
          <input
            value={draft.subtitle}
            onChange={(e) => set("subtitle", e.target.value)}
            maxLength={160}
            className={field}
          />
        </label>
        <label className="space-y-1.5 sm:col-span-2">
          <span className="text-xs font-medium text-zinc-400">
            Descrição (uma linha por benefício vira lista no card)
          </span>
          <textarea
            value={draft.description}
            onChange={(e) => set("description", e.target.value)}
            rows={5}
            maxLength={4000}
            className={cn(field, errors.description && draft.description && "border-red-500")}
          />
        </label>
        <label className="space-y-1.5">
          <span className="text-xs font-medium text-zinc-400">Preço (R$, 0 = grátis)</span>
          <input
            inputMode="decimal"
            value={draft.price}
            onChange={(e) => set("price", e.target.value)}
            placeholder="47,00"
            className={cn(field, "tabular-nums", errors.price && "border-red-500")}
          />
        </label>
        <label className="space-y-1.5">
          <span className="text-xs font-medium text-zinc-400">Link de compra / acesso</span>
          <input
            value={draft.checkoutUrl}
            onChange={(e) => set("checkoutUrl", e.target.value)}
            placeholder="https://..."
            className={cn(field, errors.checkoutUrl && "border-red-500")}
          />
        </label>
        <label className="space-y-1.5 sm:col-span-2">
          <span className="text-xs font-medium text-zinc-400">URL da capa</span>
          <input
            value={draft.coverUrl}
            onChange={(e) => set("coverUrl", e.target.value)}
            placeholder="https://..."
            className={cn(field, errors.coverUrl && "border-red-500")}
          />
        </label>
        <label className="flex items-center gap-2 text-sm text-zinc-300">
          <input
            type="checkbox"
            checked={draft.includedInPaidPlan}
            onChange={(e) => set("includedInPaidPlan", e.target.checked)}
            className="h-4 w-4 accent-emerald-500"
          />
          Incluso no plano pago
        </label>
        <label className="flex items-center gap-2 text-sm text-zinc-300">
          <input
            type="checkbox"
            checked={draft.isPublished}
            onChange={(e) => set("isPublished", e.target.checked)}
            className="h-4 w-4 accent-emerald-500"
          />
          Publicado na vitrine
        </label>
      </div>
    </Modal>
  );
}
