# N8N_WORKFLOW.md — WhatsApp & Telegram → Salva Aí Bet (Etapa 4)

> Contrato do `POST /api/webhooks/n8n/bet-ingest` e o fluxo recomendado no n8n.
> Código: `src/app/api/webhooks/n8n/bet-ingest/route.ts` e `src/lib/n8n/` (`payload.ts`, `identity.ts`, `tipster.ts`, `ingest.ts`, `commands.ts`).

## 1. Visão geral

```
WhatsApp / Telegram
      │  mensagem (texto, print ou áudio)
      ▼
n8n ── filtros de entrada (seção 5) ── descarta grupos, eco do bot, figurinha, vídeo, replays
      │
      ├─ parece comando curto? ("resumo hoje", "saldo") ──► envia só o texto (sem IA)
      ├─ IMAGE ──► baixa o arquivo ──► IA com visão ──► JSON do bilhete
      ├─ AUDIO ──► baixa o arquivo ──► transcrição ──► IA ──► JSON do bilhete
      └─ TEXT  ──► IA ──► JSON do bilhete
      │
      ▼
POST /api/webhooks/n8n/bet-ingest  (header X-N8N-SECRET)
      │  identifica o usuário, checa o plano, deduplica, escolhe a banca/tipster,
      │  valida o bilhete ou executa o comando
      ▼
{ action, reply, ... } ──► n8n envia `reply` de volta ao mesmo chat
```

O servidor decide tudo o que é regra de negócio (usuário, plano, banca, duplicidade, comandos). O n8n só transporta, filtra lixo e usa a IA para transformar mídia em JSON.

## 2. Configuração

| Item | Valor |
| --- | --- |
| URL | `https://<seu-dominio>/api/webhooks/n8n/bet-ingest` (local: `http://localhost:3000/...`) |
| Método | `POST`, `Content-Type: application/json` |
| Autenticação | Header **`X-N8N-SECRET: <N8N_WEBHOOK_SECRET do .env>`**. O header antigo `x-webhook-secret` continua aceito. Comparação em tempo constante. |
| Variáveis | `N8N_WEBHOOK_SECRET` (obrigatória; sem ela tudo responde 401) e `NEXT_PUBLIC_APP_URL` (link do painel nas respostas). |

Gere o segredo com `openssl rand -base64 32` e guarde-o numa *Credential* do n8n (Header Auth), nunca no corpo do fluxo.

## 3. JSON enviado pelo n8n

```jsonc
{
  "externalMessageId": "wa:wamid.HBgM...",      // obrigatório e único por mensagem (ver 3.1)
  "channel": "WHATSAPP",                          // "WHATSAPP" | "TELEGRAM"
  "sender": {
    "phone": "5511998123411",                     // WhatsApp: número do remetente (qualquer formato)
    "telegramId": 123456789,                      // Telegram: message.from.id (número, não o @username)
    "name": "Breno",                              // opcional
    "forwardedFrom": "João Tips VIP"              // opcional: nome do canal/contato de onde veio o encaminhamento
  },
  "mediaType": "IMAGE",                           // "TEXT" | "IMAGE" | "AUDIO" (padrão TEXT)
  "text": "bilhete do João de hoje",              // texto, legenda do print ou transcrição do áudio
  "intent": "BET",                                // opcional: "BET" | "COMMAND" | "OTHER" (classificação da IA)
  "bet": {                                        // omitir em comandos
    "stake": 50,                                  // R$ — aceita "R$ 50,00"
    "stakeUnits": null,                           // alternativa: "2u" → stakeUnits × unidade da banca escolhida
    "totalOdd": 3.52,                             // opcional fora de Criar Aposta: vira o produto das odds
    "bookmaker": "Bet365",
    "isBetBuilder": false,                        // true = Criar Aposta (odd total obrigatória)
    "receiptUrl": null,                           // link do print, se você guardar a imagem
    "tipsterName": "João Tips",                   // tipster citado, se a IA identificar
    "bankrollName": null,                         // banca citada ("coloca na banca VIP")
    "confidence": 0.92,                           // 0..1; abaixo de 0,6 nada é gravado
    "allowDuplicate": false,                      // true só se o usuário confirmar que é outra aposta igual
    "selections": [
      {
        "sport": "Futebol",                       // "Futebol" | "Basquete" | ...
        "league": "Brasileirão Série A",
        "matchName": "Flamengo x Palmeiras",
        "homeTeam": "Flamengo", "awayTeam": "Palmeiras",
        "teamName": "Flamengo",                   // time do mercado (normalizado no servidor)
        "playerName": null,                       // jogador do mercado (normalizado no servidor)
        "marketCategory": "ESCANTEIOS",           // RESULTADO | GOLS | ESCANTEIOS | CARTOES | JOGADORES | HANDICAP | OUTROS
        "market": "Over 8.5 escanteios",
        "lineValue": 8.5,                         // aceita "8,5"
        "odd": 1.85
      }
    ]
  }
}
```

