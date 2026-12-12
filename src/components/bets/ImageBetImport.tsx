"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Camera, ImageUp, Loader2, PenLine, ScanText, X } from "lucide-react";
import { readApiError } from "@/lib/bet-ui";
import {
  BET_IMAGE_MAX_BYTES,
  BET_IMAGE_TYPES,
  type BetImageType,
  type ExtractedBetDraft,
} from "@/lib/bet-image-types";
import { cn } from "@/lib/utils";

type Availability = "checking" | "on" | "off";

/**
 * "Salvar por Imagem / Print": arrastar, escolher, tirar foto ou colar (Ctrl+V)
 * o print do bilhete. Envia para /api/bets/extract-image e devolve o rascunho
 * para o formulário de revisão. Sem IA configurada, avisa e libera o manual.
 */
export function ImageBetImport({
  onDraft,
  onManual,
  onFailed,
  large = false,
}: {
  onDraft: (draft: ExtractedBetDraft) => void;
  /** Some o cartão e segue no preenchimento manual. */
  onManual?: () => void;
  /** Leitura falhou (sem chave, limite, ilegível): quem chama abre o formulário manual. */
  onFailed?: (message: string) => void;
  large?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [availability, setAvailability] = useState<Availability>("checking");
  const [preview, setPreview] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/bets/extract-image")
      .then((r) => (r.ok ? r.json() : { available: false }))
      .then((d: { available?: boolean }) => !cancelled && setAvailability(d.available ? "on" : "off"))
      .catch(() => !cancelled && setAvailability("off"));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const read = useCallback(
    async (file: File) => {
      if (reading) return;
      setError(null);
      if (!BET_IMAGE_TYPES.includes(file.type as BetImageType)) {
        setError("Formato não suportado. Use PNG, JPG, WEBP ou GIF.");
        return;
      }
      if (file.size > BET_IMAGE_MAX_BYTES) {
        setError("Imagem muito grande (máx. 5 MB). Recorte o print e tente de novo.");
        return;
      }
      setPreview(URL.createObjectURL(file));
      setReading(true);
      try {
        const form = new FormData();
        form.append("file", file);
        const res = await fetch("/api/bets/extract-image", { method: "POST", body: form });
        if (!res.ok) {
          if (res.status === 503) setAvailability("off");
          const message = await readApiError(res, "Não consegui ler o print. Preencha manualmente.");
          setError(message);
          onFailed?.(message);
          return;
        }
        const { draft } = (await res.json()) as { draft: ExtractedBetDraft };
        if (!draft.isBetTicket) {
          const message = "Não encontrei um bilhete de aposta nesta imagem. Tente outro print ou preencha manualmente.";
          setError(message);
          onFailed?.(message);
          return;
        }
        onDraft(draft);
      } catch {
        const message = "Falha de conexão. Verifique a internet e tente novamente.";
        setError(message);
        onFailed?.(message);
      } finally {
        setReading(false);
      }
    },
    [onDraft, onFailed, reading]
  );

  // Ctrl+V / colar imagem em qualquer lugar do modal.
  useEffect(() => {
    if (availability !== "on") return;
    const onPaste = (e: ClipboardEvent) => {
      const item = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith("image/"));
      const file = item?.getAsFile();
      if (file) {
        e.preventDefault();
        void read(file);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [availability, read]);

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) void read(file);
  };

  if (availability === "off") {
    return (
      <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-300">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="flex-1">
          <p className="font-semibold">Leitura por imagem indisponível no momento.</p>
          <p className="mt-0.5 text-amber-300/80">
            {error ?? "Preencha a aposta manualmente abaixo; o print pode ser lido quando a leitura voltar."}
          </p>
        </div>
        {onManual && (
          <button
            type="button"
            onClick={onManual}
            className="shrink-0 rounded-lg border border-amber-500/30 px-2 py-1 font-semibold hover:bg-amber-500/10 cursor-pointer"
          >
            Preencher manualmente
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files?.[0];
          if (file) void read(file);
        }}
        className={cn(
          "flex flex-col items-center gap-3 rounded-xl border border-dashed text-center transition-colors",
          large ? "px-4 py-8" : "px-3 py-4 sm:flex-row sm:text-left",
          dragging ? "border-emerald-400 bg-emerald-500/10" : "border-emerald-500/30 bg-emerald-500/5"
        )}
      >
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={preview}
            alt="Print do bilhete"
            className={cn("rounded-lg border border-zinc-800 object-cover", large ? "h-40" : "h-16 w-16")}
          />
        ) : (
          <ScanText className={cn("text-emerald-400", large ? "h-10 w-10" : "h-7 w-7 shrink-0")} />
        )}
        <div className="flex-1">
          <p className="text-sm font-semibold text-zinc-100">
            {reading ? "Lendo o bilhete…" : "Salvar por Imagem / Print"}
          </p>
          <p className="mt-0.5 text-xs text-zinc-400">
            {reading
              ? "Identificando jogos, mercados, linhas de jogador, odds e valor apostado."
              : "Arraste, escolha ou cole (Ctrl+V) o print. Futebol e NBA (pontos, rebotes, assistências). Você revisa antes de salvar."}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            disabled={reading || availability === "checking"}
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
          >
            {reading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImageUp className="h-3.5 w-3.5" />}
            {reading ? "Lendo…" : "Enviar print"}
          </button>
          <button
            type="button"
            disabled={reading || availability === "checking"}
            onClick={() => cameraRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 px-3 py-2 text-xs font-semibold text-zinc-300 transition-colors hover:bg-zinc-800 disabled:opacity-60 cursor-pointer sm:hidden"
          >
            <Camera className="h-3.5 w-3.5" />
            Foto
          </button>
        </div>
        <input ref={inputRef} type="file" accept={BET_IMAGE_TYPES.join(",")} className="hidden" onChange={pick} />
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={pick} />
      </div>

      {error && (
        <p className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
          <X className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {error}
        </p>
      )}

      {onManual && (
        <button
          type="button"
          onClick={onManual}
          disabled={reading}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-200 disabled:opacity-50 cursor-pointer"
        >
          <PenLine className="h-3.5 w-3.5" />
          Preencher manualmente
        </button>
      )}
    </div>
  );
}
