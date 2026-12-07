# Handoff — WhatsApp automático cadenciado + Cockpit (06–07/11/2026)

Story: `docs/stories/whatsapp-evolution-paced-sending.story.md` (InProgress — vira Done depois do piloto).

## Entregue
- **PR #513** (`9341981`, no ar 07/11 00:35 UTC): passo de WhatsApp com "Enviar automaticamente" (só com template) entra na fila do número do SDR dono do lead. Cron `process-whatsapp-queue` a cada minuto, 8h–18h BRT dia útil: limite 20 → +10/3 dias úteis → 80, intervalo 2–6 min, "digitando…", nunca usa a instância da org, cancela se a cadência andou ou o lead respondeu, 3 sem resposta pula, freio por número (desconexão, 3 falhas, >20% inválidos, sem créditos).
- **Migrations em prod**: `20261106223900_whatsapp_paced_sending`, `20261106223931_whatsapp_send_queue_readonly_authenticated` (authenticated só SELECT — TRUNCATE ignora RLS). Cron clona a autenticação do job `execute-cadence-steps`.
- **PR #514** (`bb39a723`, no ar 07/11): menu Cockpit (`/cockpit`) — SDR vê o próprio número e a fila do dia, gestor vê o time; pausar/retomar com checagem de posse no servidor (RLS de `whatsapp_instances` só deixa gestor alterar).
- Cron validado à mão (200, `worker_run_state` ok); `/cockpit` conferido logado.

## Teste em andamento (número do Vini → Monica 11997413969)
- Lead `41a8d721-6073-484e-a81f-03544a186f07`, cadência `960b218b-0495-4489-b3c2-d6e605471c14`, passo `cdb923d2-2bb2-4b13-a9db-1a1ad314ed80`, template `452461b3-d1f6-4001-bc20-e6a251b06290`, inscrição `60f0d777-bf13-4e5a-9c00-690e940800ed`.
- Item já na fila (`pending`). Sai **seg 09/11 a partir das 8h BRT**.
- Conferir: `whatsapp_send_queue.status='sent'`, interação `whatsapp/sent` com `metadata.auto_send`, inscrição concluída, Cockpit com 1 enviada.
- **Depois: apagar** lead, cadência e template de teste (contam nos painéis do Vini).

## Pendências
1. Piloto real: Ismael e Matheus conectam o WhatsApp de trabalho em Integrações (hoje nenhum SDR está conectado; 81% dos WhatsApp saem por "Enviado manualmente"); ligar `app_flags.whatsapp_reply_capture_enabled` (afeta TODAS as cadências, inclusive a Ana); ligar auto_send nos passos da Inbound 2.0; 5 dias úteis.
2. Story → Done após o piloto.
3. Outra sessão constrói o "Cockpit do SDR" de 5 abas (story `sdr-cockpit`) no worktree `EnriqueceAI_Pro-wa-paced`; orientada a sair da branch `feat/whatsapp-cockpit` para `feat/sdr-cockpit`. Não remover esse worktree.
4. Conhecido: o contador do menu de Atividades pode contar o passo automático vencido.

## Próximos passos da tese ("IA executa, SDR liga")
- IA lê a resposta (WhatsApp/e-mail) e decide: interessado → avisa o SDR para ligar; "depois" → reagenda; "não" → encerra.
- Discador ordenado por lead quente (abriu, clicou, respondeu).
