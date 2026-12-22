-- La revisión humana y su registro de aprendizaje se guardan en la misma transacción.
begin;

create table public.agent_learnings (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.brands(id),
  agent_key text not null default 'all' check (agent_key in
    ('all','researcher','director','creator','copy','designer','video','smm')),
  channel text check (channel in ('gbp','facebook','instagram','tiktok')),
  learning_type text not null check (learning_type in ('do','avoid','golden_example')),
  title text not null check (title ~ '[^[:space:]]' and
    cardinality(regexp_split_to_array(btrim(title),'[[:space:]]+')) <= 8),
  rule_text text not null check (btrim(rule_text) <> ''),
  source_piece_id uuid,
  source_event_id uuid references public.approval_events(id),
  occurrences integer not null default 1 check (occurrences >= 1),
  confidence integer not null default 50 check (confidence between 0 and 100),
  is_active boolean not null default true,
  is_promoted boolean not null default false,
  times_applied integer not null default 0 check (times_applied >= 0),
  successes integer not null default 0 check (successes >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (source_piece_id,brand_id) references public.content_pieces(id,brand_id)
);
create index learning_feed on public.agent_learnings
  (brand_id,agent_key,is_active,is_promoted desc,confidence desc,updated_at desc);
create index learning_piece on public.agent_learnings(source_piece_id,brand_id);
create unique index learning_source on public.agent_learnings(source_event_id,coalesce(channel,''))
  where source_event_id is not null;

-- La tarea persiste si el modelo no responde. El ID guardado mantiene la idempotencia
-- incluso cuando después el Director Creativo borra el aprendizaje correspondiente.
create table public.learning_jobs (
  id uuid primary key references public.approval_events(id),
  piece_id uuid not null,
  brand_id uuid not null references public.brands(id),
  status text not null default 'pending' check (status in ('pending','processing','done','ignored')),
  learning_id uuid,
  error_message text,
  updated_at timestamptz not null default now(),
  foreign key (piece_id,brand_id) references public.content_pieces(id,brand_id)
);
create index learning_jobs_piece on public.learning_jobs(piece_id,brand_id);
create index learning_jobs_queue on public.learning_jobs(status,updated_at) where status in ('pending','processing');
create index learning_jobs_brand on public.learning_jobs(brand_id,status);

alter table public.agent_learnings enable row level security;
alter table public.learning_jobs enable row level security;
revoke all on public.agent_learnings, public.learning_jobs from public,anon,authenticated,service_role;
grant select on public.agent_learnings, public.learning_jobs to authenticated,service_role;
grant insert,update,delete on public.agent_learnings to service_role;
grant insert,update on public.learning_jobs to service_role;
create policy members_read on public.agent_learnings for select to authenticated
  using (exists(select 1 from public.studio_members where user_id=(select auth.uid())));
create policy members_read on public.learning_jobs for select to authenticated
  using (exists(select 1 from public.studio_members where user_id=(select auth.uid())));
create trigger touch before update on public.agent_learnings
  for each row execute function public.studio_touch();
create trigger touch before update on public.learning_jobs
  for each row execute function public.studio_touch();

alter table public.content_pieces add column applied_learning_ids uuid[] not null default '{}';

-- El historial es acumulativo. Una corrección puede agregar reglas, pero no volver
-- a sumar las anteriores ni borrar la referencia histórica a una regla eliminada.
create function public.studio_track_learnings() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  prior_ids uuid[] := '{}';
  added uuid[];
begin
  if tg_op='UPDATE' then
    prior_ids:=old.applied_learning_ids;
    if new.brand_id<>old.brand_id and cardinality(prior_ids)>0 then
      raise exception 'Las reglas aplicadas pertenecen a otra marca.';
    end if;
  end if;
  if array_position(new.applied_learning_ids,null::uuid) is not null then
    raise exception 'Falta el identificador de una regla aplicada.';
  end if;
  added:=array(select distinct item from unnest(new.applied_learning_ids) item
               where not (item=any(prior_ids)) order by item);
  new.applied_learning_ids:=prior_ids || added;
  if cardinality(added)=0 then return new; end if;
  if new.is_sample or public.studio_n8n_test(new) then
    raise exception 'Las piezas de ejemplo no consumen reglas.';
  end if;
  return new;
end;
$$;
create trigger track_learnings before insert or update of applied_learning_ids,brand_id
  on public.content_pieces for each row execute function public.studio_track_learnings();

-- Contar solo si la pieza se guardó. Un INSERT ... ON CONFLICT DO NOTHING
-- también dispara BEFORE, pero no debe sumar usos ni afectar las métricas.
create function public.studio_count_learnings() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  added uuid[] := new.applied_learning_ids;
  counted integer;
begin
  if tg_op='UPDATE' then
    added:=array(select item from unnest(new.applied_learning_ids) item
                 where not (item=any(old.applied_learning_ids)));
  end if;
  if cardinality(added)=0 then return new; end if;
  update public.agent_learnings set times_applied=times_applied+1
   where brand_id=new.brand_id and id=any(added);
  get diagnostics counted=row_count;
  if counted<>cardinality(added) then
    raise exception 'Una regla aplicada no existe o pertenece a otra marca.';
  end if;
  return new;
end;
$$;
create trigger count_learnings after insert or update of applied_learning_ids
  on public.content_pieces for each row execute function public.studio_count_learnings();

-- Solo se consideran decisiones reales registradas con la versión revisada.
create function public.studio_learning_event() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  piece public.content_pieces;
  network text;
  body text;
begin
  if new.action not in ('approved','changes_requested','rejected')
      or new.piece_snapshot is null
      or not exists (select 1 from public.studio_members
                      where user_id=new.reviewer_id and role='supervisor') then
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
create trigger learning_event after insert on public.approval_events
  for each row execute function public.studio_learning_event();

create function public.studio_claim_learning(p_piece uuid default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  job public.learning_jobs;
  event public.approval_events;
begin
  select * into job from public.learning_jobs
   where (p_piece is null or piece_id=p_piece)
     and (status='pending' or (status='processing' and updated_at<clock_timestamp()-interval '6 minutes'))
   order by updated_at,id limit 1 for update skip locked;
  if not found then return null; end if;
  update public.learning_jobs set status='processing' where id=job.id;
  select * into strict event from public.approval_events where id=job.id;
  return jsonb_build_object(
    'id',event.id,'brand_id',job.brand_id,'piece_id',job.piece_id,
    'agent_key',coalesce(event.target_agent_key,'all'),'action',event.action,
    'comment',event.comment,'channels',event.piece_snapshot->'channels'
  );
end;
$$;

create function public.studio_save_learning(
  p_event uuid,p_type text,p_title text,p_rule text,p_channel text,p_match uuid default null
) returns uuid language plpgsql security invoker set search_path='' as $$
declare
  job public.learning_jobs;
  event public.approval_events;
  target text;
  kind text;
  certainty integer;
  result uuid;
begin
  select * into job from public.learning_jobs where id=p_event for update;
  if not found then raise exception 'No existe la revisión solicitada.'; end if;
  if job.status='done' then return job.learning_id; end if;
  if job.status<>'processing' then raise exception 'Primero toma la tarea de aprendizaje.'; end if;
  select * into strict event from public.approval_events where id=p_event;
  if p_channel is not null and not coalesce((event.piece_snapshot->'channels') ? p_channel,false) then
    raise exception 'El canal no corresponde a esta revisión.';
  end if;
  target:=coalesce(event.target_agent_key,'all');
  kind:=case when event.action='rejected' then 'avoid' else p_type end;
  certainty:=case when event.action='rejected' then 80 else 50 end;
  if kind is null or kind not in ('do','avoid')
     or coalesce(btrim(p_rule),'')='' or coalesce(btrim(p_title),'')='' then
    raise exception 'Revisa la regla y su título.';
  end if;

  -- El bloqueo por marca evita crear dos reglas idénticas desde decisiones simultáneas.
  perform pg_advisory_xact_lock(hashtextextended(job.brand_id::text,0));
  select l.id into result from public.agent_learnings l
   where l.brand_id=job.brand_id and l.agent_key=target
     and l.channel is not distinct from p_channel and l.learning_type=kind
     and (l.id=p_match or
         btrim(regexp_replace(lower(l.rule_text),'[^[:alnum:]]+',' ','g')) =
         btrim(regexp_replace(lower(p_rule),'[^[:alnum:]]+',' ','g')))
   order by (l.id=p_match) desc nulls last,l.is_promoted desc,l.created_at,l.id
   limit 1 for update;
  if result is null then
    insert into public.agent_learnings(
      brand_id,agent_key,channel,learning_type,title,rule_text,
      source_piece_id,source_event_id,confidence)
    values(job.brand_id,target,p_channel,kind,btrim(p_title),btrim(p_rule),
      job.piece_id,p_event,certainty) returning id into result;
  else
    update public.agent_learnings
       set occurrences=occurrences+1,
           confidence=least(100,greatest(certainty,confidence+15)),
           is_promoted=true
     where id=result;
  end if;
  update public.learning_jobs set status='done',learning_id=result,error_message=null where id=p_event;
  return result;
end;
$$;
revoke all on function public.studio_track_learnings(),public.studio_count_learnings(),public.studio_learning_event(),
  public.studio_claim_learning(uuid),public.studio_save_learning(uuid,text,text,text,text,uuid)
  from public,anon,authenticated;
grant execute on function public.studio_claim_learning(uuid),
  public.studio_save_learning(uuid,text,text,text,text,uuid) to service_role;

create or replace function public.finish_studio_day(p_brand uuid,p_day date,p_lease uuid,p_ideas jsonb,
  p_index integer,p_draft jsonb) returns uuid
language plpgsql security invoker set search_path = public,pg_temp as $$
declare
  proposal jsonb;
  candidate uuid;
  chosen uuid;
  idx integer := 0;
  result_id uuid;
  media text[] := array['gbp','facebook','instagram','tiktok'];
begin
  perform 1 from public.daily_jobs where brand_id=p_brand and work_day=p_day
    and lease=p_lease and state='running' for update;
  if not found then raise exception 'La generación de hoy ya terminó o venció.'; end if;
  if (select count(distinct agent_key) from public.agent_runs
        where daily_lease=p_lease and brand_id=p_brand and status='succeeded'
        and agent_key in ('researcher','director','creator','copy')) <> 4 then
    raise exception 'Faltan etapas para completar la pieza.';
  end if;
  if not (p_draft->'copy_by_channel' ?& media) or coalesce(p_draft->>'script','')='' then
    raise exception 'Falta el guion o un canal de la pieza.';
  end if;
  for proposal in select * from jsonb_array_elements(p_ideas) loop
    insert into public.trends(brand_id,title,summary,source_url,hook_suggestion,channel_fit,impact_score,status)
      values(p_brand,proposal->>'title',proposal->>'summary','',proposal->>'hook_suggestion',
        media,(proposal->>'impact_score')::integer,case when idx=p_index then 'selected' else 'new' end)
      returning id into candidate;
    if idx=p_index then chosen := candidate; end if;
    idx := idx+1;
  end loop;
  if chosen is null then raise exception 'Falta elegir la idea.'; end if;
  insert into public.content_pieces(brand_id,trend_id,title,pillar,goal,format,channels,
     status,brief,script,copy_by_channel,hooks_ab,cta,hashtags,target_date,applied_learning_ids)
    values(p_brand,chosen,p_draft->>'title',p_draft->>'pillar',p_draft->>'goal',
      p_draft->>'format',media,'pending_approval',p_draft->'brief',p_draft->>'script',
      p_draft->'copy_by_channel',p_draft->'hooks_ab',p_draft->>'cta',
      array(select jsonb_array_elements_text(p_draft->'hashtags')),p_day,
      array(select jsonb_array_elements_text(p_draft->'applied_learning_ids')::uuid))
    returning id into result_id;
  update public.agent_runs set piece_id=result_id where daily_lease=p_lease and brand_id=p_brand;
  update public.daily_jobs set state='done',piece_id=result_id where brand_id=p_brand and work_day=p_day;
  return result_id;
end;
$$;

-- Las versiones aprobadas antes de esta migración no tenían reglas aplicadas.
create or replace function public.studio_approved(p_piece public.content_pieces)
returns boolean language sql stable security invoker set search_path='' set timezone='UTC' as $$
  select not public.studio_n8n_test(p_piece) and exists (
    select 1 from public.approval_events e
    join public.studio_members m on e.reviewer_id=m.user_id and m.role='supervisor'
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


-- La migración cubre las instalaciones existentes y seed.sql invoca la misma función
-- después de insertar las marcas en instalaciones nuevas. No revierte ediciones o pausas.
create function public.studio_seed_bravat_learnings() returns void
language sql security invoker set search_path='' as $$
  insert into public.agent_learnings(id,brand_id,agent_key,channel,learning_type,title,rule_text)
  select r.id::uuid,b.id,'all',null,r.kind,r.title,r.rule
    from public.brands b cross join (values
      ('bb000000-0001-4000-8000-000000000001','do','Usa el término inmobiliaria',
       'Usa «inmobiliaria» en vez de «agencia», salvo en el nombre oficial Bravat Agencia Total.'),
      ('bb000000-0001-4000-8000-000000000002','do','Capta la atención al inicio',
       'Abre con un gancho claro en los primeros dos segundos.'),
      ('bb000000-0001-4000-8000-000000000003','avoid','Respeta los precios en MXN',
       'Evita redondear o inventar precios. Usa los importes exactos de la guía en MXN.'),
      ('bb000000-0001-4000-8000-000000000004','avoid','Evita tecnicismos',
       'Evita tecnicismos. Explica el beneficio con palabras cotidianas.')
    ) r(id,kind,title,rule)
   where b.slug='bravat'
     and not exists(select 1 from public.agent_learnings l
                     where l.brand_id=b.id and l.agent_key='all' and l.channel is null
                       and l.learning_type=r.kind and l.rule_text=r.rule)
  on conflict(id) do nothing;
$$;
revoke all on function public.studio_seed_bravat_learnings() from public,anon,authenticated;
grant execute on function public.studio_seed_bravat_learnings() to service_role;
select public.studio_seed_bravat_learnings();

commit;
