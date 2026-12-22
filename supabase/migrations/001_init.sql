-- Ejecutar una vez en un proyecto NUEVO de Supabase, con Auth y Storage activos.
-- Las cuentas se crean en Auth y se autorizan por UUID desde el editor SQL.
begin;

create table public.studio_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text unique not null check (role in ('supervisor', 'admin')),
  created_at timestamptz not null default now()
);

create table public.brands (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  brand_md text not null default '',
  palette jsonb not null default '[]',
  banned_words text[] not null default '{}',
  approved_ctas text[] not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.agents (
  id uuid primary key default gen_random_uuid(),
  key text unique not null check (key in ('researcher','director','creator','copy','designer','video','smm')),
  name text not null,
  role_description text not null,
  system_prompt text not null,
  model_name text not null,
  is_active boolean not null default true,
  sort_order int not null,
  updated_at timestamptz not null default now()
);

create table public.trends (
  id uuid primary key default gen_random_uuid(),
  is_sample boolean not null default false,
  brand_id uuid not null references public.brands(id),
  title text not null,
  summary text not null,
  source_url text not null,
  hook_suggestion text not null,
  channel_fit text[] not null check (cardinality(channel_fit) > 0 and
    channel_fit <@ array['gbp','facebook','instagram','tiktok']),
  impact_score int not null check (impact_score between 1 and 100),
  status text not null default 'new' check (status in ('new','selected','discarded')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, brand_id)
);

create table public.content_pieces (
  id uuid primary key default gen_random_uuid(),
  is_sample boolean not null default false,
  brand_id uuid not null references public.brands(id),
  trend_id uuid,
  title text not null,
  pillar text not null default '',
  goal text not null default '',
  format text not null check (format in ('carousel','single_image','reel_video','text_post','gbp_update')),
  channels text[] not null check (cardinality(channels) > 0 and
    channels <@ array['gbp','facebook','instagram','tiktok']),
  status text not null default 'idea' check (status in (
    'idea','brief_ready','script_ready','copy_ready','design_ready','video_ready',
    'pending_approval','changes_requested','approved','scheduled','published','rejected'
  )),
  assigned_agent_key text references public.agents(key),
  brief jsonb not null default '{}' check (jsonb_typeof(brief) = 'object'),
  script text not null default '',
  copy_by_channel jsonb not null default '{}' check (jsonb_typeof(copy_by_channel) = 'object'),
  hooks_ab jsonb not null default '{}' check (jsonb_typeof(hooks_ab) = 'object'),
  cta text not null default '',
  hashtags text[] not null default '{}',
  design_assets jsonb not null default '[]' check (jsonb_typeof(design_assets) = 'array'),
  video_url text,
  video_thumbnail_url text,
  target_date date default ((now() at time zone 'America/Tijuana')::date + 3),
  scheduled_for timestamptz,
  published_at timestamptz,
  published_urls jsonb not null default '{}' check (jsonb_typeof(published_urls) = 'object'),
  reviewer_notes text not null default '',
  revision_count int not null default 0 check (revision_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (trend_id, brand_id) references public.trends(id, brand_id),
  unique (id, brand_id)
);

create table public.approval_events (
  id uuid primary key default gen_random_uuid(),
  piece_id uuid not null references public.content_pieces(id),
  reviewer_id uuid references auth.users(id) on delete set null,
  action text not null check (action in ('approved','changes_requested','rejected','scheduled')),
  target_agent_key text references public.agents(key),
  comment text not null default '',
  piece_snapshot jsonb,
  created_at timestamptz not null default now()
);

create table public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.brands(id),
  piece_id uuid,
  agent_key text not null references public.agents(key),
  requested_by uuid references auth.users(id) on delete set null,
  requested_schedule timestamptz,
  input_status text,
  status text not null check (status in ('running','succeeded','failed')),
  model_used text not null,
  tokens_input int not null default 0 check (tokens_input >= 0),
  tokens_output int not null default 0 check (tokens_output >= 0),
  cost_usd numeric(10,4) not null default 0 check (cost_usd >= 0),
  duration_ms int not null default 0 check (duration_ms >= 0),
  error_message text,
  output_preview text not null default '',
  output jsonb not null default '{}',
  output_stage text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (piece_id, brand_id) references public.content_pieces(id, brand_id)
);

create table public.channel_metrics (
  id uuid primary key default gen_random_uuid(),
  piece_id uuid not null references public.content_pieces(id),
  channel text not null check (channel in ('gbp','facebook','instagram','tiktok')),
  recorded_at date not null,
  impressions int not null default 0 check (impressions >= 0),
  reach int not null default 0 check (reach >= 0),
  clicks int not null default 0 check (clicks >= 0),
  likes int not null default 0 check (likes >= 0),
  comments int not null default 0 check (comments >= 0),
  shares int not null default 0 check (shares >= 0),
  leads_generated int not null default 0 check (leads_generated >= 0),
  unique (piece_id, channel, recorded_at)
);

create index trends_feed on public.trends (brand_id, status, impact_score desc);
create index pieces_queue on public.content_pieces (brand_id, status, updated_at desc);
create index pieces_target on public.content_pieces (brand_id, target_date);
create index pieces_calendar on public.content_pieces (brand_id, scheduled_for) where scheduled_for is not null;
create index pieces_published on public.content_pieces (brand_id, published_at) where published_at is not null;
create index pieces_trend on public.content_pieces (trend_id, brand_id);
create index events_history on public.approval_events (piece_id, created_at desc);
create index events_reviewer on public.approval_events (reviewer_id);
create index runs_history on public.agent_runs (brand_id, agent_key, created_at desc);
create index runs_piece on public.agent_runs (piece_id, created_at desc);
create unique index runs_exclusive_piece on public.agent_runs (piece_id) where status = 'running';
create unique index runs_exclusive_research on public.agent_runs (brand_id) where status = 'running' and piece_id is null;
create index runs_by_agent on public.agent_runs (agent_key, created_at desc);
create index runs_piece_brand on public.agent_runs (piece_id, brand_id, created_at desc);
create index runs_requester on public.agent_runs (requested_by);
create index events_target on public.approval_events (target_agent_key, created_at desc);
create index pieces_owner on public.content_pieces (assigned_agent_key, status);
create index metrics_day on public.channel_metrics (recorded_at, channel);

create function public.studio_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

-- RLS para lecturas. Las escrituras pasan por las funciones transaccionales del servidor.
-- La política de miembros permite consultar solo el rol propio y no admite autoinscripción.
alter table public.studio_members enable row level security;
revoke all on public.studio_members from public, anon, authenticated, service_role;
grant select on public.studio_members to authenticated, service_role;
create policy own_membership on public.studio_members for select to authenticated
  using (user_id = (select auth.uid()));

do $$
declare tbl text;
begin
  foreach tbl in array array['brands','agents','trends','content_pieces','approval_events','agent_runs','channel_metrics']
  loop
    execute format('alter table public.%I enable row level security', tbl);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', tbl);
    execute format('grant select on public.%I to authenticated, service_role', tbl);
    execute format(
      'create policy members_read on public.%I for select to authenticated
       using (exists (select 1 from public.studio_members where user_id = (select auth.uid())))', tbl
    );
    if tbl not in ('approval_events','channel_metrics') then
      execute format('create trigger touch before update on public.%I for each row execute function public.studio_touch()', tbl);
    end if;
  end loop;
end;
$$;
grant update on public.brands, public.agents to service_role;
grant insert, update on public.trends, public.content_pieces, public.agent_runs, public.channel_metrics to service_role;
grant insert on public.approval_events to service_role;

-- Archivos pequeños y privados. Subir una nueva versión con una ruta distinta protege
-- la referencia aprobada. Los videos se conservan en Drive o R2.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('studio-art','studio-art',false,5242880,array['image/jpeg','image/png','image/webp','image/avif']);
create policy studio_read on storage.objects for select to authenticated using (
  bucket_id = 'studio-art' and exists (select 1 from public.studio_members where user_id = (select auth.uid()))
);
create policy studio_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'studio-art' and exists (select 1 from public.studio_members where user_id = (select auth.uid()))
);

