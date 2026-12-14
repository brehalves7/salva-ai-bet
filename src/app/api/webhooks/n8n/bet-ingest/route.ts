import { NextRequest, NextResponse } from "next/server";
import { logServerError } from "@/lib/log";
import prisma from "@/lib/prisma";
import { accessDeniedMessage } from "@/lib/billing/access";
import { resolveAccess } from "@/lib/billing/server";
import { BetValidationError } from "@/lib/bets";
import { firstZodMessage } from "@/lib/bankrolls";
import { helpReply, parseCommand, runCommand } from "@/lib/n8n/commands";
import {
  extractLinkCode,
  findUserBySender,
  linkSenderToCode,
  normalizePhone,
  normalizeTelegramId,
  type BotUser,
  type SenderInfo,
} from "@/lib/n8n/identity";
import { ingestBet } from "@/lib/n8n/ingest";
import { clearLinkFailures, isLinkBlocked, registerLinkFailure } from "@/lib/n8n/link-throttle";
import { ingestSchema, upgradeLegacyPayload } from "@/lib/n8n/payload";
import { resolveBankroll } from "@/lib/n8n/tipster";
import { secretMatches } from "@/lib/webhook-security";

/**
 * POST /api/webhooks/n8n/bet-ingest — Etapa 4 (WhatsApp & Telegram via n8n + IA).
 *
 * Toda resposta (menos 401) traz `action` e `reply`: o n8n só repassa `reply`
 * ao chat. Contrato, filtros e exemplos em docs/N8N_WORKFLOW.md.
 */

type Action =
  | "BET_CREATED"
  | "DUPLICATE"
  | "POSSIBLE_DUPLICATE"
  | "NEEDS_INFO"
  | "COMMAND"
  | "HELP"
  | "LINKED"
  | "UNKNOWN_USER"
  | "PLAN_INACTIVE"
  | "INVALID";

function respond(action: Action, reply: string, status: number, extra?: Record<string, unknown>) {
  return NextResponse.json({ ok: status < 400, action, reply, ...extra }, { status });
}

function panelUrl(): string {
  const base = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  return base ? `${base}/dashboard` : "o painel";
}

