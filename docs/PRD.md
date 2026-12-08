# PRD — Salva Aí Bet (SaaS de Gestão de Banca & Raio-X Estatístico)

## 1. Visão Geral do Produto

O **Salva Aí Bet** é um SaaS de gestão profissional de banca para apostadores esportivos, projetado com estética **Dark Fintech Esportiva** (grafite/obsidiana com acentos em verde esmeralda `#10B981` e tipografia tabular).

O grande diferencial do produto é eliminar a fricção das planilhas manuais: o usuário registra suas apostas enviando **texto, print de bilhete ou áudio** diretamente pelo **WhatsApp** ou **Telegram** (orquestrado via **n8n + IA**), com vinculação segura por telefone, ID do Telegram ou código único `SAB-XXXX`.

Além da gestão financeira tradicional, o Salva Aí Bet oferece o **Raio-X & Probabilidades**, um motor estatístico granular que separa a **Taxa de Acerto Real (No Campo)** da **Taxa de Acerto do Bilhete (Financeiro)** — mostrando ao apostador quando suas leituras de jogo estão corretas mesmo que bilhetes múltiplos estejam perdendo por outra perna.

---

## 2. Pilares Funcionais

### 2.1 Gestão de Banca em Reais (`R$`) e Unidades (`u`)
- Cada usuário possui ao menos uma banca padrão (`"Banca Principal"`), com `initialBalance`, `unitValue` configurável (ex.: `R$ 50,00 = 1u`) e moeda padrão `BRL`.
- Cálculos em tempo real:
  - **Unidades (`units`):** `stake / unitValue`
  - **Lucro/Prejuízo (`profit`):** `returnAmount - stake` (ou `-stake` em `RED`, `0` em `VOID`, proporcional em `CASHOUT`, `HALF_GREEN`, `HALF_RED`)
  - **ROI (Yield):** `(Lucro Total / Total Apostado Liquidado) * 100`
  - **Winrate Financeiro:** `(Bilhetes GREEN / Bilhetes Liquidados) * 100` (considerando `VOID` como neutro)
  - Suporte completo a `PENDING`, `GREEN`, `RED`, `VOID`, `CASHOUT`, `HALF_GREEN` e `HALF_RED`.

### 2.2 Registro Sem Fricção (WhatsApp, Telegram & Painel Web)
- **Canais (`BetSource`):** `WHATSAPP`, `TELEGRAM`, `WEB`.
- **Tipos de Mídia (`MediaType`):** `TEXT`, `IMAGE` (print de bilhete), `AUDIO`, `MANUAL`.
- **Orquestração:** Fluxos no **n8n** recebem mensagens/áudios/imagens, extraem dados estruturados via IA e disparam para `POST /api/webhooks/n8n/bet-ingest` autenticado por `x-webhook-secret`.
- **Vinculação:** Via `whatsappPhone`, `telegramId` ou `linkCode` (`SAB-XXXX`), exibido no painel lateral com indicador de status do bot.
- **Idempotência:** Garantida por `externalMessageId` único em `Bet` (retorna `200 OK` com `{ duplicate: true }` caso já tenha sido processado).

### 2.3 Classificação Automática de Bilhetes (`BetType`)
- `CRIAR_APOSTA`: Quando `isBetBuilder === true` (múltiplas seleções no mesmo jogo).
- `SIMPLES`: 1 seleção.
- `DUPLA`: 2 seleções.
- `TRIPLA`: 3 seleções.
- `MULTIPLA`: 4 ou mais seleções.

### 2.4 Aba Raio-X & Probabilidades (`/dashboard/analytics`)
- **Granularidade Total (`BetSelection`):** Registra 100% das seleções de cada bilhete (ex.: escanteios, gols, cartões, resultado, jogadores, handicap) com status individual (`GREEN`, `RED`, `VOID`, `PENDING`), **independente** do resultado final do bilhete pai.
- **Normalização (`normalizeEntityName`):** Nomes de times e jogadores são normalizados em `normalizedTeamName` e `normalizedPlayerName` (minúsculas, sem acentos, sem espaços duplicados, sem sufixos `FC`, `CF`, `EC`, `SC`, `AC`) para agregação precisa mesmo quando casas de apostas grafam de formas distintas.
- **Métricas Comparativas Lado a Lado:**
  1. **Taxa de Acerto Real (No Campo):** Percentual de seleções individuais que bateram (`GREEN` / seleções liquidadas). Exemplo: *77,8% de acerto real no campo*.
  2. **Taxa de Acerto do Bilhete (Financeiro):** Percentual de bilhetes que deram retorno financeiro (`GREEN` / bilhetes liquidados). Exemplo: *40,0% de bilhetes verdes quando múltiplas caem por 1 perna*.
- **Insights Práticos & Ranking:**
  - Banner de diagnóstico acionável comparando acerto no campo vs. alavancagem em múltiplas.
  - Ranking de categorias (`MarketCategory`: `ESCANTEIOS`, `GOLS`, `CARTOES`, `RESULTADO`, `JOGADORES`, `HANDICAP`, `OUTROS`) e times/jogadores com maior taxa histórica.
  - Filtros interativos por Time/Jogador, Categoria de Mercado, período, faixa de odd e linha (`lineValue`).
  - Tabela detalhada exibindo `Evento`, `Mercado/Linha`, `Categoria`, `Odd`, `Status Seleção` (`BATEU ✓` / `ERROU ✗`) e `Status Bilhete` (`GREEN ✓` / `RED ✗` com motivo quando aplicável).

### 2.5 CRM SaaS Admin (`/admin/crm`)
- Controle de ciclo de vida da assinatura (`PlanStatus`): `TRIAL` (7 dias gratuitos na criação da conta), `ACTIVE`, `PAST_DUE`, `CANCELED`.
- Alertas automáticos de **inatividade** para assinantes com **+5 dias sem registrar apostas** (`lastInteractionAt`).
- Métricas executivas de **MRR**, usuários em Trial, assinantes Ativos e inadimplência.
- Auditoria de eventos via `CrmLog` e atualização automática via webhook de billing (`POST /api/webhooks/billing`).

---

## 3. Stack Tecnológica & Padrões

- **Framework:** Next.js 16 (App Router em `src/app`), React 19, TypeScript estrito.
- **Estilização:** Tailwind CSS v4, Lucide Icons, Framer Motion, Sonner, fontes `Geist` e `Geist Mono` (`tabular-nums`).
- **Banco de Dados:** PostgreSQL + Prisma ORM 7 (`@prisma/adapter-pg`).
- **Autenticação:** Better Auth (`better-auth` + `prismaAdapter` + `emailAndPassword`).
- **Integrações:** Webhooks n8n (`x-webhook-secret`) e Gateway de Pagamento (`BILLING_WEBHOOK_SECRET`).
