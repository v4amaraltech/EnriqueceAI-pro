# Mensagens da Evolution para o app (ainda não ligar)

A rota `/api/webhooks/evolution/messages` só grava quando a flag `lead_messages_capture` está ligada para a org.

## NÃO trocar a URL na instância

A instância já tem webhook apontando para a Edge Function `evolution-webhook` (conexão, QR, resposta que para a cadência). Não alterar. As mensagens chegam ao app por **repasse**: a Edge recebe `MESSAGES_UPSERT` e manda uma cópia para a rota do app.

## Variáveis

| Onde | Variável | Valor |
|------|----------|-------|
| App (Coolify) | `EVOLUTION_MESSAGES_WEBHOOK_SECRET` | segredo novo, só para o repasse |
| Supabase (secrets das Edge Functions) | `EVOLUTION_MESSAGES_WEBHOOK_SECRET` | o mesmo valor |
| Supabase (secrets das Edge Functions) | `EVOLUTION_MESSAGES_FORWARD_URL` | `https://<domínio do app>/api/webhooks/evolution/messages` |

Sem as duas variáveis no Supabase a Edge não repassa nada. Sem a variável no app a rota responde 503; com segredo errado, 401.

## Ordem para ligar

1. Publicar o app (merge) com esta versão da rota.
2. Definir o segredo no Coolify e conferir que a rota responde 401 sem header (503 = variável não chegou).
3. Conferir a flag `lead_messages_capture`: onde já estiver ligada, a gravação começa assim que o repasse ligar.
4. Deixar a captura de resposta desligada (abaixo). Só com aprovação do Vini.
5. Comparar a Edge publicada com o repositório (abaixo).
6. Publicar a Edge: `supabase functions deploy evolution-webhook --project-ref <ref>`.
7. Definir os dois secrets no Supabase.
8. Conferir em `lead_messages` e `lead_message_unmatched` (contagem por `reason`) e o log da Edge (`message forward failed`).

## Passo 4: captura de resposta desligada antes de publicar

A captura de resposta (`whatsapp_reply_capture_enabled`) grava `replied` e **para as cadências** do lead. A Edge publicada (v43, conferida em 28/11) lê só `enabled`; a `main` também considera `allow_org_ids`, e a V4 está na lista. Publicar sem este passo liga a captura para a V4. Ela será ligada depois, à parte.

No repositório, a única leitura da flag é `supabase/functions/_shared/whatsapp-reply.ts`; lista vazia com `enabled = false` só a desliga. O consentimento usa outra flag (`consent_capture_v1`) e já está na v43.

```sql
-- Conferir (esperado: enabled = false). Anotar o resultado.
SELECT key, enabled, allow_org_ids, allow_user_ids FROM public.app_flags WHERE key = 'whatsapp_reply_capture_enabled';
-- Nenhuma função do banco deve ler a flag.
SELECT proname FROM pg_proc WHERE prosrc ILIKE '%whatsapp_reply_capture_enabled%';

-- Aplicar: tirar a V4 da lista.
UPDATE public.app_flags
SET allow_org_ids = array_remove(allow_org_ids, 'c2727473-1df8-4faa-9264-a9fc1759fe3b'::uuid)
WHERE key = 'whatsapp_reply_capture_enabled';

-- Voltar (liga a captura de resposta da V4; só depois da Edge nova publicada e com aprovação).
UPDATE public.app_flags
SET allow_org_ids = array_append(allow_org_ids, 'c2727473-1df8-4faa-9264-a9fc1759fe3b'::uuid)
WHERE key = 'whatsapp_reply_capture_enabled'
  AND NOT ('c2727473-1df8-4faa-9264-a9fc1759fe3b'::uuid = ANY (allow_org_ids));
```

Se `enabled` vier `true`, ou houver outra org na lista, parar: a captura continuaria ligada para alguém.

## Passo 5: comparar a Edge publicada com o repositório

Em uma pasta vazia, fora do repositório (o download sobrescreve arquivos):

```bash
supabase functions download evolution-webhook --project-ref <ref>
```

A v43 foi publicada como um único `index.ts` com os `_shared` embutidos, então o `diff` direto não serve: comparar função por função com `supabase/functions/evolution-webhook/` e `_shared/`. Em 28/11, por leitura, as diferenças de comportamento eram: a flag de resposta passa a considerar `allow_org_ids`, o repasse e o log sem telefone. Conferir de novo no dia: a versão ou a `main` podem ter mudado.

## Como desligar

Remover `EVOLUTION_MESSAGES_FORWARD_URL` dos secrets do Supabase. A Edge volta a se comportar como antes, sem deploy.

## O que esperar

- O repasse espera até 10 s e repete até 2 vezes (1 s e 3 s depois) em falta de resposta, erro de rede ou 5xx; em 4xx não repete. Se todas falharem, a mensagem não é capturada e o log da Edge mostra `message forward gave up`.
- A mesma mensagem não duplica: a chave é `(org_id, provider, provider_message_id)`.
- Grupo e status são ignorados.
- Número que não é de lead: só o registro com horário, sem número, texto nem mídia (`no_lead`).
- Contato `@lid` sem número real: registro sem número, texto nem mídia (`lid_no_number`).
