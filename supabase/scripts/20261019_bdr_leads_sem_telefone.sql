-- BDR de IA — leads ativos em cadências `executor = 'bdr_ai'` SEM NENHUM número (19/10/2026).
-- Só leitura. Resultado em 19/10: 10 leads (9 na v3 78aa84ca…, 1 na "contato" 26d84d91…),
-- todos com passo de ligação ainda pela frente.

-- 1. Resumo por cadência
SELECT c.name                                                   AS cadencia,
       c.id                                                     AS cadence_id,
       COUNT(*)                                                 AS inscricoes_ativas,
       COUNT(*) FILTER (WHERE x.sem_numero)                     AS sem_numero,
       COUNT(*) FILTER (WHERE x.sem_numero AND x.ligacao_a_frente) AS sem_numero_com_ligacao_a_frente,
       COUNT(*) FILTER (WHERE x.sem_numero AND x.tentou_30d)    AS sem_numero_ja_tentado_30d
FROM (
  SELECT e.*,
         NULLIF(BTRIM(l.telefone), '') IS NULL
           AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(l.phones, '[]'::jsonb)) p
                            WHERE NULLIF(BTRIM(p ->> 'numero'), '') IS NOT NULL)          AS sem_numero,
         EXISTS (SELECT 1 FROM public.cadence_steps s
                  WHERE s.cadence_id = e.cadence_id AND s.channel = 'phone'
                    AND s.step_order >= e.current_step)                                   AS ligacao_a_frente,
         EXISTS (SELECT 1 FROM public.enrichment_attempts a
                  WHERE a.lead_id = e.lead_id AND a.provider = 'apollo'
                    AND a.created_at > now() - interval '30 days')                        AS tentou_30d
    FROM public.cadence_enrollments e
    JOIN public.leads l ON l.id = e.lead_id AND l.deleted_at IS NULL
   WHERE e.status = 'active'
) x
JOIN public.cadences c ON c.id = x.cadence_id AND c.deleted_at IS NULL
WHERE c.executor = 'bdr_ai'
GROUP BY 1, 2
ORDER BY 1;

-- 2. Lista nominal (quem o pré-passo vai tentar na próxima rodada do motor)
SELECT l.first_name, l.last_name, l.razao_social, l.website, l.source_id AS apollo_person_id,
       c.name AS cadencia, e.current_step, e.next_step_due
  FROM public.cadence_enrollments e
  JOIN public.cadences c ON c.id = e.cadence_id AND c.deleted_at IS NULL AND c.executor = 'bdr_ai'
  JOIN public.leads l    ON l.id = e.lead_id AND l.deleted_at IS NULL
 WHERE e.status = 'active'
   AND NULLIF(BTRIM(l.telefone), '') IS NULL
   AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(l.phones, '[]'::jsonb)) p
                    WHERE NULLIF(BTRIM(p ->> 'numero'), '') IS NOT NULL)
   AND EXISTS (SELECT 1 FROM public.cadence_steps s
                WHERE s.cadence_id = e.cadence_id AND s.channel = 'phone' AND s.step_order >= e.current_step)
 ORDER BY e.next_step_due, l.razao_social;

-- 3. Depois que o pré-passo rodar: o que ele fez (tentativas + timeline)
SELECT a.created_at, l.first_name, l.razao_social, a.status, a.response_data, a.error_message
  FROM public.enrichment_attempts a JOIN public.leads l ON l.id = a.lead_id
 WHERE a.provider = 'apollo' AND a.response_data ->> 'source' = 'bdr_phone_lookup'
 ORDER BY a.created_at DESC LIMIT 50;
