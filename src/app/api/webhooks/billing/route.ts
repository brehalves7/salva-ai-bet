import { NextRequest, NextResponse } from "next/server";
import { PlanStatus, Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { planFromName } from "@/lib/plans";

interface BillingWebhookPayload {
  event: string;
  gateway?: string;
  userId?: string;
  email?: string;
  externalCustomerId?: string;
  externalSubId?: string;
  planName?: string;
  amount?: number;
  status?: PlanStatus;
  currentPeriodEnd?: string;
  metadata?: Record<string, unknown>;
}

const VALID_PLAN_STATUS = new Set<PlanStatus>([
  "TRIAL",
  "ACTIVE",
  "PAST_DUE",
  "CANCELED",
  "INACTIVE",
]);

function resolvePlanStatus(
  event: string,
  explicitStatus?: PlanStatus
): PlanStatus {
  if (explicitStatus && VALID_PLAN_STATUS.has(explicitStatus)) {
    return explicitStatus;
  }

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

export async function POST(req: NextRequest) {
  try {
    const webhookSecret =
      req.headers.get("x-webhook-secret") ??
      req.headers.get("x-billing-secret");
    const expectedSecret = process.env.BILLING_WEBHOOK_SECRET;

    if (!expectedSecret || webhookSecret !== expectedSecret) {
      return NextResponse.json(
        { error: "Não autorizado: segredo de billing inválido." },
        { status: 401 }
      );
    }

    const body = (await req.json()) as Partial<BillingWebhookPayload>;
    const event = body.event?.trim() || "subscription.updated";

    if (!body.userId && !body.email && !body.externalSubId) {
      return NextResponse.json(
        {
          error:
            "Informe userId, email ou externalSubId para vincular a assinatura.",
        },
        { status: 400 }
      );
    }

    let targetUserId = body.userId?.trim();

    if (!targetUserId && body.email) {
      const userByEmail = await prisma.user.findUnique({
        where: { email: body.email.trim().toLowerCase() },
        select: { id: true },
      });
      targetUserId = userByEmail?.id;
    }

    if (!targetUserId && body.externalSubId) {
      const existingSub = await prisma.subscription.findUnique({
        where: { externalSubId: body.externalSubId.trim() },
        select: { userId: true },
      });
      targetUserId = existingSub?.userId;
    }

    if (!targetUserId) {
      return NextResponse.json(
        { error: "Assinante não encontrado." },
        { status: 404 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, planStatus: true },
    });

    if (!user) {
      return NextResponse.json(
        { error: "Usuário não encontrado." },
        { status: 404 }
      );
    }

    const nextStatus = resolvePlanStatus(event, body.status);
    const gateway = body.gateway?.trim() || "stripe";
    const planName = body.planName?.trim() || "Pro Mensal";
    const amount = Number.isFinite(Number(body.amount))
      ? Number(body.amount)
      : 49.9;
    const currentPeriodEnd = body.currentPeriodEnd
      ? new Date(body.currentPeriodEnd)
      : null;

    const result = await prisma.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({
        where: { id: user.id },
        // Espelha o plano comercial no User (base do MRR do Super Admin).
        data: {
          planStatus: nextStatus,
          plan: planFromName(planName),
          planPrice: planFromName(planName) === "FREE" ? null : amount,
        },
        select: { id: true, email: true, planStatus: true },
      });

      const externalSubId = body.externalSubId?.trim() || null;

      const subscription = externalSubId
        ? await tx.subscription.upsert({
            where: { externalSubId },
            update: {
              gateway,
              externalCustomerId: body.externalCustomerId?.trim() || null,
              planName,
              amount: new Prisma.Decimal(amount),
              status: nextStatus,
              currentPeriodEnd,
            },
            create: {
              userId: user.id,
              gateway,
              externalCustomerId: body.externalCustomerId?.trim() || null,
              externalSubId,
              planName,
              amount: new Prisma.Decimal(amount),
              status: nextStatus,
              currentPeriodEnd,
            },
          })
        : await tx.subscription.create({
            data: {
              userId: user.id,
              gateway,
              externalCustomerId: body.externalCustomerId?.trim() || null,
              planName,
              amount: new Prisma.Decimal(amount),
              status: nextStatus,
              currentPeriodEnd,
            },
          });

      await tx.crmLog.create({
        data: {
          userId: user.id,
          event,
          metadata: {
            gateway,
            planName,
            amount,
            previousStatus: user.planStatus,
            newStatus: nextStatus,
            externalSubId,
            ...(body.metadata ?? {}),
          } as Prisma.InputJsonValue,
        },
      });

      return { updatedUser, subscription };
    });

    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (error) {
    console.error("[webhooks/billing] Error:", error);
    return NextResponse.json(
      { error: "Erro interno ao processar webhook de billing." },
      { status: 500 }
    );
  }
}
