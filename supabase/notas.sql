-- campo-app · Fase 10: notas / propósito de la venta
-- ----------------------------------------------------------------------------
-- Dos niveles de nota, los dos opcionales y de texto libre:
--
--   nota_operacion → para qué fue la venta entera ("pagar el arrendamiento").
--                    Se guarda repetida en todas las líneas de la operación,
--                    igual que fecha/grano/precio/dias_cobro.
--   nota           → propósito de la parte de UN socio ("gastos del campo y de
--                    la perra"). Es por línea, así cada participante puede
--                    aclarar a qué destina lo suyo.
--
-- Texto libre a propósito: las categorías fijas nunca alcanzan para la realidad.
-- Las ventas viejas quedan en NULL = sin nota (no muestran nada).
--
-- Cómo aplicarlo: Supabase → SQL Editor → correr este archivo completo.
-- Idempotente. Correr DESPUÉS de cobro.sql.
-- ----------------------------------------------------------------------------

alter table public.ventas
  add column if not exists nota           text,
  add column if not exists nota_operacion text;