Tolerâncias do servidor: números como texto com vírgula ou "R$", categoria em minúsculas ou desconhecida (vira `OUTROS`), `matchName` ausente (montado de `homeTeam x awayTeam` ou do time/jogador) e `market` ausente (montado de categoria + linha + time). Times e jogadores passam por `normalizeEntityName()` antes de gravar. Até 30 seleções; toda aposta entra como `PENDING` (liquidação pelo painel).

### 3.1 `externalMessageId`
- WhatsApp Cloud API: `wa:<messages[0].id>` (o `wamid` já é único).
- Evolution API / Baileys: `wa:<key.id>`.
- Telegram: `tg:<chat.id>:<message_id>` (o `message_id` só é único dentro do chat).
- Num álbum com vários prints, use um id por imagem (`tg:<chat>:<message_id>` de cada uma).

### 3.2 Exemplos curtos

Comando (sem IA):
```json
{ "externalMessageId": "tg:123456789:881", "channel": "TELEGRAM",
  "sender": { "telegramId": 123456789 }, "text": "/resumo hoje" }
```

Vínculo (primeira mensagem do usuário):
```json
{ "externalMessageId": "wa:wamid.ABC", "channel": "WHATSAPP",
  "sender": { "phone": "+55 11 99812-3411" }, "text": "vincular SAB-K7P2" }
```

