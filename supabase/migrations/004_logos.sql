-- Las guías son editables. Una autorización siempre queda ligada al archivo revisado.
alter table public.brands add column logo_path text;
alter table public.content_pieces add column logo_path text;
update public.brands set logo_path=case slug
  when 'bravat' then '/assets/bravat-logo.png'
  when 'grupo-corca' then '/assets/grupo-corca-logo.png'
  end where slug in ('bravat','grupo-corca');

create function public.studio_initial_logo() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.logo_path is null then
    new.logo_path:=case new.slug when 'bravat' then '/assets/bravat-logo.png'
                         when 'grupo-corca' then '/assets/grupo-corca-logo.png' end;
  end if;
  return new;
end;
$$;
create trigger initial_logo before insert on public.brands
for each row execute function public.studio_initial_logo();

alter table public.brands add constraint valid_studio_logo check (
  logo_path is null or
  (slug='bravat' and logo_path='/assets/bravat-logo.png') or
  (slug='grupo-corca' and logo_path='/assets/grupo-corca-logo.png') or
  logo_path ~ ('^storage://studio-art/' || id::text || '/logos/[a-f0-9-]{36}[.]png$')
);

create function public.studio_freeze_logo() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.status='approved' and old.status='pending_approval' then
    select b.logo_path into new.logo_path from public.brands b
      where b.id=new.brand_id and b.active for share;
    if new.logo_path is null then
      raise exception 'Falta el logo en la guía de marca.';
    end if;
  elsif new.status in ('scheduled','published','approved') then
    if old.logo_path is null or new.logo_path is distinct from old.logo_path or new.brand_id<>old.brand_id then
      raise exception 'Se requiere el logo exacto de la pieza aprobada.';
    end if;
  end if;
  return new;
end;
$$;
create trigger require_studio_logo before update of status,logo_path,brand_id on public.content_pieces
for each row execute function public.studio_freeze_logo();

-- Al cambiar el archivo se invalida cualquier pantalla de revisión que siga abierta.
create function public.studio_refresh_brand_art() returns trigger
language plpgsql set search_path='' as $$
begin
  update public.content_pieces set updated_at=clock_timestamp()
    where brand_id=new.id and status='pending_approval' and not is_sample;
  return new;
end;
$$;
create trigger refresh_studio_logo after update of logo_path on public.brands
for each row when (old.logo_path is distinct from new.logo_path)
execute function public.studio_refresh_brand_art();
revoke all on function public.studio_initial_logo(),public.studio_freeze_logo(),public.studio_refresh_brand_art() from public, anon, authenticated;
