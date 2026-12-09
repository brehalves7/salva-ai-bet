import { z } from "zod";
import type { BetSource, MediaType } from "@prisma/client";
import { MARKET_CATEGORIES } from "@/lib/bets";

/**
 * Contrato do POST /api/webhooks/n8n/bet-ingest (Etapa 4).
 * Documentação completa e exemplos em docs/N8N_WORKFLOW.md.
 *
 * A IA do n8n costuma devolver números como texto ("8,5", "R$ 50") e categorias
 * em minúsculas; tudo é tolerado aqui para o n8n não precisar de tratamento extra.
 */

/** "1,85" | "1.234,50" | "R$ 50" | 2.1 → number. Vazio/inválido → undefined. */
function toNumberish(value: unknown): unknown {
  if (typeof value === "number") return value;
  if (typeof value !== "string") return value ?? undefined;
  const cleaned = value.replace(/[^\d.,-]/g, "");
  if (!cleaned) return undefined;
  const normalized = cleaned.includes(",")
    ? cleaned.replace(/\./g, "").replace(",", ".")
    : cleaned;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : value;
}

const num = () => z.preprocess(toNumberish, z.number({ error: "Valor numérico inválido." }));
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

const categorySchema = z.preprocess(
  (v) => (typeof v === "string" ? v.trim().toUpperCase().replace("CARTÕES", "CARTOES") : v),
  z.string().transform((v) =>
    (MARKET_CATEGORIES as readonly string[]).includes(v) ? v : "OUTROS"
  )
);

export const incomingSelectionSchema = z.object({
  sport: optText(40),
  league: optText(80),
  matchName: z.string().trim().max(160).nullish(),
  homeTeam: optText(80),
  awayTeam: optText(80),
  teamName: optText(80),
  playerName: optText(80),
  marketCategory: categorySchema.optional(),
  market: z.string().trim().max(160).nullish(),
  lineValue: num().nullish(),
  odd: num().nullish(),
});

export type IncomingSelection = z.infer<typeof incomingSelectionSchema>;

export const incomingBetSchema = z.object({
  /** Valor apostado em R$. */
  stake: num().nullish(),
  /** Alternativa ao stake: unidades (ex.: tipster "2u"). Convertido por unitValue da banca. */
  stakeUnits: num().nullish(),
  totalOdd: num().nullish(),
  bookmaker: optText(60),
  isBetBuilder: z.boolean().optional().default(false),
  receiptUrl: optText(500),
  /** Tipster citado na mensagem, quando a IA identificar. */
  tipsterName: optText(60),
  /** Nome da banca citado na mensagem ("banca VIP do João"). */
  bankrollName: optText(60),
  /** 0..1: confiança da IA na leitura. Abaixo de 0,6 o bilhete não é gravado. */
  confidence: num().nullish(),
  /** true = gravar mesmo que pareça repetido (o usuário confirmou). */
  allowDuplicate: z.boolean().optional().default(false),
  selections: z.array(incomingSelectionSchema).max(30, "Máximo de 30 seleções por bilhete.").default([]),
});

export type IncomingBet = z.infer<typeof incomingBetSchema>;

export const ingestSchema = z.object({
  externalMessageId: z.string().trim().min(1).max(200),
  channel: z.enum(["WHATSAPP", "TELEGRAM"]),
  sender: z.object({
    phone: z.string().trim().max(60).nullish(),
    telegramId: z.union([z.string(), z.number()]).nullish(),
    name: optText(120),
    /** Nome do canal/contato de onde a mensagem foi encaminhada (ajuda a achar o tipster). */
    forwardedFrom: optText(120),
  }),
  mediaType: z.enum(["TEXT", "IMAGE", "AUDIO"]).default("TEXT"),
  /** Texto da mensagem, legenda do print ou transcrição do áudio. */
  text: z.string().max(4000).nullish(),
  /** Classificação da IA. Sem ela, o servidor decide pelo texto e pelo `bet`. */
  intent: z.enum(["BET", "COMMAND", "OTHER"]).optional(),
  bet: incomingBetSchema.nullish(),
});

export type IngestPayload = z.infer<typeof ingestSchema>;

/**
 * Formato antigo (PR #1): `identifier`, `stake`, `totalOdd`, `selections` na raiz.
 * Convertido para o contrato novo para fluxos já existentes continuarem funcionando.
 */
export function upgradeLegacyPayload(body: Record<string, unknown>): {
  payload: Record<string, unknown>;
  legacyIdentifier: string | null;
} {
  if (!("identifier" in body) || "sender" in body) {
    return { payload: body, legacyIdentifier: null };
  }
  const identifier = String(body.identifier ?? "").trim();
  const channel: BetSource = body.source === "TELEGRAM" ? "TELEGRAM" : "WHATSAPP";
  const mediaType: MediaType =
    body.mediaType === "IMAGE" || body.mediaType === "AUDIO" ? body.mediaType : "TEXT";

  return {
    legacyIdentifier: identifier || null,
    payload: {
      externalMessageId:
        typeof body.externalMessageId === "string" && body.externalMessageId
          ? body.externalMessageId
          : `legacy:${identifier}:${Date.now()}`,
      channel,
      sender: channel === "TELEGRAM" ? { telegramId: identifier } : { phone: identifier },
      mediaType,
      intent: "BET",
      bet: {
        stake: body.stake,
        totalOdd: body.totalOdd,
        bookmaker: body.bookmaker,
        isBetBuilder: Boolean(body.isBetBuilder),
        receiptUrl: body.receiptUrl,
        selections: body.selections,
      },
    },
  };
}