-- La API resuelve p_user_id a partir de la sesión verificada. El cuerpo de la
-- petición nunca elige al revisor. Todas las funciones de negocio son invoker.
create function public.studio_action(p_user_id uuid, p_action jsonb)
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
      if member_role <> 'supervisor' then raise exception 'Solo la supervisora puede decidir sobre una pieza.'; end if;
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
        if recipient is null or recipient = 'smm' or
           not exists (select 1 from public.agents where key = recipient) or
           (recipient = 'video' and piece.format <> 'reel_video') or
           (recipient = 'designer' and piece.format in ('text_post','gbp_update')) then
          raise exception 'Selecciona un agente de producción adecuado para el formato.';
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

-- Se exige un evento humano real y que el contenido coincida con la copia
-- aprobada. Una fila de ejemplo en estado approved por sí sola no autoriza nada.
create function public.studio_approved(p_piece public.content_pieces)
returns boolean language sql stable security invoker set search_path = public, pg_temp set timezone = 'UTC' as $$
  select exists (
    select 1 from public.approval_events e
    join public.studio_members m on e.reviewer_id = m.user_id and m.role = 'supervisor'
    where e.piece_id = p_piece.id and e.action = 'approved'
      and e.piece_snapshot - fields.ignored = to_jsonb(p_piece) - fields.ignored
      and e.id = (
        select id from public.approval_events where piece_id = p_piece.id and action <> 'scheduled'
        order by created_at desc limit 1
      )
  )
  from (values (array['status','assigned_agent_key','scheduled_for','published_at','published_urls','updated_at']))
    as fields(ignored);
