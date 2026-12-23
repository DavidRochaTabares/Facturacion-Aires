-- Texto exclusivo de la agencia para la cotización de cada préstamo.
-- Se separa del formulario del cliente y de los otros requerimientos del chat.
alter table public.client_requests add column if not exists quote_description text not null default ''
  check (char_length(quote_description) <= 4000);
alter table public.client_request_items add column if not exists quote_description text not null default ''
  check (char_length(quote_description) <= 4000);

create or replace function public.agency_save_loan_quote_description(
  p_request uuid, p_item uuid, p_original text, p_description text
) returns void
language plpgsql security invoker set search_path = public as $$
declare
  v_user uuid := public.cr_require_user();
  v_type text;
  v_previous text;
  v_next text := btrim(coalesce(p_description, ''));
begin
  if not public.is_agency_user() then
    raise exception 'Acceso no autorizado.' using errcode = '42501';
  end if;
  if char_length(v_next) > 4000 then
    raise exception 'La descripción para la cotización supera los 4000 caracteres.';
  end if;

  -- Bloquea primero la conversación para mantener el orden de las otras ediciones.
  perform 1 from public.client_requests where id = p_request for update;
  if not found then raise exception 'La solicitud ya no existe.'; end if;
  if p_item is null then
    select request_type, quote_description into v_type, v_previous
      from public.client_requests where id = p_request;
  else
    select request_type, quote_description into v_type, v_previous
      from public.client_request_items where id = p_item and request_id = p_request for update;
  end if;
  if v_type is distinct from 'loan' then
    raise exception 'El requerimiento de Préstamos ya no existe.';
  end if;
  if v_previous is distinct from p_original then
    raise exception 'Otra persona modificó la descripción. Revisa la versión actual antes de continuar.';
  end if;
  if v_previous = v_next then return; end if;

  if p_item is null then
    update public.client_requests set quote_description = v_next
      where id = p_request and request_type = 'loan';
  else
    update public.client_request_items set quote_description = v_next
      where id = p_item and request_id = p_request and request_type = 'loan';
  end if;
  if not found then raise exception 'El requerimiento de Préstamos ya no existe.'; end if;
  insert into public.client_request_events (request_id, action, actor_user_id, meta)
    values (p_request, 'loan_quote_description_updated', v_user,
      jsonb_build_object('item_id', p_item, 'before', v_previous, 'after', v_next));
end;
$$;

revoke all on function public.agency_save_loan_quote_description(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.agency_save_loan_quote_description(uuid, uuid, text, text) to authenticated;
notify pgrst, 'reload schema';
