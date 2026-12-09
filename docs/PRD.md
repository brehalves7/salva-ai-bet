# PRD — Salva Aí Bet (SaaS de Gestão de Banca & Raio-X Estatístico)

> **Última revisão:** 09/12/2026 — Etapa 4 (webhook WhatsApp/Telegram via n8n) entregue no servidor; contrato em `docs/N8N_WORKFLOW.md`.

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
- **Orquestração:** Fluxos no **n8n** recebem mensagens/áudios/imagens, extraem dados estruturados via IA e disparam para `POST /api/webhooks/n8n/bet-ingest` autenticado por `X-N8N-SECRET` (legado `x-webhook-secret`). Contrato, filtros e respostas em `docs/N8N_WORKFLOW.md`.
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

### 2.5 Dados Esportivos Externos & Radar de Jogos (`/dashboard/radar`)
- **Somente planos gratuitos:** API-Football/API-Sports (futebol, 100 req/dia) e BALLDONTLIE (NBA, 5 req/min, endpoints Teams/Players/Games). Nada de endpoints pagos.
- **Provedores desacoplados** (`src/lib/sports-providers/`): interface `SportsDataProvider` com adaptadores `ApiFootballAdapter`, `BallDontLieAdapter` e `FallbackAdapter` (modo demonstração, `provider = MOCK`, selo DEMO) quando a chave falta ou a cota acaba.
- **Cache no PostgreSQL:** `SportsEventCache` (jogo + `rawStatsJson` com médias dos times + `playersJson`), `SportsSyncState` (agenda de cada esporte/dia sincronizada 1x por TTL de 8–12h) e `SportsApiUsage` (contador diário de requisições por provedor).
- **Proteção de cota:** reserva diária e teto por sincronização/detalhe na API-Football; janela de 5 req/min na BALLDONTLIE; `forceRefresh` só após 30 min; erro ou cota esgotada mantêm o cache antigo.
- **Limitações honestas do free:** futebol sem escanteios/chutes por time (exigiriam 1 req por jogo) e elenco sem médias individuais; NBA com médias de pontos calculadas dos jogos dos últimos 14 dias, sem rebotes/assistências/lesões (planos pagos). Campos indisponíveis ficam `null` e são ocultados na UI.
- **Uso no produto:** autocompletar "Puxar jogo da agenda" no modal de aposta (jogo, liga, times e sugestão de jogadores) e Radar de Jogos com médias e destaques — base dos filtros personalizados da Etapa 3.

### 2.6 CRM SaaS Admin (`/admin/crm`)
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

---

## 4. Roadmap Priorizado (revisado em 08/12/2026)

A ordem abaixo prioriza ter o **site web redondo para uso diário com dados reais** antes de qualquer automação. O registro via WhatsApp/Telegram (seção 2.2) continua no escopo do produto, mas passa a ser a **última etapa**.

### Etapa 1 — Site Redondo para Teste & Uso Real ✅ (08/12/2026)
- Polimento do `/dashboard` e `/dashboard/analytics` (Raio-X).
- Usabilidade completa de cadastro, **edição**, liquidação e exclusão de apostas e seleções: *Criar Aposta*, *Cashout*, *Void*, *Meio Green/Red* e liquidação perna a perna.
- Gestão de banca: saldo inicial, valor da unidade (`R$` e `u`), saldo atual e valor em jogo.
- Feedback visual claro: loading, erro e estados vazios orientativos; validações com mensagens amigáveis; responsividade no celular.
- KPIs consistentes entre painel e Raio-X (ROI, unidades, taxa no campo vs. bilhete).

### Etapa 2 — APIs Esportivas Gratuitas (Futebol & NBA) com Cache ✅ (concluída em 08/12/2026)
- API-Football (free, 100 req/dia) e BALLDONTLIE (free, 5 req/min) atrás da interface `SportsDataProvider`, com modo demonstração como fallback.
- Cache no PostgreSQL (`SportsEventCache`, `SportsSyncState`, `SportsApiUsage`) com TTL de 8–12h e contador de cota.
- `GET /api/sports/matches` e `GET /api/sports/matches/[id]` protegidos por sessão.
- "Puxar jogo da agenda" no modal de Nova Aposta e aba **Radar de Jogos** (`/dashboard/radar`). Detalhes na seção 2.5.

### Etapa 3 — Motor de Probabilidades Baseado no Perfil & Filtros do Apostador (Próximo passo)
- Cruzamento dos dados externos com o histórico de `BetSelection` do usuário.
- Filtros pessoais: mais/menos escanteios, gols, cartões, linhas e mercados preferidos.
- Probabilidades contextualizadas ao perfil (ex.: "Over 8.5 escanteios do Flamengo em casa: 71% no seu histórico vs. 64% na média externa").

### Etapa 4 (Final / Escala) — Automação WhatsApp & Telegram (`n8n` + IA) ✅ webhook (09/12/2026)
- Ingestão por texto, print e áudio via `POST /api/webhooks/n8n/bet-ingest` (idempotente), com bilhete direcionado à banca do tipster citado.
- Filtros avançados e comandos rápidos pelo chat (resumo, saldo, pendentes, ROI de tipster). Liquidar pelo chat fica para depois.
- Vinculação por telefone, Telegram ID ou código `SAB-XXXX`.
