-- Un ensayo de n8n sí puede recorrer la producción editorial. Al llegar a la
-- bandeja solo admite rechazo. El bloqueo se conserva al cambiar de webhook.
begin;

create function public.studio_n8n_trend(t public.trends)
returns boolean language sql immutable security invoker set search_path = public, pg_temp as $$
  select t.title ilike '%[PRUEBA N8N]%' or t.source_url ilike '%#prueba-n8n';
$$;

create function public.studio_n8n_test(p public.content_pieces)
returns boolean language sql stable security invoker set search_path = public, pg_temp as $$
  select concat_ws(' ', p.title, p.goal, p.pillar, p.brief, p.script, p.copy_by_channel,
                   p.hooks_ab, p.cta, p.design_assets) ilike '%[PRUEBA N8N]%'
      or exists (
        select 1 from public.trends t
        where t.id = p.trend_id and t.brand_id = p.brand_id and public.studio_n8n_trend(t)
      );
$$;

-- No se puede borrar la procedencia de una prueba cambiando sus títulos,
-- retirando la fuente de prueba o pidiendo otra investigación sobre la pieza.
create function public.guard_n8n_trend() returns trigger
language plpgsql security invoker set search_path = public, pg_temp as $$
begin
  if public.studio_n8n_trend(old) and not public.studio_n8n_trend(new) then
    raise exception 'Conserva la identificación de la tendencia de prueba de n8n.';
  end if;
  return new;
end;
$$;

create trigger protect_n8n_trend before update of title, source_url on public.trends
  for each row execute function public.guard_n8n_trend();

create function public.guard_n8n_piece() returns trigger
language plpgsql security invoker set search_path = public, pg_temp as $$
begin
  if public.studio_n8n_test(new) then
    if new.status in ('changes_requested','approved','scheduled','published')
       or new.assigned_agent_key = 'smm' or new.scheduled_for is not null
       or new.published_at is not null or new.published_urls <> '{}'::jsonb then
      raise exception 'Las piezas de prueba de n8n solo se pueden rechazar en la bandeja.';
    end if;
  elsif tg_op = 'UPDATE' and public.studio_n8n_test(old) then
    raise exception 'Conserva la identificación de la pieza de prueba de n8n.';
  end if;
  return new;
end;
$$;

create trigger protect_n8n_piece before insert or update on public.content_pieces
  for each row execute function public.guard_n8n_piece();

-- dispatch_agent y agent_update consultan esta función antes de enviar o
-- aceptar tareas de redes, incluso si la aprobación fue anterior a esta migración.
create or replace function public.studio_approved(p_piece public.content_pieces)
returns boolean language sql stable security invoker set search_path = public, pg_temp set timezone = 'UTC' as $$
  select not public.studio_n8n_test(p_piece) and exists (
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

revoke all on function public.studio_n8n_trend(public.trends), public.studio_n8n_test(public.content_pieces),
  public.guard_n8n_piece(), public.guard_n8n_trend() from public, anon, authenticated;
grant execute on function public.studio_n8n_trend(public.trends), public.studio_n8n_test(public.content_pieces) to service_role;

commit;
