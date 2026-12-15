-- Flujo de Préstamos en solicitudes del portal. Ejecutar después de client_requests.sql y request_items.sql.
-- El cliente conserva acceso solo mediante el token privado y la Edge Function portal.

alter table public.client_requests add column if not exists oc_number text not null default '' check (char_length(oc_number) <= 100);
alter table public.client_requests add column if not exists invoice_number text not null default '' check (char_length(invoice_number) <= 100);
alter table public.client_request_items add column if not exists oc_number text not null default '' check (char_length(oc_number) <= 100);
alter table public.client_request_items add column if not exists invoice_number text not null default '' check (char_length(invoice_number) <= 100);

alter table public.client_requests drop constraint if exists client_requests_request_type_check;
alter table public.client_requests add constraint client_requests_request_type_check
  check (request_type is null or request_type in ('flight', 'hotel', 'transport', 'food', 'package', 'loan', 'other'));
alter table public.client_request_items drop constraint if exists client_request_items_request_type_check;
alter table public.client_request_items add constraint client_request_items_request_type_check
  check (request_type in ('flight', 'hotel', 'transport', 'food', 'package', 'loan', 'other'));
alter table public.client_request_attachments drop constraint if exists client_request_attachments_kind_check;
alter table public.client_request_attachments add constraint client_request_attachments_kind_check
  check (kind in ('identity', 'supporting', 'message', 'quotation', 'purchase_order'));

