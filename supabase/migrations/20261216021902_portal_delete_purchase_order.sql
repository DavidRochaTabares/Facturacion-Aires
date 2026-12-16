-- El cliente puede quitar sus adjuntos de chat y de OC mientras la solicitud esté abierta.
-- El trigger encola el borrado físico y la Edge Function lo ejecuta.
create or replace function public.portal_delete_attachment(p_hash text, p_attachment uuid) returns jsonb
language plpgsql set search_path = public as $$
declare v public.client_requests; a public.client_request_attachments; v_msg_deleted boolean := false;
begin
  select * into v from public.client_requests where token_hash = p_hash and p_hash is not null and p_hash <> '' for update;
  if not found then raise exception 'portal:invalid_link'; end if;
  if v.status = 'closed' then raise exception 'portal:closed'; end if;
  select * into a from public.client_request_attachments where id = p_attachment and request_id = v.id for update;
  if not found then raise exception 'portal:not_found'; end if;
  if a.uploaded_by <> 'client' or a.kind not in ('message', 'purchase_order') then raise exception 'portal:forbidden'; end if;
  delete from public.client_request_attachments where id = a.id;
  if a.kind = 'message'
     and not exists (select 1 from public.client_request_attachments where message_id = a.message_id)
     and exists (select 1 from public.client_request_messages where id = a.message_id and author = 'client' and btrim(body) = '') then
    delete from public.client_request_messages where id = a.message_id; v_msg_deleted := true;
  end if;
  insert into public.client_request_events (request_id, action, meta) values (v.id, 'attachment_deleted', jsonb_build_object('by', 'client'));
  return jsonb_build_object('storage_path', a.storage_path, 'message_deleted', v_msg_deleted);
end;
$$;

revoke all on function public.portal_delete_attachment(text, uuid) from public, anon, authenticated;
grant execute on function public.portal_delete_attachment(text, uuid) to service_role;
