# PROGRESS.md — Histórico de Entregas e Roadmap

> **Última atualização:** 08/12/2026

## Status Atual: Etapa 1 (Site Redondo para Teste & Uso Real) entregue ✅ — em teste com dados reais

### Roadmap (reorganizado em 08/12/2026, detalhes em `docs/PRD.md` seção 4)
| Etapa | Escopo | Status |
| --- | --- | --- |
| **1** | Site redondo para teste e uso real: `/dashboard` e `/dashboard/analytics`, criar/editar/liquidar/excluir apostas e seleções, gestão de banca (`R$` e `u`), loading/erro/estado vazio | ✅ Entregue em 08/12/2026 (validar no uso diário) |
| **2** | API esportiva externa (jogos, times, jogadores) com camada de cache | ⏳ Próxima |
| **3** | Probabilidades baseadas no perfil do apostador (histórico + dados externos + filtros pessoais) | ⏳ |
| **4** | Automação WhatsApp & Telegram (`n8n` + IA): texto, print, áudio e comandos rápidos | ⏳ Final / escala |

---

## Etapa 1 — Site Redondo para Teste & Uso Real ✅ (08/12/2026)
**Status:** Concluída e validada com `npx prisma generate`, `tsc --noEmit`, `eslint` e `npm run build`.

### Apostas: criar, editar, liquidar e excluir
- **Editar bilhete** (novo): botão **Editar** em cada aposta reaproveita o `NewBetDialog` em modo edição (`PATCH /api/bets/[id]`). Altera stake, odds, odd total, casa, Criar Aposta e seleções (adicionar/remover/corrigir). O resultado já gravado de cada perna é preservado (exibido como selo na seleção) e os campos vindos de outros canais (`sport`, `league`, `homeTeam`, `awayTeam`) não se perdem. A odd total só aparece preenchida quando difere do produto das odds (odd turbinada / Criar Aposta).
- `PATCH /api/bets/[id]`: bilhete com **Meio Green/Meio Red manual** (sem perna "meio") não é mais sobrescrito pelo cálculo das pernas ao editar; os valores são recalculados pela nova stake/odd. Cashout segue mantendo o retorno informado.
- **Liquidar / Resultado**: o botão de bilhete liquidado virou "Resultado". A exclusão saiu do `window.confirm` e passou a ter confirmação dentro do próprio modal ("Manter" / "Excluir").
- Toasts mais claros ("Aposta atualizada. Banca, unidades e Raio-X recalculados."), erro de rede amigável.

### Gestão de banca (`R$` e `u`)
- `PATCH /api/bankrolls/[id]` (novo): nome, saldo inicial e valor da unidade, com validações em português. Opção `recalculateUnits` recalcula `units` de todas as apostas da banca (`stake / unitValue`).
- `BankrollDialog` (botão **Banca** e ícone da carteira no card de saldo): prévia do saldo atual em R$ e em u; ao mudar a unidade, pergunta se recalcula as unidades das apostas antigas (desmarcado por padrão, mantém a stake em u da época).

### Métricas consistentes (`src/lib/metrics.ts`)
- Regras únicas para painel e Raio-X: `selectionOutcome` (GREEN e ½ GREEN = acerto; RED e ½ RED = erro; VOID/pendente fora) e `ticketOutcome` (bilhete liquidado com lucro > 0 = acerto; VOID/pendente fora).
- `computeBankrollMetrics`: saldo = inicial + lucro liquidado; **Em jogo** (stakes pendentes) e **Livre** (saldo − em jogo); ROI = lucro / stake liquidada **sem VOID** (neutro); unidades protegidas contra unidade 0.
- Card "Winrate Real" virou **Acerto no Campo** com a taxa por bilhete ao lado (mesmos números do Raio-X). Lucro negativo agora aparece em vermelho.

### Painel `/dashboard`
- Filtro por status (**Todos / Pendentes (N) / Liquidados**) + tipo de bilhete em select; "Limpar filtros" quando nada bate.
- Pernas expansíveis em cada bilhete ("+N seleções"), com o resultado de cada seleção.
- **Celular**: lista em cartões (odd, stake, resultado, pernas e ações) no lugar da tabela de 8 colunas; coluna Canal só em telas largas.
- Estado vazio orientativo com "Nova Aposta" e "Ajustar saldo e unidade".
- Sidebar: cartão do bot passou a "Bot em breve" (o registro por chat é a Etapa 4) e o plano aparece em português (Teste/Ativo/Pendente/Cancelado).