-- El cliente puede adjuntar la OC desde su enlace privado, asociada al requerimiento de Préstamos.
create or replace function public.portal_upload_purchase_order(p_hash text, p_item uuid, p_file jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_request uuid; v_type text; v_id uuid; v_path text; v_name text; v_mime text; v_size bigint;
begin
  select id into v_request from public.client_requests where token_hash = p_hash and p_hash is not null and p_hash <> '' and status <> 'closed';
  if not found then raise exception 'portal:invalid'; end if;
  v_path := p_file->>'storage_path'; v_name := left(coalesce(p_file->>'file_name', ''), 200); v_mime := p_file->>'mime_type'; v_size := (p_file->>'size_bytes')::bigint;
  if v_path is null or left(v_path, length('requests/' || v_request::text || '/')) is distinct from ('requests/' || v_request::text || '/') then raise exception 'Ruta de archivo no válida.'; end if;
  if v_name = '' or v_mime not in ('application/pdf', 'image/png', 'image/jpeg', 'image/webp') or v_size not between 1 and 8388608 then raise exception 'Archivo de OC no válido.'; end if;
  if p_item is null then select request_type into v_type from public.client_requests where id = v_request;
  else select request_type into v_type from public.client_request_items where id = p_item and request_id = v_request; end if;
  if v_type is distinct from 'loan' then raise exception 'La OC solo se puede asociar a un requerimiento de Préstamos.'; end if;
  insert into public.client_request_attachments(request_id,item_id,kind,uploaded_by,file_name,mime_type,size_bytes,storage_path)
  values(v_request,p_item,'purchase_order','client',v_name,v_mime,v_size,v_path) returning id into v_id;
  update public.client_requests set last_activity_at=now(),last_message_author='client',agency_unread=agency_unread+1 where id=v_request;
  return v_id;
end; $$;
revoke all on function public.portal_upload_purchase_order(text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.portal_upload_purchase_order(text, uuid, jsonb) to service_role;

-- Las cotizaciones son archivos de agencia ligados a un préstamo (principal o adicional).
create or replace function public.agency_register_loan_quote(p_request uuid, p_item uuid, p_file jsonb) returns uuid
language plpgsql set search_path = public as $$
declare v_user uuid := public.cr_require_user(); v_type text; v_id uuid; v_path text; v_name text; v_mime text; v_size bigint;
begin
  v_path := p_file->>'storage_path'; v_name := left(coalesce(p_file->>'file_name', ''), 200);
  v_mime := p_file->>'mime_type'; v_size := (p_file->>'size_bytes')::bigint;
  if v_path is null or left(v_path, length('requests/' || p_request::text || '/')) is distinct from ('requests/' || p_request::text || '/') then raise exception 'Ruta de archivo no válida.'; end if;
  if v_name = '' or v_mime is null or v_mime not in ('application/pdf', 'image/png', 'image/jpeg', 'image/webp') or v_size is null or v_size not between 1 and 8388608 then raise exception 'Archivo de cotización no válido.'; end if;
  if p_item is null then
    select request_type into v_type from public.client_requests where id = p_request for update;
  else
    select request_type into v_type from public.client_request_items where id = p_item and request_id = p_request for update;
  end if;
  if not found then raise exception 'El requerimiento ya no existe.'; end if;
  if v_type is distinct from 'loan' then raise exception 'La cotización solo se puede asociar a un requerimiento de Préstamos.'; end if;
  insert into public.client_request_attachments (request_id, item_id, kind, uploaded_by, file_name, mime_type, size_bytes, storage_path)
  values (p_request, p_item, 'quotation', 'agency', v_name, v_mime, v_size, v_path) returning id into v_id;
  update public.client_requests set last_activity_at = now(), last_message_author = 'agency', agency_unread = 0 where id = p_request;
  insert into public.client_request_events (request_id, action, actor_user_id, meta)
  values (p_request, 'loan_quote_uploaded', v_user, jsonb_build_object('attachment_id', v_id, 'item_id', p_item));
  return v_id;
end;
$$;

create or replace function public.agency_update_loan_tracking(p_request uuid, p_item uuid, p_oc_number text, p_invoice_number text) returns void
language plpgsql set search_path = public as $$
declare v_user uuid := public.cr_require_user(); v_type text;
begin
  if p_item is null then
    update public.client_requests set oc_number = left(btrim(coalesce(p_oc_number, '')), 100), invoice_number = left(btrim(coalesce(p_invoice_number, '')), 100)
      where id = p_request and request_type = 'loan' returning request_type into v_type;
  else
    update public.client_request_items set oc_number = left(btrim(coalesce(p_oc_number, '')), 100), invoice_number = left(btrim(coalesce(p_invoice_number, '')), 100)
      where id = p_item and request_id = p_request and request_type = 'loan' returning request_type into v_type;
  end if;
  if not found then raise exception 'El requerimiento de Préstamos ya no existe.'; end if;
  update public.client_requests set last_activity_at = now(), last_message_author = 'agency', agency_unread = 0 where id = p_request;
  insert into public.client_request_events (request_id, action, actor_user_id, meta)
  values (p_request, 'loan_tracking_updated', v_user, jsonb_build_object('item_id', p_item));
end;
$$;

revoke all on function public.agency_register_loan_quote(uuid, uuid, jsonb), public.agency_update_loan_tracking(uuid, uuid, text, text) from public, anon;
grant execute on function public.agency_register_loan_quote(uuid, uuid, jsonb), public.agency_update_loan_tracking(uuid, uuid, text, text) to authenticated;

-- Añadir la información de seguimiento a la lectura pública. La Edge Function valida el hash del token antes de llamar esta función.
create or replace function public.portal_get(p_hash text, p_since timestamptz default null) returns jsonb
language plpgsql stable set search_path = public as $$
declare v public.client_requests;
begin
  select * into v from public.client_requests where token_hash = p_hash and p_hash is not null and p_hash <> '';
  if not found then return null; end if;
  return jsonb_build_object(
    'server_time', now(),
    'request', jsonb_build_object('status', v.status, 'created_at', v.created_at, 'submitted_at', v.submitted_at, 'closed_at', v.closed_at, 'client_name', v.client_name,
      'client_email', v.client_email, 'client_phone', v.client_phone, 'request_type', v.request_type, 'description', v.description, 'observations', v.observations,
      'details', v.details, 'last_message_author', v.last_message_author, 'oc_number', v.oc_number, 'invoice_number', v.invoice_number),
    'passengers', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'first_names', p.first_names, 'last_names', p.last_names, 'document_type', p.document_type,
      'document_number', p.document_number, 'birth_date', p.birth_date) order by p.position) from public.client_request_passengers p where p.request_id = v.id and p.item_id is null), '[]'::jsonb),
    'attachments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'passenger_id', a.passenger_id, 'message_id', a.message_id, 'item_id', a.item_id, 'file_name', a.file_name,
      'mime_type', a.mime_type, 'size_bytes', a.size_bytes, 'uploaded_by', a.uploaded_by, 'created_at', a.created_at) order by a.created_at) from public.client_request_attachments a where a.request_id = v.id and a.item_id is null), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'request_type', i.request_type, 'description', i.description, 'observations', i.observations, 'details', i.details, 'created_at', i.created_at,
        'oc_number', i.oc_number, 'invoice_number', i.invoice_number,
        'passengers', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'first_names', p.first_names, 'last_names', p.last_names, 'document_type', p.document_type,
          'document_number', p.document_number, 'birth_date', p.birth_date, 'item_id', p.item_id) order by p.position) from public.client_request_passengers p where p.item_id = i.id), '[]'::jsonb),
        'attachments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'passenger_id', a.passenger_id, 'message_id', a.message_id, 'item_id', a.item_id, 'file_name', a.file_name,
          'mime_type', a.mime_type, 'size_bytes', a.size_bytes, 'uploaded_by', a.uploaded_by, 'created_at', a.created_at) order by a.created_at) from public.client_request_attachments a where a.item_id = i.id), '[]'::jsonb))
      order by i.position) from public.client_request_items i where i.request_id = v.id), '[]'::jsonb),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'author', m.author, 'body', m.body, 'created_at', m.created_at) order by m.created_at, m.id)
      from public.client_request_messages m where m.request_id = v.id and (p_since is null or m.created_at > p_since)), '[]'::jsonb));
