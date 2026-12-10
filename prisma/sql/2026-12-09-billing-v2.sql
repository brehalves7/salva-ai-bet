-- Migração de dados: modelo de planos da Etapa 3C (plan FREE/PRO/ANNUAL + planStatus)
-- para o modelo FREE vs. PAID com bloqueio D+1. Rodar ANTES do `prisma db push`.
-- Idempotente: pode rodar de novo sem duplicar nada.
BEGIN;

DO $$ BEGIN
  CREATE TYPE "BillingCycle" AS ENUM ('MONTHLY', 'ANNUAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "SubscriptionStatus" AS ENUM ('FREE', 'ACTIVE', 'BLOCKED', 'CANCELED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TYPE "Plan" ADD VALUE IF NOT EXISTS 'PAID';
COMMIT;

BEGIN;
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "subscriptionStatus" "SubscriptionStatus" NOT NULL DEFAULT 'FREE',
  ADD COLUMN IF NOT EXISTS "billingCycle" "BillingCycle",
  ADD COLUMN IF NOT EXISTS "currentPeriodEnd" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "blockedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "blockReason" TEXT;

-- Só migra enquanto a coluna antiga existir.
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'User' AND column_name = 'planStatus'
  ) THEN
    -- Fim do período pago: assinatura mais recente do gateway.
    UPDATE "User" u SET "currentPeriodEnd" = s."currentPeriodEnd"
    FROM (
      SELECT DISTINCT ON ("userId") "userId", "currentPeriodEnd"
      FROM "Subscription" ORDER BY "userId", "createdAt" DESC
    ) s
    WHERE s."userId" = u.id AND u."currentPeriodEnd" IS NULL;

    -- Ciclo a partir do plano antigo (ou do nome da assinatura em contas FREE+ACTIVE antigas).
    UPDATE "User" SET "billingCycle" = 'ANNUAL' WHERE plan::text = 'ANNUAL' AND "billingCycle" IS NULL;
    UPDATE "User" SET "billingCycle" = 'MONTHLY' WHERE plan::text = 'PRO' AND "billingCycle" IS NULL;
    UPDATE "User" u SET "billingCycle" =
      CASE WHEN s."planName" ~* '(anual|annual|yearly)' THEN 'ANNUAL'::"BillingCycle" ELSE 'MONTHLY'::"BillingCycle" END,
      "planPrice" = COALESCE(u."planPrice", s.amount::float8)
    FROM (
      SELECT DISTINCT ON ("userId") "userId", "planName", amount
      FROM "Subscription" WHERE status = 'ACTIVE' ORDER BY "userId", "createdAt" DESC
    ) s
    WHERE s."userId" = u.id AND u.plan::text = 'FREE' AND u."planStatus"::text = 'ACTIVE';

    -- Status: TRIAL -> FREE (o teste segue em trialEndsAt); PAST_DUE/INACTIVE -> BLOCKED.
    UPDATE "User" SET "subscriptionStatus" = CASE "planStatus"::text
        WHEN 'ACTIVE' THEN 'ACTIVE'::"SubscriptionStatus"
        WHEN 'PAST_DUE' THEN 'BLOCKED'::"SubscriptionStatus"
        WHEN 'INACTIVE' THEN 'BLOCKED'::"SubscriptionStatus"
        WHEN 'CANCELED' THEN 'CANCELED'::"SubscriptionStatus"
        ELSE 'FREE'::"SubscriptionStatus" END,
      "blockedAt" = CASE WHEN "planStatus"::text IN ('PAST_DUE', 'INACTIVE') THEN NOW() ELSE "blockedAt" END,
      "blockReason" = CASE "planStatus"::text
        WHEN 'PAST_DUE' THEN 'Inadimplência: pagamento pendente no gateway (migrado do status PAST_DUE).'
        WHEN 'INACTIVE' THEN 'Desativado pelo Super Admin (migrado do status INACTIVE).'
        ELSE "blockReason" END;

    -- Plano: PRO/ANNUAL e FREE com assinatura ativa viram PAID.
    UPDATE "User" SET plan = 'PAID'
    WHERE plan::text IN ('PRO', 'ANNUAL') OR ("billingCycle" IS NOT NULL AND plan::text = 'FREE');
  END IF;
END $$;
COMMIT;

-- Índices do novo modelo e a vitrine de Livros & Cursos.
BEGIN;
CREATE INDEX IF NOT EXISTS "User_plan_subscriptionStatus_idx" ON "User"("plan", "subscriptionStatus");
CREATE INDEX IF NOT EXISTS "User_currentPeriodEnd_idx" ON "User"("currentPeriodEnd");

DO $$ BEGIN
  CREATE TYPE "CatalogProductType" AS ENUM ('EBOOK', 'COURSE', 'MATERIAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "CatalogProduct" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "type" "CatalogProductType" NOT NULL,
    "subtitle" TEXT,
    "description" TEXT NOT NULL,
    "coverUrl" TEXT,
    "price" DOUBLE PRECISION NOT NULL,
    "checkoutUrl" TEXT,
    "includedInPaidPlan" BOOLEAN NOT NULL DEFAULT false,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CatalogProduct_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "CatalogProduct_slug_key" ON "CatalogProduct"("slug");
CREATE INDEX IF NOT EXISTS "CatalogProduct_isPublished_sortOrder_idx" ON "CatalogProduct"("isPublished", "sortOrder");
COMMIT;

-- Limpeza (destrutiva) só depois que o código novo estiver no ar em todos os ambientes:
--   npx prisma db push   (remove "planStatus" do User e os valores PRO/ANNUAL do enum "Plan")
