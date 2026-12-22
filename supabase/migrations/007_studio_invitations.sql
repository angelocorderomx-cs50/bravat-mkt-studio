-- Una identidad por persona. El identificador interno supervisor mantiene el historial de Director.
begin;
alter table public.studio_members drop constraint studio_members_role_key;
create index studio_member_role on public.studio_members(role);
create schema if not exists studio_private;
revoke all on schema studio_private from public, anon, authenticated;
grant usage on schema studio_private to service_role;
create table studio_private.invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null check(email=lower(btrim(email)) and length(email) between 3 and 254),
  name text not null default '' check(length(name)<=80),
  role text not null check(role in ('admin','director')),
  token_hash text unique check(token_hash ~ '^[0-9a-f]{64}$'),
  invited_by uuid not null references public.studio_members(user_id),
  status text not null check(status in ('sending','pending','accepting','accepted','failed','cancelled')),
  created_at timestamptz not null default now(),
  last_attempt timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '48 hours',
  claim_id uuid unique,
  claimed_at timestamptz,
  accepted_at timestamptz,
  accepted_by uuid
);
alter table studio_private.invitations enable row level security;
revoke all on studio_private.invitations from public,anon,authenticated,service_role;
create unique index studio_open_invite on studio_private.invitations(email)
  where status not in ('accepted','cancelled');
create index studio_inviter on studio_private.invitations(invited_by,last_attempt);

-- El identificador aleatorio reservado por el servidor y el correo deben coincidir
-- en la propia transacción de Auth. Ningún metadato editable concede permisos.
create function studio_private.enroll_member() returns trigger
language plpgsql security definer set search_path='' as $$
declare inv studio_private.invitations;
begin
  select * into inv from studio_private.invitations where claim_id=new.id for update;
  if not found then return new; end if;
  if inv.status<>'accepting' or inv.expires_at<=clock_timestamp() or
     inv.email is distinct from lower(new.email) or not exists(
       select 1 from public.studio_members where user_id=inv.invited_by and role='admin'
     ) then raise exception 'Invitación inválida.'; end if;
  insert into public.studio_members(user_id,role)
    values(new.id,case inv.role when 'director' then 'supervisor' else 'admin' end);
  update studio_private.invitations set status='accepted',token_hash=null,claim_id=null,
    accepted_by=new.id,accepted_at=clock_timestamp() where id=inv.id;
  return new;
end;
$$;
revoke all on function studio_private.enroll_member() from public,anon,authenticated;
create trigger studio_enroll after insert on auth.users for each row
  execute function studio_private.enroll_member();

