import { NextRequest, NextResponse } from "next/server";
import { PlanStatus, Prisma } from "@prisma/client";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { CYCLE_DAYS, cycleFromName } from "@/lib/billing/plans";
import { firstZodMessage } from "@/lib/bankrolls";
import { secretMatches } from "@/lib/webhook-security";

const optTrimmed = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || undefined);

/** Payload aceito do gateway (via n8n ou chamada direta). Campos extras são ignorados. */
const billingSchema = z.object({
  event: optTrimmed(80),
  gateway: optTrimmed(40),
  userId: optTrimmed(64),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .optional()
    .transform((v) => v || undefined),
  externalCustomerId: optTrimmed(120),
  externalSubId: optTrimmed(120),
  planName: optTrimmed(80),
  amount: z.coerce.number().min(0).max(1_000_000).optional(),
  status: z.enum(PlanStatus).optional(),
  currentPeriodEnd: z.coerce.date().optional(),
  /** Metadados livres do gateway: guardados como texto curto, nunca espalhados no log. */
  metadata: z.record(z.string(), z.unknown()).optional(),
});

function resolvePlanStatus(event: string, explicitStatus?: PlanStatus): PlanStatus {
  if (explicitStatus) return explicitStatus;

  const normalizedEvent = event.toLowerCase();
  if (
    normalizedEvent.includes("cancel") ||
    normalizedEvent.includes("deleted") ||
    normalizedEvent.includes("expired")
  ) {
    return "CANCELED";
  }
  if (
    normalizedEvent.includes("past_due") ||
    normalizedEvent.includes("failed") ||
    normalizedEvent.includes("unpaid")
  ) {
    return "PAST_DUE";
  }
  if (normalizedEvent.includes("trial")) {
    return "TRIAL";
  }
  return "ACTIVE";
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Status do gateway -> campos do User no modelo FREE/PAID:
 * - ACTIVE: PAID em dia, vencimento = `currentPeriodEnd` do gateway (ou +1 ciclo), limpa bloqueio.
 * - PAST_DUE: mantém ACTIVE até o vencimento; o bloqueio entra sozinho no D+1
 *   (sem vencimento conhecido, bloqueia já).
 * - CANCELED: volta para FREE com status CANCELED. TRIAL: teste até o vencimento informado.
 * - INACTIVE: bloqueio imediato.
 */
function userDataFromGateway(
  status: PlanStatus,
  planName: string,
  amount: number,
  periodEnd: Date | null,
  current: { currentPeriodEnd: Date | null; trialEndsAt: Date | null }
): Prisma.UserUpdateInput {
  const now = new Date();
  const cycle = cycleFromName(planName) ?? "MONTHLY";

  switch (status) {
    case "ACTIVE": {
      const keep = current.currentPeriodEnd && current.currentPeriodEnd > now ? current.currentPeriodEnd : null;
      return {
        plan: "PAID",
        subscriptionStatus: "ACTIVE",
        billingCycle: cycle,
        planPrice: amount,
        currentPeriodEnd: periodEnd ?? keep ?? new Date(now.getTime() + CYCLE_DAYS[cycle] * DAY_MS),
        blockedAt: null,
        blockReason: null,
      };
    }
    case "PAST_DUE": {
      const end = periodEnd ?? current.currentPeriodEnd;
      if (end) return { plan: "PAID", currentPeriodEnd: end };
      return {
        subscriptionStatus: "BLOCKED",
        blockedAt: now,
        blockReason: "Inadimplência: pagamento recusado no gateway.",
      };
    }
    case "CANCELED":
      return { plan: "FREE", subscriptionStatus: "CANCELED", planPrice: null };
    case "TRIAL":
      return {
        trialEndsAt: periodEnd ?? new Date(Math.max(now.getTime(), current.trialEndsAt?.getTime() ?? 0) + 7 * DAY_MS),
      };
    case "INACTIVE":
      return {
        subscriptionStatus: "BLOCKED",
        blockedAt: now,
        blockReason: "Assinatura desativada no gateway.",
      };
  }
}

/** Metadado do gateway limitado a 2 KB para não inchar o CrmLog. */
function clampMetadata(metadata: Record<string, unknown> | undefined): string | null {
  if (!metadata) return null;
  const json = JSON.stringify(metadata);
  return json.length > 2048 ? `${json.slice(0, 2048)}…` : json;
}

export async function POST(req: NextRequest) {
  const webhookSecret =
    req.headers.get("x-webhook-secret") ?? req.headers.get("x-billing-secret");
  if (!secretMatches(webhookSecret, process.env.BILLING_WEBHOOK_SECRET)) {
    return NextResponse.json(
      { error: "Não autorizado: segredo de billing inválido." },
      { status: 401 }
    );
  }

  const parsed = billingSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: firstZodMessage(parsed.error) }, { status: 400 });
  }
  const body = parsed.data;
  const event = body.event ?? "subscription.updated";

  if (!body.userId && !body.email && !body.externalSubId) {
    return NextResponse.json(
      { error: "Informe userId, email ou externalSubId para vincular a assinatura." },
      { status: 400 }
    );
  }

  try {
    let targetUserId = body.userId;

    if (!targetUserId && body.email) {
      const userByEmail = await prisma.user.findUnique({
        where: { email: body.email },
        select: { id: true },
      });
      targetUserId = userByEmail?.id;
    }

    if (!targetUserId && body.externalSubId) {
      const existingSub = await prisma.subscription.findUnique({
        where: { externalSubId: body.externalSubId },
        select: { userId: true },
      });
      targetUserId = existingSub?.userId;
    }

    if (!targetUserId) {
      return NextResponse.json({ error: "Assinante não encontrado." }, { status: 404 });
    }

    const user = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: {
        id: true,
        plan: true,
        subscriptionStatus: true,
        currentPeriodEnd: true,
        trialEndsAt: true,
      },
    });

    if (!user) {
      return NextResponse.json({ error: "Usuário não encontrado." }, { status: 404 });
    }

    const nextStatus = resolvePlanStatus(event, body.status);
    const gateway = body.gateway ?? "stripe";
    const planName = body.planName ?? "Pro Mensal";
    const amount = body.amount ?? 49.9;
    const currentPeriodEnd = body.currentPeriodEnd ?? null;
    const externalSubId = body.externalSubId ?? null;
    const externalCustomerId = body.externalCustomerId ?? null;

    const result = await prisma.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({
        where: { id: user.id },
        // Espelha a assinatura no User (base do acesso D+1 e do MRR do Super Admin).
        data: userDataFromGateway(nextStatus, planName, amount, currentPeriodEnd, user),
        select: {
          id: true,
          plan: true,
          subscriptionStatus: true,
          currentPeriodEnd: true,
          blockReason: true,
        },
      });

      const subData = {
        gateway,
        externalCustomerId,
        planName,
        amount: new Prisma.Decimal(amount),
        status: nextStatus,
        currentPeriodEnd,
      };
      const subscription = externalSubId
        ? await tx.subscription.upsert({
            where: { externalSubId },
            update: subData,
            create: { userId: user.id, externalSubId, ...subData },
            select: { id: true, status: true, planName: true },
          })
        : await tx.subscription.create({
            data: { userId: user.id, ...subData },
            select: { id: true, status: true, planName: true },
          });

      await tx.crmLog.create({
        data: {
          userId: user.id,
          event,
          metadata: {
            gateway,
            planName,
            amount,
            previousStatus: user.subscriptionStatus,
            previousPlan: user.plan,
            newStatus: nextStatus,
            externalSubId,
            gatewayMetadata: clampMetadata(body.metadata),
          } satisfies Prisma.InputJsonValue,
        },
      });

      return { updatedUser, subscription };
    });

    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (error) {
    console.error("[webhooks/billing] Error:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json(
      { error: "Erro interno ao processar webhook de billing." },
      { status: 500 }
    );
  }
}