$$;

-- El bloqueo de la pieza serializa dos clics simultáneos. Los índices parciales
-- protegen también contra otros procesos que intenten iniciar la misma tarea.
create function public.dispatch_agent(
  p_user_id uuid, p_brand_id uuid, p_piece_id uuid, p_agent_key text, p_scheduled_for timestamptz default null
) returns jsonb language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  agent public.agents;
  brand public.brands;
  piece public.content_pieces;
  trend public.trends;
  expected text;
  run_id uuid;
begin
  if not exists (select 1 from public.studio_members where user_id = p_user_id) then
    raise exception 'Usuario sin acceso al estudio.';
  end if;
  select * into agent from public.agents where key = p_agent_key and is_active for share;
  if not found then raise exception 'El agente no está activo.'; end if;
  select * into brand from public.brands where id = p_brand_id and active;
  if not found then raise exception 'La marca no está activa.'; end if;
  if p_piece_id is null then
    if p_agent_key <> 'researcher' then raise exception 'Elige una pieza antes de enviar la tarea.'; end if;
  else
    select * into piece from public.content_pieces where id = p_piece_id and brand_id = p_brand_id for update;
    if not found then raise exception 'La pieza no pertenece a esta marca.'; end if;
    if piece.is_sample then raise exception 'Las piezas de ejemplo son de solo lectura.'; end if;
    select * into trend from public.trends where id = piece.trend_id;
    expected := case piece.status
      when 'idea' then 'director'
      when 'brief_ready' then 'creator'
      when 'script_ready' then 'copy'
      when 'copy_ready' then 'designer'
      when 'design_ready' then 'video'
      when 'changes_requested' then nullif(piece.assigned_agent_key, 'smm')
      when 'approved' then 'smm'
      when 'scheduled' then 'smm'
      when 'published' then 'smm'
    end;
    if expected is distinct from p_agent_key
       or (piece.status <> 'published' and piece.assigned_agent_key is distinct from p_agent_key)
       or (p_agent_key = 'video' and piece.format <> 'reel_video')
       or (p_agent_key = 'designer' and piece.format in ('text_post','gbp_update')) then
      raise exception 'El agente no corresponde a la etapa de esta pieza.';
    end if;
    if p_agent_key = 'smm' then
      if not public.studio_approved(piece) then raise exception 'Falta la aprobación humana de esta versión.'; end if;
      if piece.status = 'scheduled' and (piece.scheduled_for is null or piece.scheduled_for > now()) then
        raise exception 'Aún no llega la hora de publicación.';
      end if;
    end if;
  end if;
  if p_scheduled_for is not null and
     (p_agent_key <> 'smm' or piece.status <> 'approved' or p_scheduled_for <= now()) then
    raise exception 'Selecciona una fecha futura para una pieza aprobada.';
  end if;
  begin
    insert into public.agent_runs
      (piece_id, brand_id, agent_key, status, model_used, requested_by, requested_schedule, input_status)
    values (p_piece_id, p_brand_id, p_agent_key, 'running', agent.model_name, p_user_id, p_scheduled_for, piece.status)
    returning id into run_id;
  exception when unique_violation then
    raise exception 'Ya hay una ejecución en curso para esta tarea.';
  end;
  return jsonb_build_object('run_id',run_id, 'agent',agent, 'brand',brand, 'piece',
    case when piece.id is not null then to_jsonb(piece) end, 'trend',
    case when trend.id is not null then to_jsonb(trend) end, 'scheduled_for',p_scheduled_for);