export async function POST(req: NextRequest) {
  // `X-N8N-SECRET` é o header oficial; `x-webhook-secret` segue aceito para fluxos antigos.
  const received = req.headers.get("x-n8n-secret") ?? req.headers.get("x-webhook-secret");
  if (!secretMatches(received, process.env.N8N_WEBHOOK_SECRET)) {
    return NextResponse.json({ ok: false, error: "Não autorizado: segredo do webhook inválido." }, { status: 401 });
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return respond("INVALID", "Não consegui ler a mensagem.", 400, { error: "JSON inválido." });
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return respond("INVALID", "Não consegui ler a mensagem.", 400, { error: "Corpo deve ser um objeto JSON." });
  }

  const { payload, legacyIdentifier } = upgradeLegacyPayload(raw as Record<string, unknown>);
  const parsed = ingestSchema.safeParse(payload);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return respond("INVALID", "Não consegui ler a mensagem. Tente de novo.", 400, {
      error: `${issue?.path.join(".") || "payload"}: ${firstZodMessage(parsed.error)}`,
    });
  }
  const body = parsed.data;

  try {
    // ── Idempotência: a mesma mensagem nunca vira dois bilhetes ──
    const existing = await prisma.bet.findUnique({
      where: { externalMessageId: body.externalMessageId },
      select: { id: true, status: true, type: true },
    });
    if (existing) {
      return respond("DUPLICATE", "Esse bilhete já foi registrado. ✅", 200, { duplicate: true, bet: existing });
    }

    const sender: SenderInfo = {
      channel: body.channel,
      phone: body.channel === "WHATSAPP" ? normalizePhone(body.sender.phone) : null,
      telegramId: body.channel === "TELEGRAM" ? normalizeTelegramId(body.sender.telegramId) : null,
      legacyLinkCode: legacyIdentifier && /^SAB-/i.test(legacyIdentifier) ? legacyIdentifier : null,
    };
    if (!sender.phone && !sender.telegramId && !sender.legacyLinkCode) {
      return respond("INVALID", "Não consegui identificar o remetente.", 400, {
        error: body.channel === "TELEGRAM" ? "sender.telegramId ausente ou inválido." : "sender.phone ausente ou inválido.",
      });
    }

    const text = body.text?.trim() || null;
    const command = body.intent === "BET" ? null : parseCommand(text);
    const linkCode = command?.name === "LINK" ? command.code : extractLinkCode(text);

    const user: BotUser | null = await findUserBySender(sender);

    // ── Vínculo por código SAB-XXXX (primeiro contato ou troca de conta) ──
    if (linkCode && (command?.name === "LINK" || !user)) {
      // Freio de força bruta: o código SAB-XXXX tem só 4 símbolos.
      if (await isLinkBlocked(sender)) {
        return respond(
          "UNKNOWN_USER",
          "Muitas tentativas de código erradas. Aguarde 1 hora e confira o código no menu lateral do painel.",
          429
        );
      }
      const linked = await linkSenderToCode(sender, linkCode);
      if (!linked.ok) {
        await registerLinkFailure(sender);
        return respond(
          "UNKNOWN_USER",
          `Não encontrei o código ${linkCode}. Confira no ${panelUrl()} (menu lateral) e mande *vincular SAB-XXXX*.`,
          404
        );
      }
      await clearLinkFailures(sender);
      const where = body.channel === "TELEGRAM" ? "este Telegram" : "este WhatsApp";
      return respond(
        "LINKED",
        `✅ Pronto, ${linked.user.name.split(" ")[0]}! ${where} está ligado à sua conta Salva Aí Bet.\n\n${helpReply()}`,
        200,
        { userId: linked.user.id }
      );
    }
    if (command?.name === "LINK" && !linkCode) {
      return respond("HELP", "Mande o comando com o seu código, ex.: *vincular SAB-AB12*. Ele fica no menu lateral do painel.", 200);
    }

    if (!user) {
      return respond(
        "UNKNOWN_USER",
        `Olá! Ainda não conheço este número. Copie o código *SAB-XXXX* no menu lateral do ${panelUrl()} e mande aqui: *vincular SAB-XXXX*.`,
        404
      );
    }

    if (command?.name === "HELP") return respond("HELP", helpReply(), 200, { userId: user.id });

    // ── Assinatura: bot é recurso pago (PAID em dia, teste no prazo ou admin) ──
    // A checagem grava o bloqueio D+1 quando o plano venceu sem renovação.
    const access = await resolveAccess(user);
    if (!access.hasPaidAccess) {
      return respond("PLAN_INACTIVE", accessDeniedMessage(access, "chat", panelUrl()), 403, {
        accessState: access.state,
        blockReason: access.blockReason,
        userId: user.id,
      });
    }

    // ── Comandos rápidos de consulta ──
    if (command && body.intent !== "BET") {
      const reply = await runCommand(user.id, command);
      await prisma.crmLog.create({
        data: { userId: user.id, event: "BOT_COMMAND", metadata: { command: command.name, channel: body.channel } },
      });
      return respond("COMMAND", reply, 200, { command: command.name, userId: user.id });
    }

    // ── Bilhete ──
    if (!body.bet || body.intent === "OTHER" || body.intent === "COMMAND") {
      return respond(
        "HELP",
        body.intent === "COMMAND"
          ? `Não reconheci esse comando.\n\n${helpReply()}`
          : `Não encontrei um bilhete nessa mensagem.\n\n${helpReply()}`,
        200,
        { userId: user.id }
      );
    }

    const bankrolls = await prisma.bankroll.findMany({
      where: { userId: user.id },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    });
    let bankrollMatch = resolveBankroll({
      bankrolls,
      hints: [body.bet.tipsterName, body.bet.bankrollName],
      forwardedFrom: body.sender.forwardedFrom,
      text,
    });
    if (!bankrollMatch) {
      // Conta sem nenhuma banca (só se o usuário excluiu tudo pelo banco): recria a padrão.
      const created = await prisma.bankroll.create({
        data: { userId: user.id, name: "Banca Principal", initialBalance: 1000, unitValue: 50, isDefault: true },
      });
      bankrollMatch = { bankroll: created, matchedBy: "DEFAULT", unknownTipster: null };
    }

    const outcome = await ingestBet({
      userId: user.id,
      externalMessageId: body.externalMessageId,
      channel: body.channel,
      mediaType: body.mediaType,
      bet: body.bet,
      bankrollMatch,
    });

    const bankroll = {
      id: bankrollMatch.bankroll.id,
      name: bankrollMatch.bankroll.name,
      type: bankrollMatch.bankroll.type,
      tipsterName: bankrollMatch.bankroll.tipsterName,
      matchedBy: bankrollMatch.matchedBy,
    };

    switch (outcome.action) {
      case "BET_CREATED":
        return respond(outcome.action, outcome.reply, outcome.status, {
          duplicate: false,
          bet: outcome.bet,
          bankroll,
          userId: user.id,
        });
      case "NEEDS_INFO":
        return respond(outcome.action, outcome.reply, outcome.status, { missing: outcome.missing, userId: user.id });
      default:
        return respond(outcome.action, outcome.reply, outcome.status, {
          duplicate: true,
          betId: outcome.betId,
          userId: user.id,
        });
    }
  } catch (error) {
    if (error instanceof BetValidationError) {
      return respond("NEEDS_INFO", `${error.message} Confira e reenvie.`, 422, { error: error.message });
    }
    logServerError("[n8n/bet-ingest]", error);
    return respond("INVALID", "Tive um problema para registrar agora. Tente de novo em instantes.", 500, {
      error: "Erro interno ao ingerir aposta.",
    });
  }
}
