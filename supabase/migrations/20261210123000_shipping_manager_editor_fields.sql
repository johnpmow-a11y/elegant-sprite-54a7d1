-- Restore the shipment editor fields from the supplied National Way reference workflow.
-- Tracking codes remain immutable in application update handlers.
alter table public.shipping_shipments
  add column if not exists destination_state text not null default '',
  add column if not exists vehicle_type text not null default 'car';

alter table public.shipping_shipments
  drop constraint if exists shipping_shipments_vehicle_type_check;

alter table public.shipping_shipments
  add constraint shipping_shipments_vehicle_type_check
  check (vehicle_type in ('car','airplane','ship'));

update public.shipping_shipments
set vehicle_type = 'car'
where vehicle_type is null or vehicle_type not in ('car','airplane','ship');
