import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import {
  BET_IMAGE_MAX_BYTES,
  BET_IMAGE_TYPES,
  type BetImageType,
  type ExtractedBetDraft,
  type ExtractedLeg,
  type NbaStat,
} from "@/lib/bet-image-types";

/**
 * Leitura de bilhete por imagem/print (Futebol e NBA) com IA.
 *
 * Provedores (mesmo schema de saída e mesmo rascunho):
 * - Gemini (`GEMINI_API_KEY`, Google AI Studio): início gratuito/econômico, padrão.
 * - Claude (`ANTHROPIC_API_KEY`): opção paga para escalar.
 * `BET_IMAGE_PROVIDER` ("gemini" | "anthropic") escolhe o primeiro; se ele
 * falhar ou bater limite e o outro tiver chave, o outro tenta. Sem nenhuma
 * chave a rota responde 503 e o painel segue no manual.
 *
 * A IA só extrai: o resultado volta como rascunho para o formulário de
 * revisão, e o usuário confirma antes de gravar (POST /api/bets).
 *
 * Metadados de NBA (estatística, direção, linha) não ganham colunas novas:
 * viram `sport: "Basquete"`, `playerName`, `marketCategory: JOGADORES`,
 * `market` descritivo ("Pontos: Mais de 24.5") e `lineValue`.
 */

const DEFAULT_ANTHROPIC_MODEL = "claude-opus-5-5";
/** Modelo atual com nível gratuito na API do Gemini (o 2.5 Flash está sendo redirecionado). */
const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

type Provider = "gemini" | "anthropic";

const hasKey = (name: string) => Boolean(process.env[name]?.trim());

/** Provedores com chave, na ordem de tentativa. */
function providerOrder(): Provider[] {
  const available: Provider[] = [];
  if (hasKey("GEMINI_API_KEY")) available.push("gemini");
  if (hasKey("ANTHROPIC_API_KEY")) available.push("anthropic");
  const preferred = process.env.BET_IMAGE_PROVIDER?.trim().toLowerCase();
  return preferred === "anthropic" || preferred === "claude" ? available.reverse() : available;
}

export function isBetImageAiConfigured(): boolean {
  return providerOrder().length > 0;
}

export class BetImageError extends Error {
  constructor(
    message: string,
    public status = 400,
    public code = "INVALID_IMAGE"
  ) {
    super(message);
  }
}

export function assertImageFile(file: unknown): asserts file is File {
  if (!(file instanceof File) || file.size === 0) {
    throw new BetImageError("Envie a imagem do bilhete no campo `file`.");
  }
  if (!BET_IMAGE_TYPES.includes(file.type as BetImageType)) {
    throw new BetImageError("Formato não suportado. Use PNG, JPG, WEBP ou GIF.", 415);
  }
  if (file.size > BET_IMAGE_MAX_BYTES) {
    throw new BetImageError("Imagem muito grande (máx. 5 MB). Recorte o print e tente de novo.", 413);
  }
}

// ─── Schema da resposta da IA (structured outputs) ─────────────────────────────

const legSchema = z.object({
  sport: z.enum(["FOOTBALL", "NBA", "OTHER"]),
  league: z.string().nullable(),
  matchName: z.string(),
  homeTeam: z.string().nullable(),
  awayTeam: z.string().nullable(),
  teamName: z.string().nullable(),
  playerName: z.string().nullable(),
  marketCategory: z.enum(["RESULTADO", "GOLS", "ESCANTEIOS", "CARTOES", "JOGADORES", "HANDICAP", "OUTROS"]),
  market: z.string(),
  nbaStat: z
    .enum(["POINTS", "REBOUNDS", "ASSISTS", "THREES", "PRA", "PTS_REB", "PTS_AST", "REB_AST", "STEALS", "BLOCKS", "OTHER"])
    .nullable(),
  direction: z.enum(["OVER", "UNDER", "EXACT"]).nullable(),
  line: z.number().nullable(),
  odd: z.number().nullable(),
  status: z.enum(["PENDING", "GREEN", "RED", "VOID"]).nullable(),
});

const ticketSchema = z.object({
  isBetTicket: z.boolean(),
  bookmaker: z.string().nullable(),
  stake: z.number().nullable(),
  totalOdd: z.number().nullable(),
  isBetBuilder: z.boolean(),
  legs: z.array(legSchema),
  warnings: z.array(z.string()),
});

type AiTicket = z.infer<typeof ticketSchema>;