Formato antigo (PR #1) continua aceito: `{ "identifier", "stake", "totalOdd", "source", "selections" }` na raiz, com `identifier` = telefone, Telegram ID ou `SAB-XXXX`.

## 4. Respostas

Toda resposta (menos 401) traz `ok`, `action` e **`reply`**, já pronto em pt-BR com `*negrito*`. O n8n só repassa `reply` ao chat.

| HTTP | `action` | Quando | Extras |
| --- | --- | --- | --- |
| 201 | `BET_CREATED` | Bilhete gravado | `bet` (com `selections`), `bankroll { id, name, type, tipsterName, matchedBy }` |
| 200 | `DUPLICATE` | `externalMessageId` já processado (reentrega do n8n/WhatsApp) | `duplicate: true`, `bet` ou `betId` |
| 200 | `POSSIBLE_DUPLICATE` | Mesma stake, odd e seleções há menos de 30 min com outro id (ex.: print + texto do mesmo bilhete) | `betId` |
| 200 | `COMMAND` | Comando executado | `command` |
| 200 | `HELP` | "ajuda", mensagem sem bilhete ou comando desconhecido | — |
| 200 | `LINKED` | Número/Telegram ligado à conta pelo `SAB-XXXX` | `userId` |
| 400 | `INVALID` | JSON fora do contrato ou remetente sem telefone/Telegram ID | `error` (campo e motivo, para depurar no n8n) |
| 403 | `PLAN_INACTIVE` | Sem acesso pago (Free, teste vencido, cancelado ou bloqueado no D+1) | `accessState`, `blockReason` |
| 404 | `UNKNOWN_USER` | Remetente não vinculado ou código inexistente | — |
| 422 | `NEEDS_INFO` | Leitura incompleta: sem seleções, sem stake, sem odd, odd/stake absurdas ou `confidence < 0,6` | `missing: string[]` |
| 500 | `INVALID` | Erro interno | `reply` genérico |

`bankroll.matchedBy`: `HINT` (tipsterName/bankrollName da IA), `FORWARDED_FROM`, `TEXT` (nome citado no texto/legenda/áudio) ou `DEFAULT` (banca padrão).

Exemplo de `reply` para `BET_CREATED`:
```
✅ *Aposta registrada* · Dupla @3.52
Banca: *VIP do João* (tipster João Tips)
Stake: R$ 50,00 (2,50u) · Retorno: R$ 176,00
1. Flamengo x Palmeiras: Over 8.5 escanteios @1.85
2. Lakers x Celtics: Over 25.5 pontos @1.90
Para liquidar, use o painel. Responda *pendentes* para ver os abertos.
```

### 4.1 Regras do servidor (o n8n não precisa repetir)
- **Usuário:** WhatsApp pelo telefone (aceita `+55 (11) ...`, sem DDI, sem o 9º dígito e o sufixo `@s.whatsapp.net`); Telegram pelo `from.id`. Gravado só com dígitos no vínculo.
- **Vínculo:** `vincular SAB-XXXX` (ou só o código, se o número ainda não é conhecido). Refaz o vínculo se o número estava em outra conta; grava `CrmLog` `BOT_LINKED`.
- **Assinatura:** `ACTIVE` ou `TRIAL` dentro do prazo (mesma regra do painel). Inativo só recebe ajuda e vínculo.
- **Tipster → banca:** compara `tipsterName`/nome da banca do usuário (via `normalizeEntityName`, palavra inteira, mínimo 3 letras, o mais longo vence) com a dica da IA, depois com `forwardedFrom`, depois com o texto. Tipster citado sem banca cadastrada vai para a padrão, com aviso na resposta.
- **Stake em unidades** usa a unidade da banca escolhida. Stake ≥ 5u recebe aviso.
- **Auditoria:** `CrmLog` `BET_INGESTED_N8N` (com a banca e como foi escolhida) e `BOT_COMMAND`; `lastInteractionAt` atualizado só ao registrar aposta.

### 4.2 Comandos rápidos
Reconhecidos em mensagens de até 80 caracteres, sem acento e sem diferença de maiúsculas; `/comando` e `/comando@SeuBot` do Telegram também valem.

| Comando | Responde |
| --- | --- |
| `ajuda`, `menu`, `oi`, `/start` | Lista de comandos |
| `vincular SAB-XXXX` | Liga o número à conta |
| `resumo hoje` / `ontem` / `semana` / `mes` / `geral` | Bilhetes registrados, liquidados (G/R/V), lucro, ROI, winrate e pendentes (fuso de Brasília) |
| `saldo`, `banca`, `bancas` | Saldo, valor em jogo e ROI de cada banca |
| `pendentes` | Até 5 bilhetes em aberto e o total em jogo |
| `roi tipster Nome`, `roi Nome`, `tipster Nome` | Auditoria do tipster: winrate, ROI, lucro em R$ e u, custo do VIP, lucro líquido, maior sequência de RED e veredito |
| `roi` | ROI geral de todas as bancas |
| `tipsters` | Ranking das bancas de tipster por lucro líquido |

## 5. Filtros de validação no n8n (antes de chamar a IA)

Economizam tokens e evitam bilhetes fantasmas:

1. **Só conversa privada:** descarte grupos (WhatsApp `@g.us`, Telegram `chat.type != "private"`), `status@broadcast` e canais.
2. **Eco do bot:** descarte `fromMe = true` (WhatsApp) e `from.is_bot = true` (Telegram).
3. **Tipos aceitos:** texto, imagem (incluindo documento com MIME `image/*`) e áudio/voz. Figurinha, vídeo, localização, contato e reação recebem uma resposta fixa ("Mande texto, print ou áudio do bilhete") sem chamar o servidor.
4. **Replays:** ignore mensagens com timestamp mais velho que 10 minutos (o WhatsApp reenvia o histórico ao reconectar). O `externalMessageId` já protege contra gravação dupla; o filtro só poupa IA.
5. **Limites de mídia:** imagem até 5 MB, áudio até 2 minutos; acima disso responda pedindo um print/áudio menor.
6. **Antiflood por remetente:** no máximo ~10 mensagens por minuto (nó de *Rate Limit* ou contador em memória/Redis).
7. **Atalho de comando:** se o texto tem até 80 caracteres e começa com `resumo`, `saldo`, `banca`, `pendentes`, `roi`, `tipster`, `tipsters`, `ajuda`, `menu`, `vincular` ou contém `SAB-`, envie direto ao servidor só com `text` (sem `bet`).
8. **Saída da IA:** valide que é JSON; se a IA disser que não é um bilhete, mande `intent: "OTHER"` sem `bet` (o servidor responde com a ajuda).

## 6. Prompt sugerido para a IA (texto, print ou transcrição)

Use um nó de LLM com saída estruturada (JSON). O projeto já tem `@google/genai`; qualquer modelo com visão serve para prints.

```
Você extrai bilhetes de apostas esportivas de mensagens em português.
Responda SOMENTE com JSON no formato:
{ "intent": "BET" | "COMMAND" | "OTHER",
  "bet": { "stake": number|null, "stakeUnits": number|null, "totalOdd": number|null,
           "bookmaker": string|null, "isBetBuilder": boolean, "tipsterName": string|null,
           "bankrollName": string|null, "confidence": number,
           "selections": [ { "sport", "league", "matchName", "homeTeam", "awayTeam",
                             "teamName", "playerName", "marketCategory", "market",
                             "lineValue", "odd" } ] } | null }
Regras:
- Uma seleção por perna do bilhete. Nunca junte pernas numa string só.
- marketCategory: RESULTADO, GOLS, ESCANTEIOS, CARTOES, JOGADORES, HANDICAP ou OUTROS.
- lineValue é o número da linha (8.5 em "mais de 8.5 escanteios").
- "Criar Aposta"/"Bet Builder"/"mesmo jogo" => isBetBuilder true e totalOdd obrigatória.
- Stake em "u"/"unidades" vai em stakeUnits; em reais vai em stake.
- Se a mensagem cita um tipster ou canal ("tip do João", "VIP do Fulano"), preencha tipsterName.
- Não invente: campo ilegível = null. confidence = sua certeza (0 a 1) na leitura completa.
- Se não for um bilhete, intent "OTHER" e bet null.
```

Monte o corpo final num nó *Code/Set*: `externalMessageId`, `channel`, `sender`, `mediaType`, `text` (texto/legenda/transcrição) + `intent` e `bet` da IA.

## 7. Respostas automáticas no WhatsApp e no Telegram

1. **HTTP Request** → `POST` com a Credential de Header Auth (`X-N8N-SECRET`). Em *Options*, ative a opção de **não falhar em status ≠ 2xx** ("Never Error") e inclua o status na saída: 403, 404 e 422 também trazem `reply` para o usuário.
2. **Se** `reply` existir → envie ao mesmo chat:
   - **Telegram:** nó Telegram *Send Message* com `chat_id = message.chat.id`, `parse_mode = Markdown` e `reply_to_message_id` = id da mensagem original.
   - **WhatsApp:** nó do provedor (WhatsApp Business Cloud ou Evolution API) com o texto de `reply`; `*negrito*` já é nativo. Responda citando a mensagem original quando o provedor permitir.
3. **401 ou falha de rede:** não repasse nada ao usuário; alerte você mesmo (e-mail/Telegram do admin). Para 500, envie o `reply` genérico e tente de novo uma vez após 30 s com o **mesmo** `externalMessageId` (seguro por causa da idempotência).
4. **422 `NEEDS_INFO`:** só repasse o `reply` (a pergunta). O usuário corrige e reenvia; não há estado de conversa no servidor.
5. **`POSSIBLE_DUPLICATE`:** repasse o `reply`. Se quiser oferecer "gravar mesmo assim", reenvie o mesmo `bet` com `allowDuplicate: true` e um novo `externalMessageId` após a confirmação do usuário.

## 8. Teste rápido (local)

```bash
curl -X POST http://localhost:3000/api/webhooks/n8n/bet-ingest \
  -H "Content-Type: application/json" -H "X-N8N-SECRET: $N8N_WEBHOOK_SECRET" \
  -d '{"externalMessageId":"tg:1:1","channel":"TELEGRAM","sender":{"telegramId":123456789},"text":"ajuda"}'
```

Validado em 09/12/2026 contra o Supabase com usuário de teste (apagado depois): 30 cenários (401, vínculo WhatsApp/Telegram, número sem 9º dígito, bilhete com tipster pelo texto, odd pelo produto, stake em u, duplicidade por id e por conteúdo, 422s, todos os comandos, payload legado, trial expirado).
