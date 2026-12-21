-- Datos adicionales para trazabilidad de pagos de mensualidad.
-- Las columnas nuevas son opcionales o tienen valores por defecto para
-- conservar íntegros los registros de pagos ya existentes.
alter table public.vendor_subscription_payments
  add column if not exists concept text not null default 'Mensualidad de tienda',
  add column if not exists payment_method text not null default 'cash',
  add column if not exists reference text,
  add column if not exists proof_url text;