-- No devuelve secretos al listado. Solo el servidor puede reservar o consumir un enlace.
create function studio_private.invite_action(actor uuid, payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  op text := payload->>'op';
  digest text := payload->>'hash';
  addr text := lower(btrim(payload->>'email'));
  temp studio_private.invitations;
  stamp timestamptz:=clock_timestamp();
  summary jsonb;
begin
  if op in ('check','claim','release') then
    select * into temp from studio_private.invitations where token_hash=digest
      and expires_at>stamp and exists(select 1 from public.studio_members m
        where m.user_id=invited_by and m.role='admin') for update;
    if not found then return null; end if;
    if op='release' then
      update studio_private.invitations set status='pending',claim_id=null,claimed_at=null
        where id=temp.id and status='accepting' and claim_id=(payload->>'claim')::uuid;
      return '{}'::jsonb;
    end if;
    if temp.status<>'pending' and not (temp.status='accepting' and temp.claimed_at<stamp-interval '3 minutes')
      then return null; end if;
    summary:=jsonb_build_object('name',temp.name,'email',temp.email,'role',temp.role,'expires_at',temp.expires_at);
    if op='claim' then
      update studio_private.invitations set status='accepting',claim_id=gen_random_uuid(),claimed_at=stamp
        where id=temp.id returning * into temp;
      summary:=summary||jsonb_build_object('claim',temp.claim_id);
    end if;
    return summary;
  end if;

  if not exists(select 1 from public.studio_members where user_id=actor and role='admin')
    then raise exception 'Solo un Admin puede gestionar personas.'; end if;
  if op='list' then
    return jsonb_build_object(
      'members',coalesce((select jsonb_agg(jsonb_build_object('id',m.user_id,'email',u.email,
        'name',coalesce(i.name,''),'role',case m.role when 'admin' then 'admin' else 'director' end,
        'created_at',m.created_at) order by m.created_at) from public.studio_members m
        join auth.users u on m.user_id=u.id left join studio_private.invitations i on i.accepted_by=m.user_id),'[]'::jsonb),
      'invites',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'email',i.email,
        'name',i.name,'role',i.role,'expires_at',i.expires_at,'status',case
          when i.expires_at<=stamp then 'expired'
          when i.status='sending' and i.last_attempt < stamp-interval '3 minutes' then 'failed'
          when i.status='accepting' and i.claimed_at < stamp-interval '3 minutes' then 'pending'
          else i.status end) order by i.last_attempt desc)
        from studio_private.invitations i where i.status not in ('accepted','cancelled')),'[]'::jsonb));
  end if;
  if op in ('delivered','failed') then
    update studio_private.invitations set status=case op when 'delivered' then 'pending' else 'failed' end,
      token_hash=case op when 'delivered' then digest else null end
      where token_hash=digest and status='sending' and invited_by=actor;
    if not found then raise exception 'La invitación cambió. Actualiza la lista.'; end if;
    return '{}'::jsonb;
  end if;
  if op not in ('invite','resend','cancel') or op is null then raise exception 'Acción desconocida.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('studio-invitations',0));
  if op='invite' then
    if exists(select 1 from studio_private.invitations where email=addr and status not in ('accepted','cancelled'))
      then raise exception 'Ya existe una invitación. Reenvíala o cancélala.'; end if;
  else
    select * into temp from studio_private.invitations
      where id=(payload->>'id')::uuid and status not in ('accepted','cancelled') for update;
    if not found then raise exception 'La invitación ya no está disponible.'; end if;
    if (temp.status='accepting' and temp.claimed_at>stamp-interval '3 minutes')
       or (temp.status='sending' and temp.last_attempt>stamp-interval '3 minutes')
      then raise exception 'La invitación se está procesando.'; end if;
    if op='cancel' then
      update studio_private.invitations set status='cancelled',token_hash=null,claim_id=null where id=temp.id;
      return '{}'::jsonb;
    end if;
    addr:=temp.email;
  end if;
  if exists(select 1 from auth.users u where lower(u.email)=addr)
    then raise exception 'Ese correo ya tiene una cuenta.'; end if;
  if exists(select 1 from studio_private.invitations where email=addr and last_attempt>stamp-interval '1 minute')
    then raise exception 'Espera un minuto antes de reenviar.'; end if;
  if digest is null then raise exception 'Falta identificar el envío.'; end if;
  if op='invite' then
    insert into studio_private.invitations(email,name,role,token_hash,invited_by,status)
      values(addr,payload->>'name',payload->>'role',digest,actor,'sending') returning * into temp;
  else
    update studio_private.invitations set token_hash=digest,status='sending',invited_by=actor,
      claim_id=null,claimed_at=null,expires_at=stamp+interval '48 hours',last_attempt=stamp
      where id=temp.id returning * into temp;
  end if;
  return jsonb_build_object('email',temp.email,'name',temp.name,'role',temp.role);
end;
$$;

create function public.studio_manage_invite(p_actor uuid,p_input jsonb) returns jsonb
language sql security invoker set search_path='' as $$
  select studio_private.invite_action(p_actor,p_input);
$$;
revoke all on function studio_private.invite_action(uuid,jsonb),public.studio_manage_invite(uuid,jsonb)
  from public,anon,authenticated;
