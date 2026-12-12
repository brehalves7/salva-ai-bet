import prisma from "@/lib/prisma";
import { computeBankrollMetrics, computeTipsterAudit, type AuditVerdict } from "@/lib/metrics";
import { getUserBets, listBankrolls, toBankrollView } from "@/lib/queries/bets";
import { avulsoInPlay } from "@/lib/avulso";
import { formatBRL, formatOdd, formatPercent, formatUnits } from "@/lib/utils";
import { extractLinkCode } from "@/lib/n8n/identity";
import { findBankrollByName } from "@/lib/n8n/tipster";

/**
 * Comandos rápidos de consulta pelo WhatsApp/Telegram (Etapa 4).
 * Respostas em texto puro com *negrito*, que funciona nos dois apps.
 */

export type ChatCommand =
  | { name: "HELP" }
  | { name: "LINK"; code: string | null }
  | { name: "SUMMARY"; period: SummaryPeriod }
  | { name: "BALANCE" }
  | { name: "PENDING" }
  | { name: "ROI"; query: string | null }
  | { name: "TIPSTERS" };

export type SummaryPeriod = "HOJE" | "ONTEM" | "SEMANA" | "MES" | "GERAL";

const MAX_COMMAND_LENGTH = 80;

/** Minúsculas, sem acento, sem "/" inicial nem "@NomeDoBot" do Telegram. */
function normalizeCommandText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/^\//, "")
    .replace(/^(\S+)@\S+/, "$1")
    .replace(/[!?.,;:]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parsePeriod(rest: string): SummaryPeriod | null {
  const r = rest.replace(/^(de |da |do |dessa |desta |deste |desse |esta |este )/, "").trim();
  if (!r || r === "hoje" || r === "dia" || r === "do dia") return "HOJE";
  if (r === "ontem") return "ONTEM";
  if (["semana", "7 dias", "7d", "semanal"].includes(r)) return "SEMANA";
  if (["mes", "mensal", "30 dias", "30d"].includes(r)) return "MES";
  if (["geral", "total", "tudo"].includes(r)) return "GERAL";
  return null;
}

/** Reconhece um comando. Mensagens longas ou sem palavra-chave voltam null (podem ser bilhete). */
export function parseCommand(rawText?: string | null): ChatCommand | null {
  if (!rawText) return null;
  const text = normalizeCommandText(rawText);
  if (!text || text.length > MAX_COMMAND_LENGTH) return null;

  const [first, ...restParts] = text.split(" ");
  const rest = restParts.join(" ").trim();

  if (["ajuda", "help", "menu", "comandos", "start", "oi", "ola", "inicio"].includes(first) && rest.length <= 20) {
    return { name: "HELP" };
  }
  if (["vincular", "link", "conectar", "codigo"].includes(first) || /^sab-[a-z0-9]{4}$/.test(text)) {
    return { name: "LINK", code: extractLinkCode(rawText) };
  }
  if (first === "resumo" || first === "relatorio") {
    const period = parsePeriod(rest);
    return period ? { name: "SUMMARY", period } : null;
  }
  if (["saldo", "banca", "bancas"].includes(first) && rest.length <= 20) return { name: "BALANCE" };
  if (["pendentes", "pendente", "abertas", "abertos"].includes(first) || text === "em aberto") {
    return { name: "PENDING" };
  }
  if (first === "tipsters" && !rest) return { name: "TIPSTERS" };
  if (first === "roi" || first === "tipster") {
    const query = rest.replace(/^(do |da |de )?(tipster |banca )?/, "").trim();
    if (!query) return first === "tipster" ? { name: "TIPSTERS" } : { name: "ROI", query: null };
    return { name: "ROI", query };
  }
  return null;
}

// ─── Texto de ajuda ───────────────────────────────────────────────────────────

const appUrl = () => process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "";

export function helpReply(): string {
  return [
    "*🤖 Salva Aí Bet*",
    "Mande o bilhete por texto, print ou áudio que eu registro na sua banca.",
    "Para salvar na banca de um tipster, cite o nome dele na mensagem.",
    "",
    "*Comandos*",
    "• *resumo hoje* (ou ontem, semana, mes, geral)",
    "• *saldo*: saldo de cada banca",
    "• *pendentes*: bilhetes em aberto",
    "• *roi tipster Nome*: desempenho de um tipster",
    "• *tipsters*: ranking das bancas de tipster",
    "• *vincular SAB-XXXX*: conecta este número à sua conta",
    appUrl() ? `\nPainel: ${appUrl()}/dashboard` : "",
  ]
    .join("\n")
    .trim();
}

// ─── Execução ─────────────────────────────────────────────────────────────────

const BRT_OFFSET = "-03:00"; // Brasília sem horário de verão desde 2019.
const DAY_MS = 86_400_000;

function todayStartBrt(): number {
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return Date.parse(`${ymd}T00:00:00${BRT_OFFSET}`);
}

export function periodRange(period: SummaryPeriod): { from: Date | null; to: Date; label: string } {
  const today = todayStartBrt();
  const now = new Date();
  switch (period) {
    case "HOJE":
      return { from: new Date(today), to: now, label: "hoje" };
    case "ONTEM":
      return { from: new Date(today - DAY_MS), to: new Date(today), label: "ontem" };
    case "SEMANA":
      return { from: new Date(today - 6 * DAY_MS), to: now, label: "últimos 7 dias" };
    case "MES": {
      const ym = new Date(today + 12 * 3_600_000).toISOString().slice(0, 7);
      return { from: new Date(`${ym}-01T00:00:00${BRT_OFFSET}`), to: now, label: "este mês" };
    }
    case "GERAL":
      return { from: null, to: now, label: "desde o início" };
  }
}

async function summaryReply(userId: string, period: SummaryPeriod): Promise<string> {
  const { from, to, label } = periodRange(period);
  const inRange = from ? { gte: from, lt: to } : { lt: to };

  const [created, settled, pending] = await Promise.all([
    prisma.bet.count({ where: { userId, createdAt: inRange } }),
    prisma.bet.findMany({
      where: { userId, status: { not: "PENDING" }, settledAt: inRange },
      select: { stake: true, profit: true, status: true },
    }),
    prisma.bet.aggregate({
      where: { userId, status: "PENDING" },
      _count: true,
      _sum: { stake: true },
    }),
  ]);

  let profit = 0;
  let staked = 0;
  let greens = 0;
  let reds = 0;
  let voids = 0;
  for (const bet of settled) {
    const p = Number(bet.profit);
    profit += p;
    if (bet.status === "VOID") {
      voids += 1;
      continue;
    }
    staked += Number(bet.stake);
    if (p > 0) greens += 1;
    else reds += 1;
  }
  const roi = staked > 0 ? (profit / staked) * 100 : 0;
  const winrate = greens + reds > 0 ? (greens / (greens + reds)) * 100 : 0;
  const icon = profit > 0 ? "🟢" : profit < 0 ? "🔴" : "⚪";

  const lines = [`*📊 Resumo (${label})*`, `Bilhetes registrados: ${created}`];
  if (settled.length === 0) {
    lines.push("Nenhum bilhete liquidado no período.");
  } else {
    lines.push(
      `Liquidados: ${settled.length} (${greens} green · ${reds} red${voids ? ` · ${voids} void` : ""})`,
      `${icon} Lucro: *${formatBRL(profit, { showSign: true })}*`,
      `ROI: ${formatPercent(roi)} · Winrate: ${formatPercent(winrate)}`
    );
  }
  lines.push(
    `⏳ Pendentes agora: ${pending._count} (${formatBRL(Number(pending._sum.stake ?? 0))} em jogo)`
  );
  return lines.join("\n");
}

async function loadBankrollsWithBets(userId: string) {
  const [bankrolls, bets] = await Promise.all([
    prisma.bankroll.findMany({
      where: { userId },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    }),
    getUserBets(userId),
  ]);
  return { bankrolls, bets };
}

async function balanceReply(userId: string): Promise<string> {
  const [bankrolls, bets] = await Promise.all([listBankrolls(userId), getUserBets(userId)]);
  if (bankrolls.length === 0) return "Você ainda não tem banca. Crie uma no painel.";

  const lines = ["*💰 Suas bancas*"];
  for (const b of bankrolls) {
    const m = computeBankrollMetrics(b, bets.filter((bet) => bet.bankrollId === b.id));
    const inPlay = b.avulso ? avulsoInPlay(b.avulso) : m.pendingStake;
    lines.push(
      `• *${b.name}*${b.tipsterName ? ` (${b.tipsterName})` : ""}: ${formatBRL(m.currentBalance)}` +
        (inPlay > 0 ? ` · em jogo ${formatBRL(inPlay)}` : "") +
        (b.avulso && inPlay > 0 ? ` · livre ${formatBRL(b.avulso.available)}` : "") +
        ` · ROI ${formatPercent(m.roi)}`
    );
  }
  return lines.join("\n");
}

async function pendingReply(userId: string): Promise<string> {
  const bets = await prisma.bet.findMany({
    where: { userId, status: "PENDING" },
    orderBy: { createdAt: "desc" },
    take: 6,
    include: { selections: { orderBy: { id: "asc" }, take: 1 }, bankroll: { select: { name: true } } },
  });
  const total = await prisma.bet.aggregate({
    where: { userId, status: "PENDING" },
    _count: true,
    _sum: { stake: true },
  });
  if (total._count === 0) return "✅ Nenhum bilhete pendente.";

  const lines = [
    `*⏳ ${total._count} pendente${total._count > 1 ? "s" : ""}* (${formatBRL(Number(total._sum.stake ?? 0))} em jogo)`,
  ];
  bets.slice(0, 5).forEach((bet, i) => {
    const first = bet.selections[0];
    const legs = first ? `${first.matchName}: ${first.market}` : "Sem seleções";
    lines.push(
      `${i + 1}. ${formatOdd(Number(bet.totalOdd))} · ${formatBRL(Number(bet.stake))} · ${legs}` +
        (bet.bankroll.name !== "Banca Principal" ? ` [${bet.bankroll.name}]` : "")
    );
  });
  if (total._count > 5) lines.push(`… e mais ${total._count - 5} no painel.`);
  return lines.join("\n");
}

const VERDICT_LABEL: Record<AuditVerdict, string> = {
  VALE: "✅ Está pagando",
  EMPATA: "➖ Empatando",
  NAO_VALE: "❌ Não está pagando",
  POUCOS_DADOS: "⚠️ Poucos dados (menos de 10 bilhetes liquidados)",
};

async function roiReply(userId: string, query: string | null): Promise<string> {
  const { bankrolls, bets } = await loadBankrollsWithBets(userId);

  if (!query) {
    const views = bankrolls.map(toBankrollView);
    const all = views.length
      ? computeBankrollMetrics(
          { ...views[0], initialBalance: views.reduce((a, b) => a + b.initialBalance, 0) },
          bets
        )
      : null;
    if (!all) return "Você ainda não tem banca. Crie uma no painel.";
    return [
      "*📈 ROI geral (todas as bancas)*",
      `ROI: *${formatPercent(all.roi)}* · Lucro: ${formatBRL(all.totalProfit, { showSign: true })}`,
      `Bilhetes liquidados: ${all.settledCount} · Winrate: ${formatPercent(all.ticketHitRate)}`,
      "Dica: *roi tipster Nome* mostra um tipster específico.",
    ].join("\n");
  }

  const bankroll = findBankrollByName(bankrolls, query);
  if (!bankroll) {
    const tipsters = bankrolls.filter((b) => b.type === "TIPSTER").map((b) => b.tipsterName || b.name);
    return [
      `Não achei banca ou tipster com "${query}".`,
      tipsters.length ? `Tipsters cadastrados: ${tipsters.join(", ")}.` : "Cadastre a banca do tipster no painel (Bancas → Nova banca → Tipster).",
    ].join("\n");
  }

  const view = (await listBankrolls(userId)).find((b) => b.id === bankroll.id) ?? toBankrollView(bankroll);
  const a = computeTipsterAudit(view, bets.filter((b) => b.bankrollId === bankroll.id));
  const title = bankroll.tipsterName ? `Tipster ${bankroll.tipsterName} (${bankroll.name})` : bankroll.name;
  const lines = [
    `*📊 ${title}*`,
    `Liquidados: ${a.ticketTotal} · Winrate: ${formatPercent(a.ticketHitRate)} · Pendentes: ${a.pendingCount}`,
    `ROI: *${formatPercent(a.roi)}* · Lucro: ${formatBRL(a.totalProfit, { showSign: true })}${view.avulso ? "" : ` (${formatUnits(a.totalUnitsProfit, { showSign: true })})`}`,
  ];
  if (a.subscriptionTotal > 0) {
    lines.push(
      `VIP: ${formatBRL(view.subscriptionCost)} × ${a.months} ${a.months > 1 ? "meses" : "mês"} → líquido ${formatBRL(a.netProfit, { showSign: true })}`
    );
  }
  lines.push(`Maior sequência de RED: ${a.longestRedStreak}`, VERDICT_LABEL[a.verdict]);
  return lines.join("\n");
}

async function tipstersReply(userId: string): Promise<string> {
  const { bankrolls, bets } = await loadBankrollsWithBets(userId);
  const tipsters = bankrolls.filter((b) => b.type === "TIPSTER");
  if (tipsters.length === 0) {
    return "Você ainda não tem bancas de tipster. Crie no painel (Bancas → Nova banca → Tipster) e cite o nome do tipster ao mandar o bilhete.";
  }
  const rows = tipsters
    .map((b) => {
      const a = computeTipsterAudit(toBankrollView(b), bets.filter((bet) => bet.bankrollId === b.id));
      return { name: b.tipsterName || b.name, a };
    })
    .sort((x, y) => y.a.netProfit - x.a.netProfit);

  return [
    "*🏆 Tipsters (lucro líquido)*",
    ...rows.map(
      (r, i) =>
        `${i + 1}. *${r.name}*: ${formatBRL(r.a.netProfit, { showSign: true })} · ROI ${formatPercent(r.a.roi)} · ${r.a.ticketTotal} bilhetes`
    ),
  ].join("\n");
}

export async function runCommand(userId: string, command: ChatCommand): Promise<string> {
  switch (command.name) {
    case "HELP":
      return helpReply();
    case "SUMMARY":
      return summaryReply(userId, command.period);
    case "BALANCE":
      return balanceReply(userId);
    case "PENDING":
      return pendingReply(userId);
    case "ROI":
      return roiReply(userId, command.query);
    case "TIPSTERS":
      return tipstersReply(userId);
    case "LINK":
      // Tratado na rota (precisa do remetente).
      return helpReply();
  }
}
