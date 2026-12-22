-- Solo la API autenticada de Studio puede listar o cambiar estas referencias.
-- Las imágenes siguen en el depósito privado y nunca son material publicable.
begin;

create table public.visual_references (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.brands(id),
  note text not null default '' check (char_length(note) <= 240),
  fingerprint text not null check (fingerprint ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (brand_id, fingerprint)
);

create index visual_references_by_brand
  on public.visual_references (brand_id, updated_at desc, id);
create trigger touch before update on public.visual_references
  for each row execute function public.studio_touch();

alter table public.visual_references enable row level security;
revoke all on public.visual_references from public, anon, authenticated, service_role;
grant select, insert, delete on public.visual_references to service_role;
grant update (note, updated_at) on public.visual_references to service_role;

-- Las políticas anteriores de studio-art siguen vigentes para logos y artes.
-- Esta excepción reserva un directorio exclusivo para las imágenes de referencia.
create policy private_design_references on storage.objects as restrictive
  for all to anon, authenticated
  using (bucket_id <> 'studio-art' or name not like 'design.refs/%')
  with check (bucket_id <> 'studio-art' or name not like 'design.refs/%');

commit;
