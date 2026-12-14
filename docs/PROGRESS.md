# PROGRESS.md — Histórico de Entregas e Roadmap

> **Última atualização:** 09/12/2026 (Planos Free vs. Pagante, Vitrine e Admin)

## Status Atual: Planos Free/Pagante com bloqueio D+1, vitrine `/conteudos` e `/admin` com abas ✅ — próximo: `prisma db push` de limpeza após o deploy, preencher `src/lib/legal.ts`, `BETTER_AUTH_SECRET`, fluxo no n8n e Etapa 3D

### Roadmap (reorganizado em 08/12/2026, detalhes em `docs/PRD.md` seção 4)
| Etapa | Escopo | Status |
| --- | --- | --- |
| **1** | Site redondo para teste e uso real: `/dashboard` e `/dashboard/analytics`, criar/editar/liquidar/excluir apostas e seleções, gestão de banca (`R$` e `u`), loading/erro/estado vazio | ✅ Entregue em 08/12/2026 (validar no uso diário) |
| **2** | APIs esportivas gratuitas (API-Football + BALLDONTLIE) com cache no PostgreSQL, agenda no modal e Radar de Jogos | ✅ Entregue em 08/12/2026 |
| **3** | Motor de probabilidades baseado no perfil e nos filtros do apostador (histórico + dados externos) | 🟡 3A, 3B e 3C entregues em 09/12/2026 (perfil + aderência no Radar; múltiplas bancas + Auditoria de Tipsters; Painel Super Admin); 3D próxima |
| **4** | Automação WhatsApp & Telegram (`n8n` + IA): texto, print, áudio e comandos rápidos | ✅ Webhook entregue em 09/12/2026 (fluxo n8n a montar) |

---

## Confronto: Ver Confronto, Próximos Jogos & Gating de Tipsters ✅ (09/12/2026)
- Radar: busca por time/liga já existia; botão dos cards renomeado para **Ver Confronto** (`/dashboard/radar/[matchId]`).
- Confronto: nova seção **Próximos jogos** de cada time via `getUpcomingForMatch` (`sports-providers/service.ts`), lida só do `SportsEventCache` (zero cota, funciona em DEMO).
- Médias por esporte (gols no Futebol, pontos na NBA), últimos jogos, H2H, aderência e "Apostar neste jogo" pré-preenchido já existiam.
- `/dashboard/tipsters` agora exige acesso pago (`PaidFeatureGate` `MULTI_BANKROLL`); Free/Blocked veem aviso de upgrade/bloqueio. Radar, Confronto e 2ª banca já eram gated.
- Bancas (`Bankroll` PERSONAL/TIPSTER, seletor no `/dashboard`, banca ao salvar aposta) já vinham da Etapa 3B; sem mudança de schema.

## Planos Free vs. Pagante, Vitrine & Admin ✅ (09/12/2026)
- **Schema:** `Plan` FREE/PAID + `BillingCycle` (MONTHLY/ANNUAL), `subscriptionStatus` (FREE/ACTIVE/BLOCKED/CANCELED), `currentPeriodEnd`, `blockedAt`, `blockReason` e model `CatalogProduct`; dados migrados por `prisma/sql/2026-12-09-billing-v2.sql` (aditivo, já aplicado no Supabase). `planStatus` saiu do schema: rodar `npx prisma db push` só depois do deploy (remove a coluna e PRO/ANNUAL do enum).
- **Acesso** `src/lib/billing/`: `evaluateAccess` (D+1 em Brasília, teste de 7 dias via `trialEndsAt`, admin sempre liberado), `resolveAccess`/`sweepOverdueSubscriptions` gravam BLOCKED + `CrmLog` `SUBSCRIPTION_BLOCKED_OVERDUE`, mensagem padrão para site e chat. Pago: bot, Radar, análise, 2ª banca em diante e conteúdos inclusos; Free mantém painel, registro manual e Raio-X.
- **Vitrine:** `/conteudos` pública com filtros (Livros/Cursos/Materiais), cards com capa https, benefícios, preço e CTA ("Acessar" para assinantes em itens inclusos); seção na home (ISR 5 min) e links na Navbar, rodapé e sidebar.
- **Admin `/admin`:** aba Assinantes & Bloqueios (cards de pagantes, bloqueados D+1, Free e MRR anual ÷ 12; tabela com vencimento, data/motivo do bloqueio; Ativar/Renovar, Bloquear com motivo, Desbloquear, +7 dias, Editar, Free/Cancelar) e aba Livros & Cursos (CRUD, publicar/ocultar, ordenar) em `/api/admin/catalog`. Billing webhook e bot n8n usam a mesma regra.
- **Validação:** `prisma generate`, `tsc`, `eslint` e `npm run build` ok; regra D+1 testada (23:59 x 00:00 de Brasília) e APIs/telas testadas em `next start` com contas e produtos de teste no Supabase (apagados depois).