### Raio-X `/dashboard/analytics`
- Estado vazio com chamada para registrar a primeira aposta.
- Selos de seleção ½ BATEU / ½ ERROU e de bilhete ½ GREEN / ½ RED / VOID (antes apareciam como PENDENTE); tipo do bilhete em português.
- Insight considera amostra pequena (< 10 seleções) e acerto no campo abaixo de 50%.

### Loading e erro
- `src/app/dashboard/loading.tsx` (esqueleto) e `src/app/dashboard/error.tsx` (mensagem amigável + "Tentar de novo" via `unstable_retry`, API do Next 16) para `/dashboard` e `/dashboard/analytics`.

### Próximo passo exato
1. Breno testa a Etapa 1 no dia a dia com dados reais (Supabase) e anota ajustes.
2. **Etapa 2**: escolher o provedor de dados esportivos, modelar cache (tabelas de times/jogadores/jogos ou cache em memória com TTL) e ligar autocomplete no formulário de aposta.
3. Pendências técnicas: seed a partir de `demo-data.ts` para demonstração; mover agregações (KPIs, Raio-X, MRR) para consultas no banco se o volume crescer; múltiplas bancas na interface.

---

## Histórico

### PR #1 — Fundação Completa, Landing Page & Raio-X Estatístico
**Status:** Concluído e validado com `npx prisma generate` e `npm run build`.

#### Entregas realizadas no PR #1:
- **Memória & Documentação:**
  - `CLAUDE.md` na raiz instruindo leitura obrigatória de `docs/PRD.md` e `docs/PROGRESS.md`.
  - `docs/PRD.md` com especificação completa do Salva Aí Bet (Banca `R$`/`u`, WhatsApp/Telegram via n8n, classificação de apostas, Raio-X Estatístico e CRM Admin).
  - `docs/PROGRESS.md` e `.env.example` atualizados.
- **Banco de Dados & Bibliotecas Base (`prisma/schema.prisma` + `src/lib/`):**
  - Modelagem granular PostgreSQL com enums (`Role`, `PlanStatus`, `BetType`, `BetStatus`, `BetSource`, `MediaType`, `MarketCategory`) e models (`User`, `Session`, `Account`, `Verification`, `Subscription`, `Bankroll`, `Bet`, `BetSelection`, `CrmLog`).
  - `src/lib/prisma.ts` (singleton Prisma Client com `@prisma/adapter-pg`).
  - `src/lib/normalize.ts` (`normalizeEntityName` removendo acentos, espaços extras e sufixos `FC`, `CF`, `EC`, `SC`, `AC`).
  - `src/lib/utils.ts` (`cn`, formatação `BRL`, formatação de unidades `u` e cálculos de probabilidade/ROI).
- **Autenticação & Webhooks (`src/lib/auth.ts` + `src/app/api/`):**
  - Better Auth configurado em `src/lib/auth.ts` e `src/app/api/auth/[...all]/route.ts`, com `databaseHooks.user.create.after` gerando `linkCode` (`SAB-XXXX`), `trialEndsAt` (+7 dias) e criando `"Banca Principal"` padrão.
  - `src/app/api/webhooks/n8n/bet-ingest/route.ts` com validação `x-webhook-secret`, idempotência por `externalMessageId`, validação de usuário/assinatura (`TRIAL`/`ACTIVE`), classificação automática (`CRIAR_APOSTA`, `SIMPLES`, `DUPLA`, `TRIPLA`, `MULTIPLA`), normalização, cálculo de `units`, transação Prisma e atualização de `lastInteractionAt`.
  - `src/app/api/webhooks/billing/route.ts` com validação de `BILLING_WEBHOOK_SECRET`, atualização de `User.planStatus`, `Subscription` e registro em `CrmLog`.