grant execute on function studio_private.invite_action(uuid,jsonb),public.studio_manage_invite(uuid,jsonb)
  to service_role;

-- Admin y Director revisan la misma versión y generan el mismo historial.
create or replace function public.studio_action(p_user_id uuid, p_action jsonb)
returns jsonb language plpgsql security invoker set search_path = public, pg_temp set timezone = 'UTC' as $$
declare
  member_role text;
  piece public.content_pieces;
  trend public.trends;
  result jsonb;
  decision text := p_action->>'action';
  recipient text := p_action->>'target_agent_key';
  note text := btrim(coalesce(p_action->>'comment', ''));
begin
  select role into member_role from public.studio_members where user_id = p_user_id;
  if not found then raise exception 'Usuario sin acceso al estudio.'; end if;
  case p_action->>'type'
    when 'review' then
      if member_role not in ('admin','supervisor') then raise exception 'Requiere un Director o Admin.'; end if;
      select * into piece from public.content_pieces where id = (p_action->>'piece_id')::uuid for update;
      if not found or piece.status <> 'pending_approval' then
        raise exception 'Esta pieza ya no está pendiente de revisión.';
      end if;
      if piece.is_sample then raise exception 'Las piezas de ejemplo son de solo lectura.'; end if;
      if piece.updated_at is distinct from (p_action->>'expected_updated_at')::timestamptz then
        raise exception 'La pieza cambió. Actualiza la vista antes de decidir.';
      end if;
      if decision is null or decision not in ('approved','changes_requested','rejected') then
        raise exception 'Decisión inválida.';
      end if;
      if decision <> 'approved' and note = '' then raise exception 'Explica el motivo de tu decisión.'; end if;
      if decision = 'changes_requested' then
        if recipient is null or recipient not in ('director','creator','copy','designer','video')
          or not exists(select 1 from public.agents where key=recipient and is_active) then
          raise exception 'Selecciona un agente de producción activo.';
        end if;
      else
        recipient := null;
      end if;
      update public.content_pieces set
        status = decision, reviewer_notes = note,
        assigned_agent_key = case when decision = 'approved' then 'smm' else recipient end,
        revision_count = revision_count + case when decision = 'changes_requested' then 1 else 0 end
        where id = piece.id returning * into piece;
      insert into public.approval_events (piece_id, reviewer_id, action, target_agent_key, comment, piece_snapshot)
        values (piece.id, p_user_id, decision, recipient, note, to_jsonb(piece));
      return to_jsonb(piece);

    when 'convert' then
      select * into trend from public.trends where id = (p_action->>'trend_id')::uuid for update;
      if not found or trend.status <> 'new' then raise exception 'La tendencia ya no está disponible.'; end if;
      if trend.is_sample then raise exception 'Las tendencias de ejemplo son de solo lectura.'; end if;
      if not exists (select 1 from public.brands where id = trend.brand_id and active) then
        raise exception 'La marca está inactiva.';
      end if;
      insert into public.content_pieces
        (brand_id, trend_id, title, goal, format, channels, target_date, status, assigned_agent_key)
      values (trend.brand_id, trend.id, trend.title, p_action->>'goal', p_action->>'format',
        array(select jsonb_array_elements_text(p_action->'channels')), (p_action->>'target_date')::date,
        'idea', 'director') returning * into piece;
      update public.trends set status = 'selected' where id = trend.id;
      return to_jsonb(piece);

    when 'agent' then
      update public.agents set system_prompt = p_action->>'system_prompt',
        model_name = p_action->>'model_name', is_active = (p_action->>'is_active')::boolean
        where key = p_action->>'key' returning to_jsonb(agents.*) into result;
    when 'brand' then
      update public.brands set brand_md = p_action->>'brand_md', palette = p_action->'palette',
        banned_words = array(select jsonb_array_elements_text(p_action->'banned_words')),
        approved_ctas = array(select jsonb_array_elements_text(p_action->'approved_ctas'))
        where id = (p_action->>'id')::uuid returning to_jsonb(brands.*) into result;
    else raise exception 'Acción desconocida.';
  end case;
  if result is null then raise exception 'No se encontró el registro.'; end if;
  return result;