---

## Análise Profunda de Confronto ✅ (09/12/2026)
- **Dados:** `getMatchHistory` em cada adaptador (API-Football `/fixtures?team&last` com fallback para a temporada + `/fixtures/headtohead`; BALLDONTLIE só `/v1/games` em 2 req; DEMO determinístico e coerente com as médias), tipos `TeamGame`/`MatchHistoryRaw` em `types.ts`.
- **Cache:** histórico em `SportsEventCache.rawStatsJson.history` (sem migração; TTL 8–12h, 7 dias se encerrado, 2h se parcial), preservado nas novas sincronizações, + memória 10 min; sem chave/cota cai nas médias da temporada em cache com aviso.
- **Cálculo puro** `src/lib/analytics/matchup.ts`: médias feitos/sofridos/total, últimos 5, aproveitamento, sequência, casa/fora, over da linha de referência, ambos marcam, H2H, projeção simples e até 6 tendências; `matchup-data.ts` junta com a aderência (`matchProfile`).
- **API e telas:** `GET /api/sports/matches/[id]/analysis` e `/dashboard/radar/[matchId]` (cabeçalho A x B, aderência, cards de médias, comparação, projeção, tendências, últimos jogos, H2H e "Apostar neste jogo" com `NewBetDialog` pré-preenchido); card do Radar ganhou "Análise do confronto".
- **Validação:** `prisma generate`, `tsc --noEmit`, `eslint` e `npm run build` ok; testado em servidor local (DEMO) com usuário de teste no Supabase (apagado depois), API, tela e modal de aposta. Falta validar com chaves reais (custo de até 5 req por confronto na API-Football).

---

