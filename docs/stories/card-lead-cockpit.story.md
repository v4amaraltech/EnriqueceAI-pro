# Dados do lead no cartão do Cockpit (Fase 5, PR-C)

## Status
InReview

## O que faz
No cartão de quem está na linha, no da próxima ligação e no painel da tarefa de ligação do Cockpit aparecem
**Tier**, **Faturamento (último mês)**, **Gaps da ligação** e **Oportunidades** do lead.

- Campos personalizados achados **pelo nome** (sem caixa/acento). Nomes num só lugar:
  `src/features/cockpit/utils/lead-card-insights.ts`.
- Só aparece o que está preenchido. Texto longo começa recolhido ("Ver tudo").
- Leitura por rota `GET /api/cockpit/lead-card-insights` (sessão, RLS, organização), fora da fila do discador.
- Flag `lead_card_insights_v1` (organização, e usuário se listado). Linha ausente = desligada. **Não criada.**

## Fora do escopo
Cases e abertura por segmento (PR-D); tela de Atividades; `faturamento_estimado` (é outra informação).

## Critérios de aceite
- [x] Quatro campos por nome, sem ids fixos
- [x] Nada vazio; texto longo recolhido
- [x] Sem Server Action nova
- [x] Desligado por padrão

## Voltar
Tirar a organização da flag (ou apagar a linha); reverter o PR se preciso.

## Riscos conhecidos
- Nomes dos campos tirados do levantamento; renomear o campo na organização faz sumir até ajustar a lista.
- Com a chave desligada, cada cartão ainda faz uma leitura na rota, que responde vazio.

## File List
- [x] `src/features/cockpit/utils/lead-card-insights.ts` (+ teste)
- [x] `src/features/cockpit/services/lead-card-insights.service.ts` (traz `field_type`)
- [x] `src/app/api/cockpit/lead-card-insights/route.ts` (+ teste)
- [x] `src/features/cockpit/components/LeadCardInsights.tsx` (+ teste, `lead-card-insights-placement.test.tsx`)
- [x] `MotorLeadSidePanel.tsx`, `NextCallCard.tsx`, `CallSidePanel.tsx`, `TasksTab.tsx`

## Change Log
| Data | Mudança |
|------|---------|
| 02/12/2026 | Implementação. |
| 03/12/2026 | Campo personalizado do tipo moeda aparece como `R$` + `formatBRL` (número = reais; texto sem ponto = centavos; texto livre fica como está; vazio não aparece). |