end;
$$;

create or replace function public.studio_learning_event() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  piece public.content_pieces;
  network text;
  body text;
begin
  if new.action not in ('approved','changes_requested','rejected')
      or new.piece_snapshot is null
      or not exists (select 1 from public.studio_members
                      where user_id=new.reviewer_id and role in ('admin','supervisor')) then
    return new;
  end if;
  select * into piece from public.content_pieces where id=new.piece_id;
  if not found or piece.is_sample or public.studio_n8n_test(piece)
      or new.piece_snapshot->>'id' is distinct from piece.id::text
      or new.piece_snapshot->>'brand_id' is distinct from piece.brand_id::text
      or new.piece_snapshot->>'status' is distinct from new.action then
    return new;
  end if;
  if new.action<>'approved' then
    insert into public.learning_jobs(id,piece_id,brand_id)
      values(new.id,piece.id,piece.brand_id) on conflict(id) do nothing;
    return new;
  end if;
  update public.agent_learnings set successes=successes+1
   where brand_id=piece.brand_id and id=any(piece.applied_learning_ids);
  if piece.revision_count<>0 then return new; end if;
  foreach network in array piece.channels loop
    body:=btrim(new.piece_snapshot->'copy_by_channel'->>network);
    if coalesce(body,'')='' then continue; end if;
    insert into public.agent_learnings
      (brand_id,agent_key,channel,learning_type,title,rule_text,
       source_piece_id,source_event_id,confidence)
    values(piece.brand_id,'all',network,'golden_example',
      array_to_string((regexp_split_to_array(coalesce(nullif(btrim(regexp_replace(piece.title,'[[:space:]]+',' ','g')),''),'Ejemplo aprobado'),' '))[1:8],' '),
      concat_ws(E'\n',piece.title,
        nullif(new.piece_snapshot#>>'{hooks_ab,a}',''),
        nullif(new.piece_snapshot#>>'{hooks_ab,b}',''),body,
        nullif(new.piece_snapshot->>'cta','')),
      piece.id,new.id,100)
    on conflict do nothing;
  end loop;
  return new;
end;
$$;

create or replace function public.studio_approved(p_piece public.content_pieces)
returns boolean language sql stable security invoker set search_path='' set timezone='UTC' as $$
  select not public.studio_n8n_test(p_piece) and exists (
    select 1 from public.approval_events e
    join public.studio_members m on e.reviewer_id=m.user_id and m.role in ('admin','supervisor')
    where e.piece_id=p_piece.id and e.action='approved'
      and ('{"applied_learning_ids":[]}'::jsonb || e.piece_snapshot) - fields.ignored = to_jsonb(p_piece) - fields.ignored
      and e.id=(
        select id from public.approval_events where piece_id=p_piece.id and action<>'scheduled'
        order by created_at desc limit 1
      )
  )
  from (values (array['status','assigned_agent_key','scheduled_for','published_at','published_urls',
    'updated_at','buffer_post_ids','buffer_due_at','buffer_selected_channels'])) as fields(ignored);
$$;

-- La programación posterior no genera una segunda aprobación. La reserva exige
-- que se conserve la versión aprobada y que no haya un envío anterior en curso.
create function public.studio_can_publish(p_id uuid,p_version timestamptz)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists(select 1 from public.content_pieces p join public.brands b on b.id=p.brand_id
    where p.id=p_id and p.updated_at=p_version and b.active and b.slug='bravat' and not p.is_sample
    and p.status='approved' and p.buffer_post_ids='{}' and cardinality(p.buffer_selected_channels)=0
    and public.studio_approved(p));
$$;
revoke all on function public.studio_can_publish(uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.studio_can_publish(uuid,timestamptz) to service_role;
commit;