const SYSTEM_PROMPT = `Você lê prints de bilhetes de casas de aposta brasileiras (Bet365, Betano, Superbet, KTO, Sportingbet, Novibet, Estrela Bet etc.) e devolve os dados estruturados. Só extraia o que está visível; nunca invente valores. Campo ilegível ou ausente = null, e explique em "warnings" (frases curtas em português).

Regras:
- isBetTicket=false quando a imagem não for um bilhete/cupom de aposta (legs vazio).
- Uma perna (leg) por seleção do bilhete. Em NBA, cada linha de jogador é uma perna própria: "LeBron 25+ pontos, 8+ rebotes, 7+ assistências" no mesmo bilhete vira 3 pernas, com o mesmo jogador e jogo.
- stake = valor apostado em reais (número, ponto decimal: "R$ 1.234,50" -> 1234.5). totalOdd = odd total/combinada mostrada pela casa. Odds em decimal (1.85).
- isBetBuilder=true quando for "Criar Aposta" / "Bet Builder" / "Aposta Personalizada" / "SGP" (várias seleções do mesmo jogo com odd combinada).
- matchName no formato "Mandante x Visitante" quando os dois times aparecerem; homeTeam/awayTeam quando der para saber.
- sport: FOOTBALL para futebol, NBA para basquete NBA, OTHER para o resto.
- Futebol, marketCategory: vencedor/1X2/empate/dupla chance/empate anula -> RESULTADO (teamName = time escolhido; empate -> teamName null e market "Empate"); over/under de gols e ambas marcam -> GOLS; escanteios -> ESCANTEIOS; cartões -> CARTOES; handicap asiático/europeu -> HANDICAP; jogador marca/finalizações/chutes de jogador -> JOGADORES (playerName).
- NBA: props de jogador -> JOGADORES com playerName e nbaStat (POINTS pontos, REBOUNDS rebotes, ASSISTS assistências, THREES cestas de 3, PRA pontos+rebotes+assistências, PTS_REB, PTS_AST, REB_AST, STEALS roubos, BLOCKS tocos). Vencedor/moneyline -> RESULTADO; spread -> HANDICAP; total de pontos do jogo -> OUTROS com direction e line.
- direction: OVER para "mais de"/"over"/"+", UNDER para "menos de"/"under", EXACT para valor exato; line = número da linha (8.5, 24.5). "25+ pontos" = OVER com line 24.5.
- market = descrição curta em português como aparece no bilhete (ex.: "Mais de 1.5 gols", "Ambas marcam - Sim", "Pontos: Mais de 24.5").
- status: GREEN/RED/VOID só se o bilhete mostrar a perna liquidada; senão PENDING.`;

// ─── Conversão para o rascunho do formulário ───────────────────────────────────

const NBA_STAT_LABELS: Record<NbaStat, string> = {
  POINTS: "Pontos",
  REBOUNDS: "Rebotes",
  ASSISTS: "Assistências",
  THREES: "Cestas de 3",
  PRA: "Pts + Reb + Ast",
  PTS_REB: "Pts + Reb",
  PTS_AST: "Pts + Ast",
  REB_AST: "Reb + Ast",
  STEALS: "Roubos",
  BLOCKS: "Tocos",
  OTHER: "Estatística",
};

const DIRECTION_LABELS = { OVER: "Mais de", UNDER: "Menos de", EXACT: "Exatamente" } as const;

const SPORT_LABELS = { FOOTBALL: "Futebol", NBA: "Basquete", OTHER: "Outro" } as const;

const clean = (v: string | null | undefined, max = 120) => {
  const t = v?.replace(/\s+/g, " ").trim().slice(0, max);
  return t ? t : null;
};

const positive = (v: number | null | undefined, min = 0) =>
  typeof v === "number" && Number.isFinite(v) && v > min ? Math.round(v * 100) / 100 : null;