- **Frontend Dark Fintech Esportiva (`src/app/` + `src/components/`):**
  - Landing Page (`src/app/page.tsx` + `src/components/landing/`): `Navbar`, `HeroSection`, `HowItWorks`, `FeaturesGrid`, `PricingSection`, `Footer` (aviso +18).
  - Autenticação (`src/app/(auth)/login/page.tsx` e `src/app/(auth)/register/page.tsx`) conectada ao Better Auth.
  - Dashboard Shell (`src/app/dashboard/layout.tsx`) com sidebar, código `SAB-XXXX`, status do bot e navegação para `Visão Geral`, `Raio-X & Probabilidades` e `CRM Admin`.
  - Visão Geral (`src/app/dashboard/page.tsx`) com KPIs (`Banca Principal`, `ROI Geral`, `Winrate Real`, `Unidade Base (u)`) e listagem de bilhetes recentes.
  - Aba Raio-X & Probabilidades (`src/app/dashboard/analytics/page.tsx` + `src/components/analytics/`): `XRayFilterBar`, `ProbabilityCards`, `TopMarketsRanking`, `SelectionHistoryTable`.
  - CRM Admin (`src/app/admin/crm/page.tsx`) com métricas (`Trial`, `Ativos`, `Inativos +5 dias`, `MRR`) e tabela de assinantes.

---

## PR #2 — Banco Real, Sessão/Roles & API de Apostas ✅ (2026-12-08)
**Status:** Concluído e validado com `npx prisma generate` e `npm run build`. Aplicado na pasta oficial do projeto.

### Painel, Raio-X e CRM lendo o PostgreSQL ✅ (2026-12-08)
- `src/lib/view-types.ts`: formatos serializáveis (`BankrollView`, `BetView`, `SelectionView`, `SubscriberView`). `demo-data.ts` mantém aliases `Demo*` e fica sem uso nas telas (base para seed).
- `src/lib/session.ts`: `getCurrentSession` (cache por request), `requireUser`, `requireAdmin` (checagem defensiva nas pages; a proteção principal fica nos layouts).
- `src/lib/queries/bets.ts`: `getDefaultBankroll` e `getUserBets` (Bet + BetSelection, Decimal -> number, `ticketReason` derivado das pernas RED do bilhete).
- `src/lib/queries/crm.ts`: `getCrmSubscribers` (assinatura mais recente, apostas 30d via `_count`, MRR só de contas e assinaturas ACTIVE; planos "anual" divididos por 12).
- Pages viraram Server Components: `/dashboard` -> `DashboardOverview`, `/dashboard/analytics` -> `XRayView`, `/admin/crm` -> `CrmView` (componentes cliente com a mesma UI). Estado vazio quando o usuário não tem apostas.
- Validado: `npx prisma generate`, `tsc --noEmit`, `eslint` e `npm run build` sem erros. Ainda não testado contra um Postgres com dados.

### Proteção de rotas e roles ✅ (2026-12-08)
- `src/proxy.ts`: checagem otimista por cookie; sem cookie em `/dashboard/*` ou `/admin/*` redireciona para `/login?next=<rota>`.
- `src/app/dashboard/layout.tsx`: Server Component com `auth.api.getSession`; sem sessão → `/login`. Passa nome, e-mail, `linkCode`, `planStatus` e `isAdmin` reais ao `DashboardShell`.
- `src/app/admin/layout.tsx`: exige sessão e `role === "ADMIN"` (não admin → `/dashboard`). Renderiza o `DashboardShell` para todo `/admin/*`.
- `src/app/(auth)/layout.tsx`: sessão válida em `/login` e `/register` → `/dashboard` (feito no servidor para evitar loop com cookie expirado).
- `login/page.tsx`: após login volta para `?next=` (só caminhos internos).
- `DashboardShell`: item "CRM Admin" só para admin; sem dados fictícios por padrão.
- `src/lib/auth.ts`: em produção lança erro se `BETTER_AUTH_SECRET` não estiver definido (exceto durante `next build`).
- Para promover um admin: `UPDATE "User" SET role = 'ADMIN' WHERE email = '...';`

