import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import prisma from "@/lib/prisma";
import { generateLinkCode } from "@/lib/utils";
import { isEnvAdminEmail } from "@/lib/admin";

async function generateUniqueLinkCode(): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = generateLinkCode();
    const existing = await prisma.user.findUnique({
      where: { linkCode: candidate },
      select: { id: true },
    });
    if (!existing) return candidate;
  }
  return `SAB-${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

function resolveAuthSecret(): string {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (secret) return secret;
  // Durante o `next build` o módulo é carregado sem as variáveis de runtime.
  const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";
  if (process.env.NODE_ENV === "production" && !isBuildPhase) {
    throw new Error(
      "BETTER_AUTH_SECRET não definido. Configure a variável de ambiente antes de subir em produção."
    );
  }
  return "salva-ai-bet-dev-secret-change-in-production";
}

export const auth = betterAuth({
  baseURL:
    process.env.BETTER_AUTH_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    "http://localhost:3000",
  secret: resolveAuthSecret(),
  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),
  emailAndPassword: {
    enabled: true,
  },
  user: {
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "USER",
        input: false,
      },
      linkCode: {
        type: "string",
        required: false,
        input: false,
      },
      planStatus: {
        type: "string",
        required: false,
        defaultValue: "TRIAL",
        input: false,
      },
      whatsappPhone: {
        type: "string",
        required: false,
      },
      telegramId: {
        type: "string",
        required: false,
      },
    },
  },
  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          const linkCode = await generateUniqueLinkCode();
          const now = new Date();
          const trialEndsAt = new Date(
            now.getTime() + 7 * 24 * 60 * 60 * 1000
          );

          await prisma.$transaction(async (tx) => {
            await tx.user.update({
              where: { id: user.id },
              data: {
                linkCode,
                planStatus: "TRIAL",
                trialEndsAt,
                // E-mail listado em ADMIN_EMAIL já nasce Super Admin.
                ...(isEnvAdminEmail(user.email) ? { role: "ADMIN" as const } : {}),
                lastInteractionAt: now,
              },
            });

            await tx.bankroll.create({
              data: {
                userId: user.id,
                name: "Banca Principal",
                initialBalance: 1000,
                unitValue: 50,
                currency: "BRL",
                isDefault: true,
              },
            });

            await tx.crmLog.create({
              data: {
                userId: user.id,
                event: "ACCOUNT_CREATED_TRIAL",
                metadata: {
                  linkCode,
                  trialEndsAt: trialEndsAt.toISOString(),
                },
              },
            });
          });
        },
      },
    },
  },
});
