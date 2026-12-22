-- Un turno por marca y día de Tijuana. El servidor toma un turno de seis minutos,
-- mayor que el máximo de ejecución de la ruta, para evitar cargos duplicados.
begin;
create table public.daily_jobs (
  brand_id uuid not null references public.brands(id),
  work_day date not null,
  lease uuid not null default gen_random_uuid(),
  started_at timestamptz not null default now(),
  state text not null default 'running' check (state in ('running','done','failed')),
  piece_id uuid,
  primary key (brand_id,work_day),
  foreign key (piece_id,brand_id) references public.content_pieces(id,brand_id)
);
create index daily_piece on public.daily_jobs(piece_id,brand_id);
alter table public.daily_jobs enable row level security;
revoke all on public.daily_jobs from public, anon, authenticated, service_role;
grant select,insert,update on public.daily_jobs to service_role;
alter table public.agent_runs add column daily_lease uuid;
create index daily_runs on public.agent_runs(daily_lease) where daily_lease is not null;

create function public.claim_studio_day(p_brand uuid, p_day date)
returns uuid language plpgsql security invoker set search_path = public, pg_temp as $$
declare ticket uuid;
begin
  insert into public.daily_jobs (brand_id,work_day) values(p_brand,p_day)
  on conflict (brand_id,work_day) do update set
    lease=gen_random_uuid(),state='running',started_at=now()
    where daily_jobs.state='failed' or
      (daily_jobs.state='running' and daily_jobs.started_at < now() - interval '6 minutes')
  returning lease into ticket;
  if ticket is not null then
    update public.agent_runs set status='failed',error_message='La ejecución anterior venció.'
      where brand_id=p_brand and daily_lease is not null and daily_lease<>ticket and status='running'
      and piece_id is null and created_at<now()-interval '6 minutes';
  end if;
  return ticket;
end;
$$;

create function public.finish_studio_day(p_brand uuid,p_day date,p_lease uuid,p_ideas jsonb,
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
     status,brief,script,copy_by_channel,hooks_ab,cta,hashtags,target_date)
    values(p_brand,chosen,p_draft->>'title',p_draft->>'pillar',p_draft->>'goal',
      p_draft->>'format',media,'pending_approval',p_draft->'brief',p_draft->>'script',
      p_draft->'copy_by_channel',p_draft->'hooks_ab',p_draft->>'cta',
      array(select jsonb_array_elements_text(p_draft->'hashtags')),p_day)
    returning id into result_id;
  update public.agent_runs set piece_id=result_id where daily_lease=p_lease and brand_id=p_brand;
  update public.daily_jobs set state='done',piece_id=result_id where brand_id=p_brand and work_day=p_day;
  return result_id;
end;
$$;
revoke all on function public.claim_studio_day(uuid,date),
 public.finish_studio_day(uuid,date,uuid,jsonb,integer,jsonb) from public,anon,authenticated;
grant execute on function public.claim_studio_day(uuid,date),
 public.finish_studio_day(uuid,date,uuid,jsonb,integer,jsonb) to service_role;

-- Los modelos anteriores se sustituyen sin sobreescribir configuraciones personalizadas.
update public.agents set model_name=case when key='smm' then 'Autorización manual' else 'gemini-2.5-flash' end
 where model_name in ('gpt-4.1-mini','gpt-4.1','gpt-image-1','ffmpeg','n8n');
update public.agents set system_prompt='Propón tres ideas sobre preguntas y tendencias del sector inmobiliario de México. Distingue hipótesis de datos verificados. Evita cifras y fuentes no comprobadas. Puntúa su impacto de 1 a 100.'
 where key='researcher' and system_prompt like 'Investiga una duda real de un cliente de la marca.%';
update public.agents set role_description='Define las instrucciones visuales de cada publicación.',
 system_prompt='Indica composición, jerarquía, contraste, tipografía, proporciones y texto de la pieza usando la paleta de la marca. Entrega instrucciones de diseño, sin inventar enlaces ni archivos.'
 where key='designer' and system_prompt like 'Usa la paleta de la marca. Entrega tres variantes%';
update public.agents set role_description='Prepara guiones verticales con escenas y subtítulos.',
 system_prompt='Redacta el guion de video vertical 9:16 con tiempos, escenas, subtítulos y cierre. No afirmes haber renderizado un video.'
 where key='video' and system_prompt like 'Monta un video vertical 9:16%';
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

commit;