### API de apostas pelo site ✅ (2026-12-08)
- `src/lib/api-session.ts`: `requireApiUser()` (sessão via `auth.api.getSession` + plano do banco, responde 401 em JSON), `hasActivePlan()` (mesma regra do webhook n8n).
- `src/lib/bets.ts`: validação de seleções com `normalizeEntityName()`, `deriveSettlement()` (status do bilhete derivado das pernas), `manualSettlement()` (CASHOUT/forçado) e `recalculateBet()`.
- `GET /api/bets`: lista paginada do usuário com filtros `status`, `type`, `source`, `bankrollId`, `marketCategory`, `team`, `player`, `from`, `to`, `page`, `pageSize` (máx. 100).
- `POST /api/bets`: bilhete manual (`WEB`/`MANUAL`), classifica tipo, calcula `units`/`potentialReturn`, `totalOdd` = produto das odds quando omitida (fora de Criar Aposta), aceita pernas já liquidadas, `CrmLog` `BET_CREATED_WEB`. Plano inativo/trial expirado → 403.
- `GET | PATCH | DELETE /api/bets/[id]`: detalhe, edição (stake, odd, casa, banca, `selections` substitui todas) com recálculo completo, exclusão com `CrmLog` `BET_DELETED_WEB`.
- `PATCH /api/bets/[id]/settle`: `{ selections: [{ id, status }], status?, cashoutReturn? }`. `CASHOUT` exige `cashoutReturn`; `"AUTO"` volta a derivar das pernas.
- `PATCH /api/selections/[id]`: `{ status }` liquida uma perna e devolve o bilhete recalculado.
- **Regra de liquidação:** perna `RED` → bilhete `RED`; alguma `PENDING` → `PENDING`; todas `VOID` → `VOID`; todas `GREEN` → `totalOdd`. Com `VOID`/`HALF_*` a odd efetiva é o produto (GREEN = odd, VOID = 1, HALF_GREEN = (1+odd)/2, HALF_RED = 0,5); em múltipla sem odd por perna responde 422 pedindo status manual. `CASHOUT` mantém o valor manual.
- Validado com `prisma generate`, `npm run build`, `eslint` e testes manuais contra PostgreSQL local (cadastro real Better Auth, criação, liquidação, cashout, filtros, isolamento entre usuários).

---

## PR #3 — Tela de Apostas e Liquidação por Seleção no Painel ✅ (2026-12-08)
**Status:** Concluído e validado com `npx prisma generate`, `tsc --noEmit`, `eslint` e `npm run build`.

- `src/lib/settlement.ts`: `deriveSettlement`, `round2` e `BetValidationError` saíram de `src/lib/bets.ts` para um módulo sem Prisma em runtime (usado pela API e pela prévia no painel). `bets.ts` reexporta, a API não mudou.
- `src/lib/bet-ui.ts`: rótulos (tipo, categoria, status), `parseDecimal` (aceita vírgula: `8,5`, `1.234,50`) e `readApiError`.
- `src/components/bets/Modal.tsx`: modal base (Esc/clique fora fecha, trava scroll, bottom-sheet no celular).
- `src/components/bets/NewBetDialog.tsx` (botão **Nova Aposta** no `/dashboard`, `POST /api/bets`):
  - 1..30 seleções com Jogo, Time/Jogador (alternável), Categoria (Escanteios, Gols, Cartões, Resultado, Jogadores, Handicap, Outros), Mercado opcional (vazio gera `"Escanteios 8.5 - Flamengo"`), Linha e Odd.
  - **Criar Aposta / Bet Builder**: um único Jogo para todas as pernas, odd por perna opcional e odd total obrigatória (exige 2+ seleções; com 1 vira Simples).
  - Rodapé ao vivo: tipo (Simples/Dupla/Tripla/Múltipla/Criar Aposta), odd total (produto das odds ou valor digitado para odd turbinada), retorno potencial, lucro e unidades (`stake / unitValue`).
- `src/components/bets/SettleBetDialog.tsx` (botão **Liquidar** em pendentes e **Corrigir** em liquidados):
  - Status por seleção: Green, Red, Void, ½ Green, ½ Red, Pendente (+ atalhos "Todas Green/Red"). As pernas são sempre gravadas, então uma perna Green num bilhete Red alimenta o Raio-X.
  - Resultado do bilhete: **Pelas seleções** (`status: "AUTO"`), **Cashout** (valor retornado obrigatório), **Meio Green**, **Meio Red** (`PATCH /api/bets/[id]/settle`).
  - Prévia de status, retorno e lucro (R$ e u) com a mesma regra da API.
  - Múltipla com perna VOID/meio e sem odd por perna (o 422 da API): o painel destaca as pernas sem odd e pede a odd delas, ou um resultado manual (Cashout/Meio). Com odds informadas, grava via `PATCH /api/bets/[id]` (substitui as pernas com status + odd) e, se o bilhete estava em cashout, volta para `AUTO`.
  - Excluir bilhete (`DELETE /api/bets/[id]`) com confirmação.
  - Após cada mutação: `toast` + `router.refresh()`.
- `DashboardOverview`: botão Nova Aposta, coluna Ações e pílulas `½ GREEN` / `½ RED`.

---

> O antigo "PR #4" (edição de bilhete, seed e testes com dados reais) foi absorvido pela Etapa 1 acima; seed e agregações no banco ficaram como pendências técnicas.
