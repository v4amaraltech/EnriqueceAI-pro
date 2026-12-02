# Importação segura de leads (CSV e Apollo)

## Status
InReview

## Problema
A importação CSV reativava como `new` lead Perdido/arquivado/excluído que reaparecia no arquivo e sobrescrevia o contato
dele. Nem o CSV nem a importação Apollo conferiam bloqueio de contato (`contact_holds` total/prospeccao, por telefone,
e-mail ou CNPJ, inclusive de OUTRO lead da org), e-mail descadastrado (`email_suppressions`) nem a blacklist de domínios
da org.

## Decisões (Vini/Orquestrador)
1. Perdido/arquivado/excluído que aparece no CSV NÃO é reativado nem tem contato sobrescrito: é IGNORADO e listado
   ("Ignorado: já existe como perdido/arquivado").
2. Linha com telefone/e-mail/CNPJ em bloqueio ativo, e-mail descadastrado ou domínio na blacklist: IGNORADA e listada com o
   motivo.
3. Duplicado por razão social + telefone (critério que já existia, não mudou) ganha o motivo "telefone já existe".
4. Falha ao ler os bloqueios = FALHA FECHADA: aborta com mensagem clara e nada é criado.
5. Vale para CSV e para a importação Apollo (mesmo serviço).
6. Limite de 1.000 linhas e formato da resposta mantidos; só entram contagens por motivo.

## O que mudou
- `leads/services/import-blocks.service.ts` (novo): `loadImportBlockData` carrega UMA vez, em lote, os bloqueios da org
  (leads/contatos dos bloqueados lidos em pedaços de 100 com `chunkedIn`; descadastros e blacklist lidos por página) e
  `findImportBlock` confere cada linha em memória (CNPJ, telefone com/sem nono dígito e +55, e-mail sem diferenciar
  caixa, domínio). Nenhuma chamada por linha. Erro de leitura devolve `error`.
- `leads/utils/import-ignore.ts` (novo): motivos e textos do relatório (módulo puro, usado também pela tela).
- `contact-holds/services/send-block.ts`: só exporta `loadBlockingHolds`/`Hold` (sem mudar comportamento).
- `leads/actions/import-leads.ts`: lê os bloqueios antes de criar a importação (falha fechada); confere cada linha antes do
  dedupe; os dois trechos que "restauravam" lead Perdido/arquivado/excluído agora só registram "ignorado"; resposta ganha
  `ignoredCount`, `ignoredByReason`, `ignored` (linhas: número, CNPJ do próprio arquivo e motivo; nada além do arquivo do
  usuário).
- `leads/actions/import-apollo-leads.ts`: lê os bloqueios ANTES de gastar crédito do Apollo (falha fechada) e descarta a
  pessoa bloqueada depois do reveal, antes de qualquer INSERT; resposta ganha `ignored` e `ignoredByReason` só quando houve.
  Perdido/arquivado já não era reativado por esse caminho (o dedupe o trata como duplicado).
- `leads/components/ImportReport.tsx`: mostra "Ignorados" (contador, contagem por motivo e as linhas).

## Ajustes da revisão do Sentinela (M1–M3)
- **M1:** a tela da importação Apollo (`ApolloImportView`) agora mostra "Ignorados — não entraram na base (N)" com a
  contagem por motivo (componente `ApolloIgnoredNotice`, mesmos textos e ícone do relatório do CSV; sem dado pessoal).
- **M2:** o dedupe da Apollo não filtra mais `deleted_at is null`: pessoa EXCLUÍDA que reaparece (por Apollo id, e-mail,
  telefone ou LinkedIn) é ignorada como "já existe como perdido/arquivado". Se também existir um lead vivo com o mesmo
  dado, continua duplicado.
- **M3:** domínio da blacklist NÃO vale para provedor gratuito (`utils/free-email-providers.ts`: gmail, hotmail, outlook,
  yahoo, uol, bol, icloud, live, terra, globo, ig etc.), para a blacklist automática por bounce nunca derrubar uma
  importação inteira de e-mails pessoais. O e-mail DESCADASTRADO (`email_suppressions`) continua ignorando o endereço
  exato. A lista do `csv-parser` (local à função) não foi tocada.

## Motivos (relatório)
`lost_or_archived`: "Ignorado: já existe como perdido/arquivado" · `contact_blocked`: "Ignorado: contato com bloqueio ativo
(pediu para não ser procurado, ou já respondeu/tem reunião)" · `email_suppressed`: "Ignorado: e-mail descadastrado" ·
`email_blacklisted`: "Ignorado: domínio do e-mail na blacklist da organização" · `phone_exists`: "Ignorado: telefone já
existe (mesma razão social e telefone)".

## Como medir
Pelo histórico da importação (linhas com mensagem "Ignorado: …"), por motivo (somente leitura):
```sql
select split_part(error_message, ':', 2) as motivo, count(*)
from lead_import_errors
where error_message like 'Ignorado:%' and created_at > :desde
group by 1 order by 2 desc;
```
Conferir também que nenhum lead Perdido/arquivado voltou a `new` por importação depois do deploy (leads com `import_id`
de importação nova e `status='new'` que já existiam antes: deve ficar em 0).

## Como voltar
Reverter o PR. Nenhum dado novo a desfazer.

## Ressalvas conhecidas
- Sem migration, `lead_import_errors.kind` só aceita `error`, `duplicate` e `warning`: as linhas ignoradas ficam gravadas
  como `duplicate` com a mensagem "Ignorado: …" e o histórico (`lead_imports.duplicate_count`) soma duplicados + ignorados.
  A resposta da importação e a tela separam os dois.
- O critério de duplicado NÃO mudou: o telefone sozinho (os ~25 casos em 30 dias do levantamento) continua sem barrar; só
  razão social + telefone. Barrar por telefone puro é decisão do Vini (colide com telefone de recepção/central).
- A conferência de bloqueio olha o CNPJ, telefone e e-mail do lead bloqueado e dos contatos dele; um lead diferente que
  só compartilha o mesmo telefone com um bloqueado também é ignorado (mesma regra do envio).
- A reativação pelo gestor (opção do levantamento) não foi feita: fica só o aviso.
- [B1] Falso positivo de telefone de recepção/central: um `prospeccao` (ou `total`) de OUTRO lead com o mesmo telefone ou
  e-mail genérico ignora a linha.
- [B2] Desempenho: a importação lê todos os bloqueios da org (e os leads/contatos deles) a cada execução; hoje são ~11.
- [B3] Importação Apollo: o reveal é pago; a pessoa bloqueada só é detectada depois dele (o e-mail só aparece no reveal).
- [B4] Reimportar NÃO traz mais de volta lead perdido/arquivado/excluído (intenção do Vini); não há opção de reativar.
- [B5] `lead_imports.duplicate_count` mistura duplicados e ignorados (sem coluna própria, sem migration); a resposta e a
  tela separam.

## File List
- `src/features/leads/services/import-blocks.service.ts` (+ teste), `utils/import-ignore.ts`
- `src/features/leads/actions/import-leads.ts` (+ teste), `import-apollo-leads.ts` (+ teste novo)
- `src/features/leads/components/ImportReport.tsx` (+ teste novo), `ApolloIgnoredNotice.tsx` (+ teste), `ApolloImportView.tsx`
- `src/features/leads/utils/free-email-providers.ts`
- `src/features/contact-holds/services/send-block.ts` (só exporta)
- `docs/stories/import-leads-seguro.story.md`

## Change Log
- 2026-12-01: implementado (Forge).
- 2026-12-01: ajustes M1–M3 da revisão do Sentinela.
