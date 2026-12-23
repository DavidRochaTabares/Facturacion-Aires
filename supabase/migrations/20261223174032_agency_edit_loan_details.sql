-- Edición de datos de Préstamos desde la agencia. Conserva el historial en eventos.
create or replace function public.agency_edit_loan_details(
  p_request uuid, p_item uuid, p_original jsonb, p_values jsonb
) returns void
language plpgsql security invoker set search_path = public as $$
declare
  v_user uuid := public.cr_require_user();
  v_type text;
  v_details jsonb;
  v_description text;
  v_observations text;
  v_previous jsonb;
  v_next jsonb;
begin
  if not public.is_agency_user() then
    raise exception 'Acceso no autorizado.' using errcode = '42501';
  end if;

  -- Mismo orden de bloqueo que las ediciones del portal: solicitud, luego requerimiento.
  perform 1 from public.client_requests where id = p_request for update;
  if not found then raise exception 'La solicitud ya no existe.'; end if;
  if p_item is null then
    select request_type, details, description, observations
      into v_type, v_details, v_description, v_observations
      from public.client_requests where id = p_request;
  else
    select request_type, details, description, observations
      into v_type, v_details, v_description, v_observations
      from public.client_request_items where id = p_item and request_id = p_request for update;
  end if;
  if v_type is distinct from 'loan' then
    raise exception 'El requerimiento de Préstamos ya no existe.';
  end if;

  v_previous := jsonb_build_object(
    'requested_item', coalesce(v_details->>'requested_item', ''),
    'loan_notes', coalesce(v_details->>'loan_notes', ''),
    'description', coalesce(v_description, ''),
    'observations', coalesce(v_observations, '')
  );
  if v_previous is distinct from p_original then
    raise exception 'Los datos cambiaron mientras los editabas. Cancela y vuelve a abrir la edición para revisar la versión actual.';
  end if;

  if jsonb_typeof(p_values) is distinct from 'object'
     or jsonb_typeof(p_values->'requested_item') is distinct from 'string'
     or jsonb_typeof(p_values->'loan_notes') is distinct from 'string'
     or jsonb_typeof(p_values->'description') is distinct from 'string'
     or jsonb_typeof(p_values->'observations') is distinct from 'string' then
    raise exception 'Los datos de Préstamos no son válidos.';
  end if;
  v_next := jsonb_build_object(
    'requested_item', btrim(p_values->>'requested_item'),
    'loan_notes', btrim(p_values->>'loan_notes'),
    'description', btrim(p_values->>'description'),
    'observations', btrim(p_values->>'observations')
  );
  if char_length(v_next->>'requested_item') > 1000
     or char_length(v_next->>'loan_notes') > 1000
     or char_length(v_next->>'description') > 4000
     or char_length(v_next->>'observations') > 4000 then
    raise exception 'Alguno de los campos supera su longitud máxima.';
  end if;
  if v_previous = v_next then return; end if;

  v_details := (coalesce(v_details, '{}'::jsonb) - 'requested_item' - 'loan_notes')
    || jsonb_strip_nulls(jsonb_build_object(
      'requested_item', nullif(v_next->>'requested_item', ''),
      'loan_notes', nullif(v_next->>'loan_notes', '')
    ));
  if p_item is null then
    update public.client_requests
      set details = v_details, description = v_next->>'description', observations = v_next->>'observations',
          last_activity_at = now()
      where id = p_request and request_type = 'loan';
  else
    update public.client_request_items
      set details = v_details, description = v_next->>'description', observations = v_next->>'observations'
      where id = p_item and request_id = p_request and request_type = 'loan';
    if not found then raise exception 'El requerimiento de Préstamos ya no existe.'; end if;
    update public.client_requests set last_activity_at = now() where id = p_request;
  end if;
  if not found then raise exception 'La solicitud ya no existe.'; end if;
  insert into public.client_request_events (request_id, action, actor_user_id, meta)
    values (p_request, 'loan_details_edited_by_agency', v_user,
      jsonb_build_object('item_id', p_item, 'before', v_previous, 'after', v_next));
end;
$$;

revoke all on function public.agency_edit_loan_details(uuid, uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.agency_edit_loan_details(uuid, uuid, jsonb, jsonb) to authenticated;
notify pgrst, 'reload schema';