end;
$$;
revoke all on function public.portal_get(text, timestamptz) from public, anon, authenticated;
grant execute on function public.portal_get(text, timestamptz) to service_role;

-- El portal autenticado de administradores empresariales es otra vista de cliente y debe recibir los mismos datos.
create or replace function public.company_get_conversation(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v uuid := public.company_admin_company(); r public.client_requests;
begin
  select * into r from public.client_requests where id = p_id and company_id = v;
  if not found then raise exception 'Conversación no encontrada.'; end if;
  return jsonb_build_object(
    'request', jsonb_build_object('id', r.id, 'employee_name', r.client_name, 'created_at', r.created_at, 'last_activity_at', r.last_activity_at, 'submitted_at', r.submitted_at,
      'approval_status', r.approval_status, 'approval_updated_at', r.approval_updated_at, 'closed', r.status = 'closed', 'request_type', r.request_type,
      'description', r.description, 'observations', r.observations, 'details', r.details, 'oc_number', r.oc_number, 'invoice_number', r.invoice_number),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'request_type', i.request_type, 'description', i.description, 'observations', i.observations, 'details', i.details, 'created_at', i.created_at,
      'oc_number', i.oc_number, 'invoice_number', i.invoice_number) order by i.position) from public.client_request_items i where i.request_id = r.id), '[]'::jsonb),
    'passengers', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'item_id', p.item_id, 'first_names', p.first_names, 'last_names', p.last_names, 'document_type', p.document_type,
      'document_number', p.document_number, 'birth_date', p.birth_date) order by p.position) from public.client_request_passengers p where p.request_id = r.id), '[]'::jsonb),
    'attachments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'passenger_id', a.passenger_id, 'message_id', a.message_id, 'item_id', a.item_id, 'file_name', a.file_name,
      'mime_type', a.mime_type, 'size_bytes', a.size_bytes, 'uploaded_by', a.uploaded_by, 'created_at', a.created_at, 'storage_path', a.storage_path) order by a.created_at)
      from public.client_request_attachments a where a.request_id = r.id), '[]'::jsonb),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'author', m.author, 'body', m.body, 'created_at', m.created_at) order by m.created_at, m.id)
      from public.client_request_messages m where m.request_id = r.id), '[]'::jsonb),
    'approvals', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'action', h.action, 'from_status', h.from_status, 'to_status', h.to_status, 'actor_type', h.actor_type,
      'actor_label', h.actor_label, 'note', h.note, 'created_at', h.created_at) order by h.created_at, h.id)
      from public.conversation_approvals h where h.request_id = r.id), '[]'::jsonb));
end;
$$;
