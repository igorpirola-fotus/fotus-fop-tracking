-- 023_origem_meta_wa_an_msg.sql — wa / an / msg contam como Meta nas coortes.
--
-- Os anuncios usam utm_source={{site_source_name}}; alem de fb e ig, o Meta
-- preenche wa (WhatsApp), an (Audience Network) e msg (Messenger). Mesma regra
-- de normalizeCanal (atribuicao.ts). "whatsapp" por extenso nao entra.
--
-- So muda o CASE do canal em duas views (texto das migrations 013 e 014 do
-- diretorio supabase/migrations). Mesmas colunas: create or replace basta e
-- preserva os grants. Nao altera dado gravado.
-- Rollback: reaplicar os CREATE VIEW da 013 e da 014.
BEGIN;

CREATE OR REPLACE VIEW public.vw_coorte_captacao AS
WITH captacao AS (
  SELECT DISTINCT ON (s.integrador_id)
         s.integrador_id,
         lower(coalesce(nullif(s.utm_source, ''), '(direto)')) AS canal_bruto,
         lower(coalesce(nullif(s.utm_medium, ''), '-'))        AS midia,
         s.created_at                                          AS captado_em
    FROM public.sessions s
   WHERE s.integrador_id IS NOT NULL
   ORDER BY s.integrador_id, s.created_at ASC
), base AS (
  SELECT
    CASE c.canal_bruto
      WHEN 'fb' THEN 'meta' WHEN 'facebook' THEN 'meta' WHEN 'ig' THEN 'instagram'
      WHEN 'wa' THEN 'meta' WHEN 'an' THEN 'meta' WHEN 'msg' THEN 'meta'
      ELSE c.canal_bruto
    END                                   AS canal,
    c.midia,
    c.captado_em::date                    AS captado_em,
    coalesce(i.numero_pedidos, 0)         AS pedidos,
    coalesce(i.ltv_total, 0)              AS ltv,
    i.data_primeira_compra::date          AS p1,
    i.data_ultima_compra::date            AS ultima,
    CASE
      WHEN i.data_primeira_compra IS NULL          THEN 'captado_sem_compra'
      WHEN i.data_primeira_compra >= c.captado_em  THEN 'captado_e_comprou'
      ELSE 'ja_era_cliente'
    END                                   AS relacao
  FROM captacao c
  JOIN public.integradores i ON i.id = c.integrador_id
)
SELECT
  canal, midia, relacao,
  count(*)                                   AS integradores,
  round(avg(p1 - captado_em), 1)             AS dias_captacao_ate_compra,
  round(avg(ltv)::numeric, 2)                AS ltv_medio,
  round(avg(pedidos)::numeric, 2)            AS pedidos_medio,
  round(avg(ultima - p1), 1)                 AS tempo_de_vida_dias,
  count(*) FILTER (
    WHERE pedidos > 0 AND ultima <  (now() - interval '180 days')::date) AS precisam_reativacao,
  count(*) FILTER (
    WHERE pedidos > 0 AND ultima >= (now() - interval '180 days')::date) AS ativos
FROM base
GROUP BY 1,2,3;

CREATE OR REPLACE VIEW public.vw_ltv_confirmado_por_canal AS
WITH cap AS (
  SELECT DISTINCT ON (s.integrador_id)
    s.integrador_id,
    CASE lower(coalesce(nullif(s.utm_source,''),'(direto)'))
      WHEN 'fb' THEN 'meta' WHEN 'facebook' THEN 'meta' WHEN 'ig' THEN 'instagram'
      WHEN 'wa' THEN 'meta' WHEN 'an' THEN 'meta' WHEN 'msg' THEN 'meta'
      ELSE lower(coalesce(nullif(s.utm_source,''),'(direto)'))
    END AS canal,
    lower(coalesce(nullif(s.utm_medium,''),'-')) AS midia,
    s.created_at::date AS captado_em
  FROM public.sessions s
  WHERE s.integrador_id IS NOT NULL
  ORDER BY s.integrador_id, s.created_at ASC
), conf AS (
  SELECT cnpj, count(*) AS pedidos, sum(valor_erp) AS ltv, sum(potencia_kwp) AS kwp,
         min(data_ganho) AS primeira, max(data_ganho) AS ultima
  FROM public.vw_pedidos_confirmados GROUP BY cnpj
)
SELECT
  c.canal, c.midia,
  count(*)                                                             AS leads,
  count(*) FILTER (WHERE (CURRENT_DATE - c.captado_em) >= 30)           AS leads_maduros,
  count(f.cnpj) FILTER (WHERE f.primeira >= c.captado_em)               AS clientes,
  round(coalesce(sum(f.ltv)  FILTER (WHERE f.primeira >= c.captado_em),0)::numeric,2) AS ltv_confirmado,
  round(coalesce(avg(f.ltv)  FILTER (WHERE f.primeira >= c.captado_em),0)::numeric,2) AS ltv_por_cliente,
  round(coalesce(avg(f.pedidos) FILTER (WHERE f.primeira >= c.captado_em),0)::numeric,2) AS pedidos_por_cliente,
  round(coalesce(sum(f.kwp)  FILTER (WHERE f.primeira >= c.captado_em),0)::numeric,1) AS kwp,
  round(coalesce(avg(f.primeira - c.captado_em) FILTER (WHERE f.primeira >= c.captado_em),0)::numeric,1) AS dias_ate_comprar,
  count(*) FILTER (WHERE f.primeira >= c.captado_em AND f.ultima < CURRENT_DATE - 180) AS precisam_reativacao
FROM cap c
JOIN public.integradores i ON i.id = c.integrador_id
LEFT JOIN conf f ON f.cnpj = i.cnpj
GROUP BY 1,2;

COMMIT;
