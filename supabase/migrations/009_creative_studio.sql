-- Las imágenes guardadas conservan la misma ruta privada y sus notas.
begin;

alter table public.visual_references add column project_url text
  constraint visual_references_public_page check (
    project_url is null or (
      char_length(project_url) <= 2048
      and (
        project_url ~ '^https://www[.]behance[.]net/gallery/[0-9]{1,18}(/([A-Za-z0-9_~.!()''-]|%[89A-F][0-9A-F]|%2[6B])+)?$'
        or (
          -- Páginas normalizadas por publicPage. Sin credenciales, IP o puertos.
          project_url ~ '^https://([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?[.])+[a-z][a-z0-9-]{1,62}/[^[:space:]#@\\]*$'
          and project_url !~ '^https://(www[.])?behance[.]net([./])'
          and project_url !~ '^https://[^/]+[.](localhost|home|internal|corp|local|invalid|test|lan|arpa|onion|example)/'
          and project_url !~* '[?&][^&=]*(token|key|pass|sig|secret|session|credential|auth|code|redirect|callback|destination|email)[^&=]*='
        )
      )
    )
  );

-- La selección de diseño es una revisión de la pieza, nunca una aprobación.
create function public.studio_choose_design(
  p_user_id uuid, p_brand_id uuid, p_piece_id uuid,
  p_version timestamptz, p_patch jsonb
) returns boolean language plpgsql security invoker set search_path='' as $$
declare
  allowed constant text[] := array[
    'Composición','Variación visual','Titular visual','Diseños previos',
    'Plano visual','Enfoque visual','Adaptación de marca'
  ];
  piece public.content_pieces;
  previous_design jsonb;
  selected_design jsonb;
begin
  if not exists (
    select 1 from public.studio_members where user_id=p_user_id and role in ('admin','supervisor')
  ) then return false; end if;

  if jsonb_typeof(p_patch) is distinct from 'object' then return false; end if;
  if nullif(btrim(p_patch->>'Composición'),'') is null
     or p_patch::text ilike '%[PRUEBA N8N]%'
     or exists (
       select 1 from jsonb_each(p_patch) f
       where not (f.key=any(allowed)) or jsonb_typeof(f.value)<>'string'
     ) then return false; end if;

  -- Tomar los bloqueos en el mismo orden que al reemplazar el logo. Otra
  -- selección o decisión sobre la misma versión debe volver a leer la pieza.
  perform 1 from public.brands where id=p_brand_id and active for share;
  if not found then return false; end if;
  select * into piece from public.content_pieces
    where id=p_piece_id and brand_id=p_brand_id and updated_at=p_version
      and status='pending_approval' and not is_sample
      and buffer_post_ids='{}' and buffer_due_at='{}' and cardinality(buffer_selected_channels)=0
      and published_urls='{}' and scheduled_for is null and published_at is null
    for update;
  if not found then return false; end if;
  if public.studio_n8n_test(piece) or piece.brief @> p_patch or exists (
    select 1 from public.agent_runs
    where piece_id=piece.id and status='running' and output_stage is distinct from 'learning'
  ) then return false; end if;

  select coalesce(jsonb_object_agg(f.key,f.value),'{}'::jsonb) into previous_design
    from jsonb_each(piece.brief) f where f.key=any(allowed);
  selected_design := previous_design || p_patch;
  update public.content_pieces set brief=brief || p_patch, revision_count=revision_count+1
    where id=piece.id;

  insert into public.agent_runs(
    brand_id,piece_id,agent_key,requested_by,input_status,status,model_used,cost_usd,
    output_stage,output_preview,output
  ) values (
    piece.brand_id,piece.id,'designer',p_user_id,piece.status,'succeeded','Selección manual',0,
    'design_choice',p_patch->>'Composición',
    jsonb_build_object('previous',previous_design,'selected',selected_design)
  );
  return true;
end;
$$;

revoke all on function public.studio_choose_design(uuid,uuid,uuid,timestamptz,jsonb)
  from public,anon,authenticated;
grant execute on function public.studio_choose_design(uuid,uuid,uuid,timestamptz,jsonb)
  to service_role;

commit;