function toLeg(raw: AiTicket["legs"][number]): ExtractedLeg {
  const nbaStat = raw.sport === "NBA" && raw.nbaStat ? raw.nbaStat : null;
  const line = typeof raw.line === "number" && Number.isFinite(raw.line) ? raw.line : null;
  const playerName = clean(raw.playerName, 80);
  let market = clean(raw.market, 120) ?? "";

  // NBA: mercado padronizado "Pontos: Mais de 24.5" para o Raio-X agrupar por estatística.
  if (nbaStat && playerName) {
    const dir = raw.direction ? DIRECTION_LABELS[raw.direction] : null;
    market = [NBA_STAT_LABELS[nbaStat] + ":", dir, line !== null ? String(line) : null]
      .filter(Boolean)
      .join(" ")
      .replace(/:$/, "");
  }

  const homeTeam = clean(raw.homeTeam, 80);
  const awayTeam = clean(raw.awayTeam, 80);
  const matchName =
    clean(raw.matchName, 120) ?? (homeTeam && awayTeam ? `${homeTeam} x ${awayTeam}` : "");

  return {
    sport: raw.sport,
    sportLabel: SPORT_LABELS[raw.sport],
    league: clean(raw.league, 80),
    matchName,
    homeTeam,
    awayTeam,
    teamName: playerName ? null : clean(raw.teamName, 80),
    playerName,
    marketCategory: playerName && raw.marketCategory !== "JOGADORES" && nbaStat ? "JOGADORES" : raw.marketCategory,
    market,
    nbaStat,
    direction: raw.direction,
    line,
    odd: typeof raw.odd === "number" && Number.isFinite(raw.odd) && raw.odd >= 1 ? Math.round(raw.odd * 100) / 100 : null,
    status: raw.status ?? "PENDING",
  };
}

function toDraft(ticket: AiTicket): ExtractedBetDraft {
  const legs = ticket.legs.slice(0, 30).map(toLeg);
  const warnings = ticket.warnings.map((w) => w.trim()).filter(Boolean).slice(0, 8);

  const missing: string[] = [];
  const stake = positive(ticket.stake);
  const totalOdd = positive(ticket.totalOdd, 1);
  if (stake === null) missing.push("valor apostado");
  if (totalOdd === null && legs.some((l) => l.odd === null)) missing.push("odd");
  if (legs.some((l) => !l.matchName)) missing.push("jogo de alguma seleção");

  return {
    isBetTicket: ticket.isBetTicket && legs.length > 0,
    bookmaker: clean(ticket.bookmaker, 60),
    stake,
    totalOdd,
    isBetBuilder: ticket.isBetBuilder && legs.length >= 2,
    legs,
    warnings,
    missing,
    partial: missing.length > 0 || warnings.length > 0,
  };
}

// ─── Chamada à IA ──────────────────────────────────────────────────────────────

const unavailable = () =>
  new BetImageError("Leitura automática indisponível no momento. Preencha a aposta manualmente.", 503, "AI_UNAVAILABLE");
const unreadable = () =>
  new BetImageError("Não consegui ler esta imagem. Tente outro print ou preencha manualmente.", 422, "AI_UNREADABLE");
const busy = () =>
  new BetImageError("Limite da leitura automática atingido. Tente de novo em instantes ou preencha manualmente.", 429, "AI_BUSY");
const failed = () =>
  new BetImageError("A leitura automática falhou. Tente de novo ou preencha manualmente.", 502, "AI_FAILED");

/**
 * Tempo total das tentativas. Fica abaixo do `maxDuration` (60s) da rota e é
 * dividido entre os provedores: um travado não pode consumir a vez do outro.
 */
const TOTAL_TIMEOUT_MS = 55_000;

let anthropicClient: Anthropic | null = null;
const getAnthropic = () => (anthropicClient ??= new Anthropic({ maxRetries: 0 }));

async function extractWithClaude(data: string, mediaType: BetImageType, timeout: number): Promise<AiTicket> {
  let response;
  try {
    response = await getAnthropic().messages.parse({
      model: process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_ANTHROPIC_MODEL,
      max_tokens: 8000,
      system: SYSTEM_PROMPT,
      output_config: { effort: "medium", format: zodOutputFormat(ticketSchema) },
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: mediaType, data } },
            { type: "text", text: "Extraia o bilhete desta imagem." },
          ],
        },
      ],
    }, { timeout });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
      console.error("[bet-image] Chave do Claude inválida:", error.message);
      throw unavailable();
    }
    if (error instanceof Anthropic.RateLimitError) throw busy();
    if (error instanceof Anthropic.BadRequestError) {
      console.error("[bet-image] Claude recusou a requisição:", error.message);
      // 400 também cobre saldo insuficiente e parâmetro inválido: só imagem ruim encerra a fila.
      throw /image/i.test(error.message) ? unreadable() : failed();
    }
    if (error instanceof Anthropic.APIError) console.error(`[bet-image] Erro do Claude ${error.status}:`, error.message);
    else console.error("[bet-image] Falha na leitura (Claude):", error);
    throw failed();
  }
  if (response.stop_reason === "refusal" || !response.parsed_output) throw unreadable();
  return response.parsed_output;
}

