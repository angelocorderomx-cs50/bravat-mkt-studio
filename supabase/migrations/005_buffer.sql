-- La cuenta de Buffer pertenece exclusivamente a Bravat. No se guardan llaves en esta base.
create table public.channel_connections (
  channel_id text primary key check (btrim(channel_id) <> ''),
  organization_id text not null check (btrim(organization_id) <> ''),
  organization_name text not null,
  network text not null check (network in ('google_business','facebook','instagram','tiktok')),
  display_name text not null check (btrim(display_name) <> ''),
  brand_id uuid references public.brands(id),
  enabled boolean not null default false,
  status text not null check (status in ('connected','disconnected')),
  updated_at timestamptz not null default now(),
  constraint usable_buffer_channel check (not enabled or (brand_id is not null and status='connected'))
);

-- También se reserva la selección cuando el usuario pausa la publicación.
create unique index buffer_brand_network on public.channel_connections(brand_id,network)
  where brand_id is not null;
alter table public.channel_connections enable row level security;
revoke all on public.channel_connections from public,anon,authenticated,service_role;
grant select,insert,update on public.channel_connections to service_role;
create trigger touch before update on public.channel_connections
  for each row execute function public.studio_touch();

create function public.guard_buffer_channel() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.brand_id is not null and not exists (
    select 1 from public.brands b where b.id=new.brand_id and b.slug='bravat'
      and (b.active or not new.enabled)
  ) then
    raise exception 'Buffer solo está disponible para Bravat.';
  end if;
  return new;
end;
$$;
create trigger buffer_channel_brand before insert or update on public.channel_connections
  for each row execute function public.guard_buffer_channel();

-- Se recibe la lista completa de todas las organizaciones en una única transacción.
-- Si una consulta falló, el servidor debe conservar la lista anterior sin llamar a esta función.
create function public.studio_buffer_sync(p_channels jsonb) returns void
language plpgsql security invoker set search_path='' as $$
begin
  if jsonb_typeof(p_channels) is distinct from 'array' then
    raise exception 'Se requiere la lista completa de canales de Buffer.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_channels) c
      group by c->>'channel_id' having count(*) > 1
  ) then
    raise exception 'Se recibió un canal de Buffer más de una vez.';
  end if;

  -- La sincronización y el cambio de destino no pueden intercalarse.
  lock table public.channel_connections in share row exclusive mode;
  insert into public.channel_connections as current_channel (
      channel_id,organization_id,organization_name,network,display_name,status
    )
    select channel_id,organization_id,organization_name,network,display_name,status
      from jsonb_to_recordset(p_channels) as c(
        channel_id text,organization_id text,organization_name text,network text,display_name text,status text
      )
    on conflict (channel_id) do update set
      organization_id=excluded.organization_id,
      organization_name=excluded.organization_name,
      network=excluded.network,
      display_name=excluded.display_name,
      status=excluded.status,
      brand_id=case when current_channel.organization_id=excluded.organization_id
                    and current_channel.network=excluded.network
                    then current_channel.brand_id end,
      enabled=current_channel.enabled and current_channel.organization_id=excluded.organization_id
              and current_channel.network=excluded.network and excluded.status='connected'
              and exists (select 1 from public.brands where id=current_channel.brand_id and active and slug='bravat');

  update public.channel_connections c set status='disconnected',enabled=false
    where c.status<>'disconnected' and not exists (
      select 1 from jsonb_array_elements(p_channels) item
        where item->>'channel_id'=c.channel_id
    );
end;
$$;

-- Un ID nulo quita el vínculo. La red se valida aunque no haya una selección previa.
create function public.studio_buffer_assign(
  p_channel_id text,p_brand_id uuid,p_network text,p_enabled boolean
) returns void language plpgsql security invoker set search_path='' as $$
begin
  if p_network is null or p_network not in ('google_business','facebook','instagram','tiktok')
     or p_enabled is null or (p_channel_id is null and p_enabled) then
    raise exception 'Revisa el canal y el estado de publicación.';
  end if;
  lock table public.channel_connections in share row exclusive mode;
  perform 1 from public.brands where id=p_brand_id and active and slug='bravat' for share;
  if not found then raise exception 'Buffer solo está disponible para Bravat.'; end if;

  if p_channel_id is not null and not exists (
    select 1 from public.channel_connections where channel_id=p_channel_id
      and network=p_network and status='connected'
  ) then
    raise exception 'El canal no está conectado o corresponde a otra red. Sincroniza Buffer.';
  end if;
  update public.channel_connections set brand_id=null,enabled=false
    where brand_id=p_brand_id and network=p_network and channel_id is distinct from p_channel_id;
  if p_channel_id is not null then
    update public.channel_connections set brand_id=p_brand_id,enabled=p_enabled
      where channel_id=p_channel_id;
  end if;
end;
$$;

alter table public.content_pieces
  add column buffer_post_ids jsonb not null default '{}' check (jsonb_typeof(buffer_post_ids)='object'),
  add column buffer_due_at jsonb not null default '{}' check (jsonb_typeof(buffer_due_at)='object'),
  add column buffer_selected_channels text[] not null default '{}'
    check (buffer_selected_channels <@ channels);

create function public.guard_buffer_piece() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if (new.buffer_post_ids<>'{}'::jsonb or new.buffer_due_at<>'{}'::jsonb
      or cardinality(new.buffer_selected_channels)>0)
     and not exists (select 1 from public.brands where id=new.brand_id and slug='bravat') then
    raise exception 'Solo las piezas de Bravat pueden incluir datos de Buffer.';
  end if;
  return new;
end;
$$;
create trigger buffer_piece_brand before insert or update of
  brand_id,buffer_post_ids,buffer_due_at,buffer_selected_channels on public.content_pieces
  for each row execute function public.guard_buffer_piece();

-- Se conserva la protección de las pruebas de la migración 002 y la comparación del
-- logo aprobado. Solo se omite la información operativa, ausente en versiones previas.
create or replace function public.studio_approved(p_piece public.content_pieces)
returns boolean language sql stable security invoker set search_path='' set timezone='UTC' as $$
  select not public.studio_n8n_test(p_piece) and exists (
    select 1 from public.approval_events e
    join public.studio_members m on e.reviewer_id=m.user_id and m.role='supervisor'
    where e.piece_id=p_piece.id and e.action='approved'
      and e.piece_snapshot - fields.ignored = to_jsonb(p_piece) - fields.ignored
      and e.id=(
        select id from public.approval_events where piece_id=p_piece.id and action<>'scheduled'
        order by created_at desc limit 1
      )
  )
  from (values (array['status','assigned_agent_key','scheduled_for','published_at','published_urls',
    'updated_at','buffer_post_ids','buffer_due_at','buffer_selected_channels'])) as fields(ignored);
$$;

revoke all on function public.guard_buffer_channel(), public.guard_buffer_piece(),
  public.studio_buffer_sync(jsonb), public.studio_buffer_assign(text,uuid,text,boolean)
  from public,anon,authenticated;
grant execute on function public.studio_buffer_sync(jsonb),
  public.studio_buffer_assign(text,uuid,text,boolean) to service_role;

-- Solo las copias finales de Bravat se sirven mediante enlaces públicos. La lectura
-- por URL pública no requiere permisos de listado, escritura ni acceso a studio-art.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values ('studio-published','studio-published',true,3500000,array['image/jpeg']);
create policy protected_studio_publications on storage.objects as restrictive
  for all to anon,authenticated
  using (bucket_id<>'studio-published') with check (bucket_id<>'studio-published');
