-- Optional real-world carrier waybill references for Shipping Centre.
-- This does not claim API synchronization; the value is issued by the carrier and
-- the tracking page links customers to the carrier's official tracking service.
begin;
alter table public.shipping_shipments
  add column if not exists external_tracking_number text not null default '';
comment on column public.shipping_shipments.external_tracking_number is
  'Optional DHL/FedEx waybill number issued by the external carrier; distinct from the internal Shipping Centre tracking_code.';
commit;