end;
$$;

-- El webhook recibe la salida de una ejecución existente. No acepta identificadores
-- de revisor, pieza, agente, estado editorial o marca elegidos por el remitente.
create function public.agent_update(p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  job public.agent_runs;
  piece public.content_pieces;
  new_trend public.trends;
  outcome text := p_payload->>'status';
  data jsonb := coalesce(p_payload->'output','{}'::jsonb);
  stage text;
  next_agent text;
  schedule_time timestamptz;
  asset_pattern constant text := '^(https://|storage://studio-art/).+';
begin
  select * into job from public.agent_runs where id = (p_payload->>'run_id')::uuid for update;
  if not found or job.status <> 'running' then
    raise exception 'La ejecución no existe o ya terminó.';
  end if;
  if outcome is null or outcome not in ('succeeded','failed') or jsonb_typeof(data) <> 'object' then
    raise exception 'Resultado de ejecución inválido.';
  end if;
  if outcome = 'failed' and coalesce(btrim(p_payload->>'error_message'),'') = '' then
    raise exception 'Incluye el motivo del error.';
  end if;
  if outcome = 'succeeded' then
    if job.piece_id is not null then
      select * into piece from public.content_pieces
        where id = job.piece_id and brand_id = job.brand_id for update;
      if not found or piece.status is distinct from job.input_status then
        raise exception 'La etapa de la pieza cambió durante la ejecución.';
      end if;
    end if;
    case job.agent_key
      when 'researcher' then
        if coalesce(data->>'source_url','') !~ '^https://.+' then
          raise exception 'Incluye una fuente válida para la tendencia.';
        end if;
        insert into public.trends
          (brand_id, title, summary, source_url, hook_suggestion, channel_fit, impact_score, status)
        values (job.brand_id, data->>'title', data->>'summary', data->>'source_url', data->>'hook_suggestion',
          array(select jsonb_array_elements_text(data->'channel_fit')), (data->>'impact_score')::int,
          case when job.piece_id is null then 'new' else 'selected' end)
        returning * into new_trend;
        stage := 'idea';
        if job.piece_id is not null then
          piece.trend_id := new_trend.id;
          piece.title := new_trend.title;
          next_agent := 'director';
        end if;
      when 'director' then
        if coalesce(data->'brief','{}') = '{}' then raise exception 'Falta el brief de la pieza.'; end if;
        piece.brief := data->'brief';
        piece.pillar := data->>'pillar';
        piece.goal := data->>'goal';
        piece.format := data->>'format';
        piece.channels := array(select jsonb_array_elements_text(data->'channels'));
        stage := 'brief_ready';
        next_agent := 'creator';
      when 'creator' then
        if coalesce(btrim(data->>'script'),'') = '' then raise exception 'Falta el guion.'; end if;
        piece.script := data->>'script';
        stage := 'script_ready';
        next_agent := 'copy';
      when 'copy' then
        if coalesce(jsonb_typeof(data->'copy_by_channel'),'') <> 'object'
          or not ((data->'copy_by_channel') ?& piece.channels)
          or (data->'copy_by_channel') - piece.channels <> '{}'
          or exists (select 1 from jsonb_each_text(data->'copy_by_channel') where coalesce(btrim(value),'') = '') then
          raise exception 'Se requiere el texto de cada canal asignado.';
        end if;
        piece.copy_by_channel := data->'copy_by_channel';
        piece.hooks_ab := coalesce(data->'hooks_ab', '{}');
        piece.cta := data->>'cta';
        piece.hashtags := array(select jsonb_array_elements_text(data->'hashtags'));
        stage := 'copy_ready';
        if piece.format not in ('text_post','gbp_update') then next_agent := 'designer'; end if;
      when 'designer' then
        if coalesce(jsonb_array_length(data->'design_assets'), 0) = 0 or exists (
          select 1 from jsonb_array_elements(data->'design_assets') a
          where coalesce(a->>'url','') !~ asset_pattern or coalesce(a->>'ratio','') not in ('1:1','4:5','9:16')
        ) then raise exception 'Revisa los enlaces y formatos de los artes.'; end if;
        piece.design_assets := data->'design_assets';
        stage := 'design_ready';
        if piece.format = 'reel_video' then next_agent := 'video'; end if;
      when 'video' then
        if coalesce(data->>'video_url','') !~ '^https://.+' or coalesce(data->>'video_thumbnail_url','') !~ asset_pattern then
          raise exception 'Incluye un enlace externo al video y una miniatura.';
        end if;
        piece.video_url := data->>'video_url';
        piece.video_thumbnail_url := data->>'video_thumbnail_url';
        stage := 'video_ready';
      when 'smm' then
        if not public.studio_approved(piece) then raise exception 'Falta la aprobación humana de esta versión.'; end if;
        case piece.status
          when 'approved' then
            schedule_time := (data->>'scheduled_for')::timestamptz;
            if schedule_time is null or schedule_time <= now() or
               (job.requested_schedule is not null and schedule_time <> job.requested_schedule) then
              raise exception 'Revisa la fecha de programación solicitada.';
            end if;
            update public.content_pieces set status = 'scheduled', scheduled_for = schedule_time where id = piece.id;
            insert into public.approval_events (piece_id, action, comment)
              values (piece.id, 'scheduled', 'Programación confirmada por el gestor de redes.');
            stage := 'scheduled';
          when 'scheduled' then
            if piece.scheduled_for is null or piece.scheduled_for > now() then
              raise exception 'Aún no llega la hora de publicación.';
            end if;
            if coalesce(jsonb_typeof(data->'published_urls'),'') <> 'object'
              or not ((data->'published_urls') ?& piece.channels)
              or (data->'published_urls') - piece.channels <> '{}'
              or exists (select 1 from jsonb_each_text(data->'published_urls') where coalesce(value,'') !~ '^https://.+') then
              raise exception 'Falta el enlace de publicación de algún canal asignado.';
            end if;
            update public.content_pieces set status = 'published', published_at = now(),
              published_urls = data->'published_urls', assigned_agent_key = null where id = piece.id;
            stage := 'published';
          when 'published' then
            if coalesce(jsonb_array_length(data->'metrics'),0) = 0 or exists (
              select 1 from jsonb_array_elements(data->'metrics') m where not (m->>'channel' = any(piece.channels))
            ) then raise exception 'Revisa las métricas de los canales publicados.'; end if;
            insert into public.channel_metrics
              (piece_id, channel, recorded_at, impressions, reach, clicks, likes, comments, shares, leads_generated)
            select piece.id, m.channel, m.recorded_at, m.impressions, m.reach, m.clicks,
              m.likes, m.comments, m.shares, m.leads_generated
            from jsonb_to_recordset(data->'metrics') as m(channel text, recorded_at date,
              impressions int, reach int, clicks int, likes int, comments int, shares int, leads_generated int)
            on conflict (piece_id, channel, recorded_at) do update set
              impressions = excluded.impressions, reach = excluded.reach, clicks = excluded.clicks,
              likes = excluded.likes, comments = excluded.comments, shares = excluded.shares,
              leads_generated = excluded.leads_generated;
            stage := 'metrics';
          else raise exception 'El gestor de redes no puede actuar en esta etapa.';
        end case;
    end case;

    if job.piece_id is not null and job.agent_key <> 'smm' then
      -- Una corrección anterior invalida los entregables posteriores. Se conserva
      -- la versión anterior en approval_events y las respuestas en agent_runs.
      if stage = 'idea' then piece.brief := '{}'; piece.pillar := ''; end if;
      if stage in ('idea','brief_ready') then piece.script := ''; end if;
      if stage in ('idea','brief_ready','script_ready') then
        piece.copy_by_channel := '{}'; piece.hooks_ab := '{}'; piece.cta := ''; piece.hashtags := '{}';
      end if;
      if stage not in ('design_ready','video_ready') then piece.design_assets := '[]'; end if;
      if stage <> 'video_ready' then piece.video_url := null; piece.video_thumbnail_url := null; end if;
      update public.content_pieces set
        title = piece.title, trend_id = piece.trend_id, brief = piece.brief, pillar = piece.pillar,
        goal = piece.goal, format = piece.format, channels = piece.channels, script = piece.script,
        copy_by_channel = piece.copy_by_channel, hooks_ab = piece.hooks_ab, cta = piece.cta, hashtags = piece.hashtags,
        design_assets = piece.design_assets, video_url = piece.video_url,
        video_thumbnail_url = piece.video_thumbnail_url, assigned_agent_key = next_agent,
        status = case when next_agent is null then 'pending_approval' else stage end
      where id = job.piece_id;
    end if;
  end if;
  update public.agent_runs set
    status = outcome, output = data, output_stage = stage,
    model_used = coalesce(p_payload->>'model_used', job.model_used),
    tokens_input = coalesce((p_payload->>'tokens_input')::int, 0),
    tokens_output = coalesce((p_payload->>'tokens_output')::int, 0),
    duration_ms = coalesce((p_payload->>'duration_ms')::int, 0),
    cost_usd = coalesce((p_payload->>'cost_usd')::numeric, 0),
    error_message = p_payload->>'error_message',
    output_preview = coalesce(p_payload->>'output_preview', left(data::text, 240))
  where id = job.id returning * into job;
  return to_jsonb(job);
end;
$$;

revoke all on function public.studio_touch(), public.studio_action(uuid,jsonb),
  public.studio_approved(public.content_pieces), public.dispatch_agent(uuid,uuid,uuid,text,timestamptz),
  public.agent_update(jsonb) from public, anon, authenticated;
grant execute on function public.studio_action(uuid,jsonb), public.studio_approved(public.content_pieces),
  public.dispatch_agent(uuid,uuid,uuid,text,timestamptz), public.agent_update(jsonb) to service_role;
commit;
