-- La OC se registra como número de texto desde el enlace del cliente, no como archivo.
create or replace function public.portal_save_purchase_order_number(p_hash text, p_item uuid, p_oc_number text) returns void
language plpgsql security definer set search_path = public as $$
declare v_request uuid; v_type text;
begin
  select id into v_request from public.client_requests
    where token_hash = p_hash and p_hash is not null and p_hash <> '' and status <> 'closed';
  if not found then raise exception 'portal:invalid'; end if;
  if btrim(coalesce(p_oc_number, '')) = '' then raise exception 'Escribe el número de la orden de compra.'; end if;
  if p_item is null then
    update public.client_requests set oc_number = left(btrim(coalesce(p_oc_number, '')), 100)
      where id = v_request and request_type = 'loan' returning request_type into v_type;
  else
    update public.client_request_items set oc_number = left(btrim(coalesce(p_oc_number, '')), 100)
      where id = p_item and request_id = v_request and request_type = 'loan' returning request_type into v_type;
  end if;
  if not found then raise exception 'El requerimiento de Préstamos ya no existe.'; end if;
  update public.client_requests set last_activity_at = now(), last_message_author = 'client', agency_unread = agency_unread + 1 where id = v_request;
  insert into public.client_request_events(request_id, action, meta)
    values(v_request, 'loan_purchase_order_number_updated', jsonb_build_object('item_id', p_item));
end;
$$;
revoke all on function public.portal_save_purchase_order_number(text, uuid, text) from public, anon, authenticated;
grant execute on function public.portal_save_purchase_order_number(text, uuid, text) to service_role;