## Auditoria de Segurança & LGPD ✅ (09/12/2026)
- **Dependências:** `next` 16.2.6 → 16.5.1 (+ `eslint-config-next`), `better-auth` 1.7.30 e transitivas via `npm audit fix` (havia RCE crítica no Next). Restante do `npm audit` listado no relatório da thread.
- **Headers:** `next.config.ts` com CSP, `X-Frame-Options DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP, HSTS, sem `X-Powered-By`; `/api/*` com `Cache-Control: no-store`.
- **Bot:** `whatsappPhone`/`telegramId` com `input: false` no Better Auth (o cliente não grava mais o número de outra pessoa); `SAB-XXXX` gerado com Web Crypto; freio de força bruta no `vincular` (5 erros/h por remetente, contador na tabela `Verification`, `src/lib/n8n/link-throttle.ts`); segredo comparado por SHA-256 + `timingSafeEqual` (`src/lib/webhook-security.ts`).
- **Billing webhook:** Zod no payload, comparação de segredo em tempo constante, `metadata` do gateway guardado como texto de até 2 KB (antes era espalhado no `CrmLog`), resposta sem e-mail.
- **Validação:** `src/lib/bet-input.ts` (Zod) em `POST/PATCH /api/bets`, `settle` e `selections` (`receiptUrl` só http/https, tamanhos máximos); textos de seleção limitados a 160 caracteres; `/api/profile/betting` com 500 genérico; `?next=` do login bloqueia `/\`.
- **LGPD:** `/privacidade` e `/termos` (dados do controlador/DPO em `src/lib/legal.ts`, **a preencher**), aceite + 18 anos no cadastro, links no rodapé (saiu o link público do CRM Admin). `/dashboard/conta` (item "Minha Conta"): corrigir nome, exportar JSON (`GET /api/account/export`), desvincular WhatsApp/Telegram (`DELETE /api/account/channels`) e excluir conta com senha (`deleteUser` do Better Auth, cascade no schema; Super Admin bloqueado).
- **Validação:** `prisma generate`, `tsc --noEmit`, `eslint` e `npm run build` ok.

---

## Etapa 4 — WhatsApp & Telegram via n8n + IA ✅ (09/12/2026)
- **Webhook** `POST /api/webhooks/n8n/bet-ingest` reescrito (`src/lib/n8n/`): header `X-N8N-SECRET` (legado `x-webhook-secret`, comparação em tempo constante), contrato Zod com `channel`/`sender`/`mediaType`/`text`/`bet`, formato antigo do PR #1 ainda aceito; toda resposta traz `action` + `reply` pronto para o chat.
- **Usuário e plano:** WhatsApp por telefone (tolera +55, sem DDI, sem 9º dígito, `@s.whatsapp.net`), Telegram por `from.id`, vínculo por `vincular SAB-XXXX` (`CrmLog` `BOT_LINKED`); só ACTIVE/TRIAL no prazo usa o bot. Dedupe por `externalMessageId` (inclusive corrida P2002) e por conteúdo (mesma stake/odd/seleções em 30 min).
- **Bilhete:** seleções normalizadas, odd total = produto das odds quando omitida, stake em R$ ou u, `confidence < 0,6` / sem stake / sem odd viram 422 com pergunta; tipster citado (dica da IA → encaminhado de → texto) leva à `Bankroll` TIPSTER certa, desconhecido cai na padrão com aviso.
- **Comandos:** `resumo hoje|ontem|semana|mes|geral`, `saldo`, `pendentes`, `roi tipster X`, `roi`, `tipsters`, `ajuda` (mesmas regras de `computeBankrollMetrics`/`computeTipsterAudit`, fuso de Brasília). Contrato, filtros do n8n, prompt da IA e respostas em `docs/N8N_WORKFLOW.md`.
- **Validação:** `tsc --noEmit`, `eslint` e `npm run build` ok; 30 cenários no `next dev` contra o Supabase com usuário de teste (apagado). Próximo: montar o fluxo no n8n com WhatsApp/Telegram reais, trocar "Bot em breve" da sidebar pelo status do vínculo e seguir para a 3D.

---

## Etapa 3C — Painel Super Admin `/admin` ✅ (09/12/2026)
- **Schema & role:** `User` ganhou `plan` (enum `Plan`: `FREE`/`PRO`/`ANNUAL`, default FREE) e `planPrice` (Float, valor do ciclo: mensal no PRO, anual no ANNUAL); `PlanStatus` ganhou `INACTIVE` (mantidos `TRIAL`/`ACTIVE`/`PAST_DUE`/`CANCELED` do webhook de billing, que agora também grava `plan`/`planPrice`). `db push` aditivo no Supabase. `ADMIN_EMAIL` (lista por vírgula) promove a ADMIN no cadastro e, para contas existentes, no próximo acesso (`resolveRole` em `src/lib/admin.ts`).
- **Proteção:** `/admin` no layout (sessão + ADMIN), `/api/admin/*` com `requireApiAdmin` (401 sem sessão, 403 sem role) e o `proxy.ts` respondendo 401 JSON sem cookie. Admin não rebaixa a si mesmo nem conta do `ADMIN_EMAIL`; toda edição grava `CrmLog` `ADMIN_USER_UPDATED`.
- **APIs:** `GET /api/admin/overview` (usuários, ativos, MRR com regra única `monthlyRevenue` em `src/lib/plans.ts`: anual ÷ 12, também usada no `/admin/crm`; total de apostas; cota de hoje via `getSportsApiUsageToday` do contador `SportsApiUsage` da Etapa 2), `GET /api/admin/users` (`q`, `plan`, `status`, `role`, paginação) e `PATCH /api/admin/users/[id]` (`plan`, `planStatus`, `role`, `planPrice`, `extendTrialDays`; preço de tabela PRO 49,90/mês e ANNUAL 478,80/ano quando omitido).
- **UI `/admin` (item "Super Admin" na sidebar):** 5 cards (Usuários, Ativos, MRR com parcela anual, Apostas Totais, Cota Gratuita API-Football/BALLDONTLIE com barra e aviso de modo demo) e tabela de clientes com busca, filtro por plano/status, Ativar/Desativar, "+7 dias" (liberar acesso) e Editar (plano, status, preço, role).
- **Validação:** `prisma generate`, `tsc --noEmit`, `eslint` e `npm run build` ok; APIs testadas no `next dev` com contas de teste no Supabase (401/403/422/400/404, MRR anual 478,80 → 39,90, desativar, +7 dias), apagadas depois. Falta clicar a tela logado no navegador. Próximo (3D): probabilidade "no seu histórico vs. média externa" por mercado/linha no Raio-X.

---

## Etapa 3B — Múltiplas Bancas & Auditoria de Tipsters ✅ (09/12/2026)
- **Schema:** `Bankroll` existente ganhou enum `BankrollType` (`PERSONAL`/`TIPSTER`), `tipsterName` e `subscriptionCost` (Decimal, default 0); `Bet.bankrollId` segue obrigatório porque todas as apostas já estavam na banca padrão. `db push` sem perda de dados.
- **APIs:** `GET/POST /api/bankrolls` e `PATCH/DELETE /api/bankrolls/[id]` com sessão + Zod (`src/lib/bankrolls.ts`); troca de padrão, limite de 20 bancas, bloqueio de excluir a última e, ao excluir, bilhetes movidos (unidades recalculadas) ou apagados. `GET /api/bets?bankrollId=<id|all>`.
- **Painel e Raio-X:** `BankrollSwitcher` no topo (cookie `sab_bankroll`, `?banca=` na URL vence) com "Todas as Bancas"; criação/edição/exclusão no `BankrollDialog`; Nova Aposta (painel e Radar) escolhe em qual banca salvar e permite mover o bilhete na edição.
- **Auditoria `/dashboard/tipsters`:** bancas lado a lado com bilhetes, winrate, ROI, lucro em R$ e u, maior sequência de RED, custo do VIP (mensal × meses desde a criação) e lucro líquido, com veredito (menos de 10 bilhetes liquidados = "Poucos dados").
- **Validação:** `tsc --noEmit`, `eslint` e `npm run build` ok; CRUD, filtros, exclusão e telas testados no `next dev` com usuário de teste no Supabase (apagado depois). Próximo (3C): probabilidade "no seu histórico vs. média externa" por mercado/linha no Raio-X.

---

## Etapa 3A — Perfil do Apostador + Aderência no Radar ✅ (09/12/2026)
- **Schema:** enum `BetDirection` (`OVER`/`UNDER`/`BOTH`) e `UserBettingProfile` 1:1 com `User` (esportes, mercados, direção, odd mín./máx., ligas, times, `minSampleSize` default 3); `prisma generate` + `db push` no Supabase.
- **Motor puro** `src/lib/analytics/profile-matcher.ts`: nota 0–100 (esporte 15, liga 15, times 20, mercados vs. médias e direção 30, histórico 20), selo `ALTA_ADERENCIA` (≥70) / `MODERADA` (≥45) / `FORA_DO_PERFIL`, até 4 sinais objetivos e sugestão de mercado; winrate real de `BetSelection` liquidadas (GREEN/½ GREEN acerto, RED/½ RED erro, VOID fora), recorte times do jogo → mercados favoritos → esporte, filtrado pela faixa de odd, com aviso abaixo de `minSampleSize`. Carga no servidor em `profile-data.ts`.
- **APIs:** `GET/PUT /api/profile/betting` (sessão + Zod, nomes deduplicados por `normalizeEntityName`); `GET /api/sports/matches` devolve `insight` por jogo, `profile`, `totalMatches` e aceita `onlyHighMatch=true`.
- **UI `/dashboard/radar`:** Tour colapsável em 3 passos (estado salvo no navegador), form compacto "Meu Perfil" (chips + ligas/times sugeridos da agenda), filtro "Só alta aderência", e nos cards selo + barra de aderência, acerto histórico, sinais e "Apostar neste jogo" abrindo o `NewBetDialog` com jogo, times e mercado/linha sugeridos. Modo DEMO segue sem chaves.
- **Validação:** `tsc --noEmit`, `eslint` e `npm run build` ok; motor testado com a agenda DEMO e histórico simulado. Falta clicar o fluxo logado no navegador. Próximo (3B): probabilidade "no seu histórico vs. média externa" por mercado/linha no Raio-X.

---

## Etapa 2 — APIs Esportivas Gratuitas (Futebol & NBA) + Cache Inteligente ✅ (08/12/2026)
**Status:** Concluída e validada com `npx prisma generate`, `npx prisma db push` (Supabase), `tsc --noEmit`, `eslint` e `npm run build`. Service testado contra o Supabase em modo demonstração (1ª leitura grava o cache; a seguinte sai do banco) e adaptadores testados com respostas simuladas no formato das APIs. **Ainda não testado com chaves reais** (o `.env` não tem `API_FOOTBALL_KEY` nem `BALLDONTLIE_API_KEY`).

### Regra de custo
Só planos 100% gratuitos: API-Football/API-Sports (100 req/dia, reset 00:00 UTC = 21h de Brasília) e BALLDONTLIE (5 req/min; Teams, Players, Games). Nenhum endpoint pago é chamado.

### Schema (`prisma/schema.prisma`)
- Enums `SportType` (`FOOTBALL`, `NBA`), `SportsProvider` (`API_FOOTBALL`, `BALLDONTLIE`, `MOCK`), `SportsEventStatus` (`SCHEDULED`, `LIVE`, `FINISHED`).
- `SportsEventCache`: campos pedidos + `eventDate` (dia em Brasília, usado no filtro por data). Único por `(provider, sport, externalEventId)`. `rawStatsJson` = `{ stats: { home, away, note, fetchedAt }, providerMeta }` (ids de time/liga/temporada para enriquecer depois); `playersJson` = `NormalizedPlayerStat[]` (`null` = elenco ainda não buscado).
- `SportsSyncState` (marca a sincronização de cada esporte/dia, mesmo sem jogos) e `SportsApiUsage` (contador diário por provedor). Ambos extras ao pedido, necessários para o controle de cota.

### Provedores (`src/lib/sports-providers/`)
- `types.ts`: `SportsDataProvider`, `NormalizedMatch`, `NormalizedTeamStats` (gols, escanteios pró/contra, cartões, chutes, pontos, rebotes, assistências, bolas de 3, forma), `NormalizedPlayerStat` (status de disponibilidade + médias), `ProviderLimitError`.
- `api-football.adapter.ts`: `/fixtures?date` (1 req traz o dia todo, filtrado para as ligas acompanhadas, configuráveis por `API_FOOTBALL_LEAGUES`), `/teams/statistics` (gols e cartões por jogo, forma), `/injuries?fixture` e `/players/squads` só ao abrir o jogo. Lê `errors` do corpo e o header `x-ratelimit-requests-remaining`.
- `balldontlie.adapter.ts`: `/v1/games?dates[]` (rodada), `/v1/games?start_date&end_date` (1–2 req para médias de pontos feitos/sofridos e forma dos últimos 14 dias de todos os times) e `/v1/players?team_ids[]` no detalhe.
- `fallback.adapter.ts`: agenda determinística por data (Brasileirão, Premier League, La Liga, NBA) com médias completas e jogadores de nomes fictícios (para não atribuir números falsos a pessoas reais). Sai como `MOCK` e aparece com selo DEMO.
- `service.ts`: `listMatches` e `getMatchDetail`.
  - TTL de 10h (`SPORTS_CACHE_TTL_HOURS`, limitado a 8–12h); dia passado com tudo encerrado fica 7 dias; demonstração 1h.
  - API-Football: reserva de 5 req/dia, teto de 7 req por sincronização (agenda + médias de até 3 jogos priorizados por liga) e 5 por detalhe; contador em `SportsApiUsage` ajustado pelo header do provedor.
  - BALLDONTLIE: janela deslizante de 5 req/min em memória; 429 vira `ProviderLimitError`.
  - `forceRefresh` só se a última sincronização tiver mais de 30 min. Uma nova sincronização reaproveita médias/elencos já pagos.
  - Falha ou cota esgotada: mantém o cache real antigo (+1h e aviso); sem cache, cai no modo demonstração. Lock por chave evita sincronizações duplicadas simultâneas. Limpa jogos com mais de 30 dias.

### Endpoints (sessão obrigatória via `requireApiUser`)
- `GET /api/sports/matches?sport=FOOTBALL|NBA|ALL&date=AAAA-MM-DD&search=&refresh=1`: datas até 7 dias antes/depois de hoje; devolve `matches` e `sources` (provedor, demo ou real, horário da sincronização, cota usada e aviso).
- `GET /api/sports/matches/[id]`: médias dos times + jogadores; na primeira abertura busca elenco no provedor (sob teto de cota) e grava no cache.

### UI
- **Modal Nova Aposta**: botão **Agenda** ao lado do campo Jogo (em cada seleção e no jogo do Criar Aposta) abre "Puxar jogo da agenda" (Futebol/NBA, Ontem/Hoje/Amanhã/+2, busca). Escolher preenche `matchName` e grava `sport` (Futebol/Basquete), `league`, `homeTeam` e `awayTeam` na seleção. O campo Time sugere os dois times; em Jogador (ou categoria Jogadores) sugere o elenco do jogo (`datalist`, sem travar a digitação). Editar o jogo à mão desfaz o vínculo.
- **Radar de Jogos** (`/dashboard/radar`, item novo na sidebar): navegação por dia, filtro Todos/Futebol/NBA, busca, jogos agrupados por liga com placar/status, tabela de médias Casa x Fora (linhas indisponíveis no free ficam ocultas, melhor lado em verde), forma recente (V/E/D), destaques de jogadores, lista de elenco com lesionados/dúvidas e botão Atualizar. Selo por esporte: "dados reais em cache" (verde) ou "modo demonstração" (âmbar), com cota usada.
- `src/lib/sports-ui.ts`: rótulos, formatação de horário (Brasília) e cache do detalhe no navegador.

### Limitações conhecidas do plano gratuito
- Futebol: sem escanteios e chutes por time (custariam 1 req por jogo) e sem médias individuais de jogadores; médias de times só para os jogos priorizados de cada sincronização ou quando o jogo é aberto. Se o free não cobrir a temporada atual em `/teams/statistics`, o jogo fica só com a agenda e uma observação.
- NBA: sem rebotes/assistências/bolas de 3, lesões e médias por jogador (endpoints pagos). `/v1/players?team_ids[]` pode incluir ex-jogadores do time (o free não tem `players/active`).
- Placar ao vivo atualiza só a cada sincronização (cache de 8–12h, pensado para pré-jogo).

### Próximo passo exato (Etapa 3 — Motor de Probabilidades Baseado no Perfil & Filtros do Apostador)
1. Breno cria as contas gratuitas, coloca `API_FOOTBALL_KEY` e `BALLDONTLIE_API_KEY` no `.env` e confere o Radar com dados reais (selo verde).
2. Modelar filtros pessoais (mercados, linhas e times preferidos; mais/menos escanteios, gols, cartões, pontos) salvos por usuário.
3. Cruzar `BetSelection` (histórico do usuário, por `normalizedTeamName`/`normalizedPlayerName`/`marketCategory`/`lineValue`) com as médias de `SportsEventCache` e exibir no Radar e no Raio-X a probabilidade "no seu histórico vs. média externa".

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

### Salvar por Imagem/Print + Funil Free (Avulso x Banca Definida) ✅ (2026-12-12)
- `src/lib/bet-image.ts` + `POST /api/bets/extract-image` (multipart `file`, PNG/JPG/WEBP/GIF até 5 MB): Claude (`@anthropic-ai/sdk`, structured outputs) lê o bilhete e devolve rascunho com pernas de Futebol/NBA (props de jogador pontos/rebotes/assistências/PRA viram uma perna cada), odd, stake, casa e avisos; limite `BET_IMAGE_DAILY_LIMIT` (padrão 30/24h via `CrmLog BET_IMAGE_READ`). Nada é gravado sem revisão.
- Sem `ANTHROPIC_API_KEY` (ou falha/leitura parcial) a rota responde 503/422 com `code` e o painel cai no preenchimento manual; leitura parcial destaca o que falta. NBA sem schema novo: `sport "Basquete"`, `playerName`, `JOGADORES`, `market "Pontos: Mais de 24.5"`, `lineValue`.
- Painel: botão **Salvar por print** (abre direto no upload/foto/Ctrl+V) e atalho "Tem o print?" no Nova Aposta; `POST /api/bets` aceita `fromImage` e grava `mediaType IMAGE`.
- Funil Free: `PlayStyleDialog` (auto para FREE/TRIAL que não respondeu) + `PUT /api/onboarding/style` (`AVULSO` → saldo 0 e 1u = entrada típica; `BANCA` → saldo = banca e 1u = stake; `SKIP`), escolha em `CrmLog ONBOARDING_STYLE`, chip "Estilo de jogo · alterar" no painel. Sem mudança de schema nem `db push`.

### Leitura por imagem com Gemini (Google AI Studio) ✅ (2026-12-12)
- `src/lib/bet-image.ts`: provedor Gemini via REST `generateContent` (`GEMINI_API_KEY`, `GEMINI_MODEL` opcional, padrão `gemini-3.5-flash-lite`, nível gratuito) com JSON mode + `responseSchema` e validação Zod do mesmo schema do Claude (esporte, jogo, mercado, linha, odd, stake, casa, pernas NBA pontos/rebotes/assistências/PRA).
- Ordem: Gemini primeiro (ou `BET_IMAGE_PROVIDER=anthropic`); com as duas chaves, o outro provedor tenta quando o primeiro falha, bate limite (429) ou a chave/modelo é inválido. Imagem ilegível não troca de provedor.
- Sem chave válida, limite ou falha: resposta 503/429/422/502 com `code`, e o modal abre o formulário manual com o aviso (não fica preso na tela do print).
- `.env.example`: `GEMINI_API_KEY` (grátis no AI Studio) e `GEMINI_MODEL` ao lado de `ANTHROPIC_API_KEY`/`ANTHROPIC_MODEL`. Sem schema novo nem `db push`.

### Avulso por porcentagem com vários aportes no dia ✅ (2026-12-12)
- Avulso sem unidade: cada aposta mostra **% do saldo** (stake ÷ saldo disponível na hora, gravado) e **% do dia** (stake ÷ saldo de ontem + aportes do dia, vivo); sem base o valor é "—". Cálculo em `src/lib/avulso.ts`.
- Persistência sem schema novo (`src/lib/avulso-server.ts`): aportes em `CrmLog AVULSO_DEPOSIT` e peso em `CrmLog AVULSO_BET`; stake, odd, seleções e retorno seguem em `Bet`/`BetSelection`. Rotas `GET|POST /api/avulso/deposits` e `DELETE /api/avulso/deposits/[id]`; site e bot gravam o peso na mesma transação do bilhete.
- Trocar Avulso ↔ Banca Definida não apaga aportes, percentuais, saldo inicial nem unidade. Bilhetes anteriores ao Avulso aparecem como "Fora dos aportes".
- **Revisão (12/12):** Gemini validado com a chave real (futebol e NBA pela rota, com bilhetes sintéticos); resposta inválida, tempo esgotado ou erro que não é da imagem agora passa para o Claude, com 55s divididos entre os provedores.
- **Revisão (12/12):** cartão Saldo Avulso e comando `saldo` do bot contam só o que está nos aportes; "Fora dos aportes" igual em todas as telas; bilhetes em cartões abaixo de 1280px e cabeçalho sem quebra.

### Raio-X: funil por linha e jogador ✅ (2026-12-13)
- `src/lib/analytics/xray.ts` (puro, sem schema novo): lê mercado e linha do texto e de `lineValue`; `15+`, `Mais de 14.5` e linha 15 sem direção são a mesma linha. Busca aceita `15`, `15+ pontos`, `menos de 8,5`, `-1,5` e faixa `10-20`, com critério exata/maior/menor.
- Filtros combináveis: linha, mercado, jogador, resultado (Todos/Acertos/Erros), 7 ordenações e mínimo de entradas. O filtro de resultado define quem aparece; a taxa continua sobre acertos + erros (VOID, pendente e cashout fora).
- `LineComparison` (por linha ou mercado) e `PlayerRanking` (maior assertividade x não estão batendo, com cada acerto e erro por linha). R$ e % contam cada bilhete uma vez por grupo.

### Raio-X: estilo do jogador, médias e assertividade ✅ (2026-12-14)
- Estilo por jogador (mercado predominante e fatia das entradas) e painel "Estilo e médias por mercado" (`PlayerAveragesPanel`): acerto, linha média e resultado por bilhete do jogador x média, sem mexer no schema.
- Destaques "Quem mais acerta", "Quem mais erra" e "Quem não bate"; menos de 5 seleções liquidadas mostra "amostra pequena" e perde prioridade. Sem outro jogador no mercado não há comparação.
- Isolamento revisado e testado com duas contas (banca alheia na URL e no cookie, API e sem login); o Raio-X não lê `demo-data` nem usa cache. `src/lib/log.ts` tira dados da aposta dos logs de erro.

### Raio-X: bilhetes múltiplos e jogador por mercado ✅ (2026-12-14)
- Origem dos dados: o Raio-X só lê apostas gravadas no banco pelo usuário logado (nenhuma amostra injetada). A lista granular, que crescia a cada perna, virou "Histórico de seleções" recolhido e paginado.
- `src/lib/analytics/multiples.ts` + `MultiplesFunnel`: visão geral, quanto faltou nos perdidos e mercados que derrubam, e cada bilhete com placar ("3 de 5") e pernas por jogo. Anulada e pendente ficam fora do placar, com aviso.
- Jogador com cartões por mercado (Pontos, Rebotes, Assistências, Bolas de 3, PRA e outros) que filtram as linhas; "2+ bolas de 3" e "15 pontos ou mais" agora são lidos com a linha certa.
- Fallback: múltipla salva sem pernas (ou com uma só) aparece como "Sem placar", com aviso de como completar; conta em bilhetes e R$, nunca no placar nem nos mercados que derrubam.

### Raio-X: bilhetes, jogo único, times e jogos de hoje ✅ (2026-12-14)
- Bilhetes (simples e múltiplos) em Acertados, Perdidos e Parciais, com odd do bilhete e de cada perna. Verde só para acerto, vermelho só para erro, cinza para pendente/void; "14 erros em 22" virou "14 erros · 8 acertos".
- Síntese por jogo (`uniquePicks`): mesma linha do jogador no mesmo confronto e dia conta uma vez na taxa; ao lado, em quantos bilhetes entrou. Resultado divergente entre bilhetes fica fora da taxa.
- `TeamFunnel`: Times → jogadores → jogos e bilhetes, com filtro por time. Como a aposta não grava o time do jogador, ele é deduzido dos confrontos e dos elencos em cache; sem certeza, "time a confirmar".
- `TodayPanel`: cruza o histórico com a agenda de hoje pela rota `/api/sports/matches` (mesmo cache, cota e DEMO do Radar); jogo de demonstração aparece marcado.

> O antigo "PR #4" (edição de bilhete, seed e testes com dados reais) foi absorvido pela Etapa 1 acima; seed e agregações no banco ficaram como pendências técnicas.