// Gemini: REST generateContent com JSON mode + responseSchema (subconjunto OpenAPI).
const str = { type: "STRING" } as const;
const nStr = { type: "STRING", nullable: true } as const;
const nNum = { type: "NUMBER", nullable: true } as const;
const enumOf = (values: readonly string[], nullable = false) => ({ type: "STRING", enum: [...values], nullable });

const GEMINI_SCHEMA = {
  type: "OBJECT",
  properties: {
    isBetTicket: { type: "BOOLEAN" },
    bookmaker: nStr,
    stake: nNum,
    totalOdd: nNum,
    isBetBuilder: { type: "BOOLEAN" },
    legs: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          sport: enumOf(legSchema.shape.sport.options),
          league: nStr,
          matchName: str,
          homeTeam: nStr,
          awayTeam: nStr,
          teamName: nStr,
          playerName: nStr,
          marketCategory: enumOf(legSchema.shape.marketCategory.options),
          market: str,
          nbaStat: enumOf(legSchema.shape.nbaStat.unwrap().options, true),
          direction: enumOf(legSchema.shape.direction.unwrap().options, true),
          line: nNum,
          odd: nNum,
          status: enumOf(legSchema.shape.status.unwrap().options, true),
        },
        required: Object.keys(legSchema.shape),
      },
    },
    warnings: { type: "ARRAY", items: str },
  },
  required: Object.keys(ticketSchema.shape),
};

async function extractWithGemini(data: string, mediaType: BetImageType, timeout: number): Promise<AiTicket> {
  const model = encodeURIComponent(process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL);
  let res: Response;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": process.env.GEMINI_API_KEY!.trim(),
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [
          {
            role: "user",
            parts: [
              { inlineData: { mimeType: mediaType, data } },
              { text: "Extraia o bilhete desta imagem." },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: GEMINI_SCHEMA,
          temperature: 0,
          maxOutputTokens: 8192,
        },
      }),
      signal: AbortSignal.timeout(timeout),
    });
  } catch (error) {
    console.error("[bet-image] Falha de rede (Gemini):", error);
    throw failed();
  }

  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    console.error(`[bet-image] Erro do Gemini ${res.status}:`, detail);
    if (res.status === 429) throw busy();
    if (res.status === 401 || res.status === 403) throw unavailable();
    // 400 com chave inválida também cai aqui ("API key not valid").
    if (res.status === 400 && /api key/i.test(detail)) throw unavailable();
    if (res.status === 404) throw unavailable(); // GEMINI_MODEL inexistente/descontinuado
    // Só imagem recusada é "ilegível"; os outros 400 (região, parâmetro) passam a vez ao outro provedor.
    if (res.status === 400 && /image/i.test(detail)) throw unreadable();
    throw failed();
  }

  // Corpo cortado ou tempo esgotado no meio da resposta é falha do provedor, não da imagem.
  const body = (await res.json().catch(() => {
    throw failed();
  })) as {
    candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
    promptFeedback?: { blockReason?: string };
  } | null;
  const candidate = body?.candidates?.[0];
  const text = candidate?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  if (!text || body?.promptFeedback?.blockReason) throw unreadable();

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    console.error("[bet-image] Gemini devolveu JSON inválido (finishReason:", candidate?.finishReason, ")");
    throw failed();
  }
  const parsed = ticketSchema.safeParse(json);
  if (!parsed.success) {
    console.error("[bet-image] JSON do Gemini fora do schema:", parsed.error.issues[0]);
    throw failed();
  }
  return parsed.data;
}

export async function extractBetFromImage(file: File): Promise<ExtractedBetDraft> {
  const order = providerOrder();
  if (order.length === 0) throw unavailable();

  const data = Buffer.from(await file.arrayBuffer()).toString("base64");
  const mediaType = file.type as BetImageType;

  const deadline = Date.now() + TOTAL_TIMEOUT_MS;
  let lastError: BetImageError = unavailable();
  for (const [i, provider] of order.entries()) {
    const timeout = Math.max(1_000, Math.floor((deadline - Date.now()) / (order.length - i)));
    try {
      const ticket =
        provider === "gemini"
          ? await extractWithGemini(data, mediaType, timeout)
          : await extractWithClaude(data, mediaType, timeout);
      return toDraft(ticket);
    } catch (error) {
      if (!(error instanceof BetImageError)) throw error;
      lastError = error;
      // Imagem ilegível não melhora trocando de provedor; limite, chave ou falha sim.
      if (error.code === "AI_UNREADABLE") break;
    }
  }
  throw lastError;
}
