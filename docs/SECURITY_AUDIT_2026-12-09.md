# Auditoria de Segurança & LGPD — 09/12/2026

Validação: `npx prisma generate`, `tsc --noEmit`, `eslint` (0 erros, 0 avisos) e `npm run build` ok. Teste em `next start` contra o Supabase com conta temporária (apagada pelo próprio fluxo de exclusão).

## 1. Corrigido agora
- **Next.js 16.2.6 → 16.5.1** (havia RCE crítica sem autenticação no Image Optimization, cache poisoning e SSRF) e **better-auth 1.6 → 1.7.30** + transitivas (`npm audit fix`).
- **Sequestro de bot pelo cadastro:** `whatsappPhone`/`telegramId` eram graváveis pelo cliente em `/sign-up` e `/update-user`. Alguém podia gravar o número de outra pessoa e receber os bilhetes e resumos dela. Agora `input: false` (testado: 400 `FIELD_NOT_ALLOWED`).
- **Força bruta no `vincular SAB-XXXX`:** código de 4 símbolos (~1 milhão) gerado com `Math.random` e sem limite de tentativas. Agora Web Crypto + 5 erros por hora por remetente (testado: 6ª tentativa → 429).
- **Webhook de billing:** comparação de segredo vulnerável a timing, sem Zod e com `metadata` do gateway espalhado no `CrmLog` (podia sobrescrever `newStatus`/`previousStatus`). Agora Zod, SHA-256 + `timingSafeEqual` e metadata como texto de até 2 KB.
- **Headers de segurança** em `next.config.ts`: CSP, `X-Frame-Options DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP, HSTS, sem `X-Powered-By`, `/api/*` com `no-store`.
- **Zod nas rotas de bilhete** (`POST/PATCH /api/bets`, `settle`, `selections`): `receiptUrl` só http/https (bloqueia `javascript:`), limites de tamanho em textos e seleções.
- **Open redirect no login:** `?next=/\site.com` passava no filtro. Corrigido.
- `/api/profile/betting` sem try/catch: agora 500 genérico.
- Link público "CRM Admin" saiu do rodapé da landing.

## 2. Riscos que não estavam mapeados (não corrigidos)
- **`BETTER_AUTH_SECRET` vazio no `.env`.** Em dev o app usa um segredo fixo que está no código público do GitHub, e o banco é o mesmo Supabase. Em produção o app recusa subir (fail-closed). Gere um: `openssl rand -hex 32`.
- **`ADMIN_EMAIL` sem verificação de e-mail:** quem cadastrar primeiro um e-mail da lista vira Super Admin. Hoje é seguro porque a conta da lista já existe, mas não adicione e-mails que ainda não têm conta.
- **Sem verificação de e-mail no cadastro** (0 de 2 usuários verificados): qualquer um cria conta com e-mail alheio.
- **Rate limit do Better Auth em memória:** em serverless cada instância tem seu contador. Para valer de verdade, `rateLimit.storage: "database"` (exige tabela nova).
- **`N8N_WEBHOOK_SECRET` e `BILLING_WEBHOOK_SECRET` vazios:** os webhooks negam tudo (seguro), mas o bot não funciona até definir.
- **npm audit:** restam 3 high em `effect` (ReDoS) via `prisma` CLI, só ferramenta de dev, sem correção sem downgrade.
- CSP usa `'unsafe-inline'` em scripts (limite do App Router sem nonce).

## 3. Checklist LGPD
Já existe:
- [x] Isolamento por `userId` em todas as consultas de `Bet`, `BetSelection`, `Bankroll`, `UserBettingProfile` (sem IDOR encontrado).
- [x] `/admin` e `/api/admin/*` com sessão + role ADMIN no servidor.
- [x] Senha só como hash (Better Auth); nada de segredo em `NEXT_PUBLIC_*` nem em respostas.
- [x] Política de Privacidade (`/privacidade`) e Termos (`/termos`), aceite + 18 anos no cadastro.
- [x] Acesso/portabilidade: `GET /api/account/export` (JSON sem senha/tokens).
- [x] Correção: nome em Minha Conta; bancas e bilhetes no próprio painel.
- [x] Exclusão: conta inteira com senha (cascade em tudo); desvincular WhatsApp/Telegram.
- [x] Webhooks com segredo e idempotência (`externalMessageId` único).

Falta:
- [ ] Preencher controlador, CNPJ e e-mail do encarregado em `src/lib/legal.ts`.
- [ ] Contratos/DPA com operadores (Supabase, n8n, provedor de IA, gateway) e registro das operações de tratamento (art. 37).
- [ ] Política de retenção: `CrmLog` e `Session` (IP/navegador) sem expurgo automático.
- [ ] Plano de resposta a incidente (art. 48).
- [ ] Verificação de e-mail e recuperação de senha.

## 4. Pontos de atenção para a Etapa 4 (WhatsApp/Telegram)
- Gerar `N8N_WEBHOOK_SECRET` forte e mandar só pelo header `X-N8N-SECRET` (desativar o legado `x-webhook-secret` quando o fluxo novo estiver no ar).
- O formato legado (`identifier`) aceita `SAB-XXXX` como identificador direto: o n8n nunca deve preencher `identifier` com texto vindo do usuário.
- Prints e áudios vão para o provedor de IA: escolha um com opção de não usar os dados para treino e cite-o na Política.
- Não registrar o texto completo das mensagens nos logs do n8n (execuções guardam payload por padrão: reduza a retenção).
- O vínculo troca o número de conta sem avisar o dono anterior: vale mandar mensagem ao número desvinculado.
- `externalMessageId` deve ser o id real da mensagem do WhatsApp/Telegram, nunca gerado no n8n, para a idempotência funcionar.
