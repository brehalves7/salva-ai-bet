<!-- handoff: concluido -->
# Status — Salva Aí Bet  (atualizado em 09/12/2026, manhã)

## Objetivo atual
Arquitetura comercial: planos Free vs. Pagante com bloqueio D+1, vitrine de Livros & Cursos (`/conteudos` + home) e `/admin` com abas "Assinantes & Bloqueios" e "Livros & Cursos".

## O que já foi feito (sem commit; Breno pede commit explicitamente)
- Schema: `Plan` FREE/PAID, `BillingCycle`, `SubscriptionStatus`, campos `subscriptionStatus/currentPeriodEnd/blockedAt/blockReason/billingCycle` no User, model `CatalogProduct`. `planStatus` saiu do schema.
- Migração ADITIVA aplicada no Supabase: `prisma/sql/2026-12-09-billing-v2.sql` (2 usuários FREE/TRIAL, nada perdido). Backup em scratchpad.
- `src/lib/billing/{plans,access,server,shell}.ts`: regra central, D+1 em Brasília, mensagens site/chat, varredura em lote.
- Gating: Radar e análise (page + API), 2ª banca, bot n8n. Registro manual no site liberado no Free.
- Billing webhook, auth.ts, layouts/DashboardShell (badge + aviso de bloqueio + item Livros & Cursos), CRM, export, demo-data.
- Admin: `src/lib/queries/admin.ts` (ações ACTIVATE/BLOCK/UNBLOCK/SET_FREE/CANCEL/EXTEND_TRIAL/UPDATE), `SuperAdminView` com abas, `CatalogAdminView`, `/api/admin/catalog` CRUD.

## Em andamento / pendente
1. (feito) Vitrine, home, menu; tsc/eslint/build ok; APIs e telas testadas; PROGRESS.md atualizado.
2. Aguardando revisão do Breno e pedido de commit.
3. Confirmar com o Breno a divisão Free x Pago (decisão minha).
4. Depois do deploy do código novo: `npx prisma db push` (destrutivo: remove coluna `planStatus` e valores PRO/ANNUAL do enum Plan). Pedir OK ao Breno.

## Decisões
- Free = painel, registro manual, Raio-X, 1 banca. Pago = bot, Radar, análise, múltiplas bancas, conteúdos inclusos.
- Teste de 7 dias = `trialEndsAt` (plan FREE). Admin sempre tem acesso pago.
- MRR = PAID+ACTIVE, anual ÷ 12.

## Avisos
- Pasta tem mudanças não commitadas de outra entrega (análise de confronto); não reverter nem commitar parcial.
- Nunca commitar `.env`. CSP: capas só por URL https externa.
