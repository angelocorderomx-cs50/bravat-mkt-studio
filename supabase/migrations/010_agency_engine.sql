-- Fase 1: Motor de Agencia Global (aislamiento estricto por brand_id).
-- Crea tablas de inteligencia competitiva, tokens de diseño y bitácora del Crítico.
begin;

create table public.competitor_intel (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.brands(id) on delete cascade,
  competitor_name text not null check (char_length(btrim(competitor_name)) between 1 and 160),
  url text not null check (url ~ '^https://.+'),
  scraped_summary jsonb not null default '{}' check (jsonb_typeof(scraped_summary) = 'object'),
  visual_references jsonb not null default '{}' check (jsonb_typeof(visual_references) = 'object'),
  sources text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.brand_design_tokens (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null unique references public.brands(id) on delete cascade,
  primary_colors jsonb not null default '{}' check (jsonb_typeof(primary_colors) = 'object'),
  typography jsonb not null default '{}' check (jsonb_typeof(typography) = 'object'),
  logo_url text,
  visual_rules text not null default '',
  safe_zones jsonb not null default '{}' check (jsonb_typeof(safe_zones) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.agent_critic_logs (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references public.agent_runs(id) on delete set null,
  brand_id uuid not null references public.brands(id) on delete cascade,
  agent_role text not null check (agent_role in (
    'researcher','director','creator','copy','designer','video','smm',
    'art_director','layout_coder','critic'
  )),
  iteration int not null default 1 check (iteration between 1 and 5),
  score numeric(4,2) not null check (score >= 0 and score <= 10),
  passed boolean not null default false,
  feedback jsonb not null default '{}' check (jsonb_typeof(feedback) = 'object'),
  web_sources_used text[] not null default '{}',
  created_at timestamptz not null default now()
);

create index competitor_intel_by_brand
  on public.competitor_intel (brand_id, created_at desc);
create index agent_critic_logs_by_brand
  on public.agent_critic_logs (brand_id, created_at desc);
create index agent_critic_logs_by_run
  on public.agent_critic_logs (run_id, iteration asc) where run_id is not null;

create trigger touch before update on public.competitor_intel
  for each row execute function public.studio_touch();
create trigger touch before update on public.brand_design_tokens
  for each row execute function public.studio_touch();

-- RLS coherente con Studio: lectura solo para miembros autenticados, escritura solo servidor.
do $$
declare tbl text;
begin
  foreach tbl in array array['competitor_intel','brand_design_tokens','agent_critic_logs']
  loop
    execute format('alter table public.%I enable row level security', tbl);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', tbl);
    execute format('grant select on public.%I to authenticated, service_role', tbl);
    execute format(
      'create policy members_read on public.%I for select to authenticated
       using (exists (select 1 from public.studio_members where user_id = (select auth.uid())))', tbl
    );
  end loop;
end;
$$;

grant insert, update, delete on public.competitor_intel, public.brand_design_tokens to service_role;
grant insert on public.agent_critic_logs to service_role;

-- Semilla idempotente de tokens iniciales para las marcas existentes (Bravat, Grupo Corca y futuras).
insert into public.brand_design_tokens (
  brand_id, primary_colors, typography, logo_url, visual_rules, safe_zones
)
select
  b.id,
  case
    when b.slug = 'bravat' then jsonb_build_object(
      'primary', '#3089ba',
      'primary_dark', '#2474a1',
      'ink', '#17324b',
      'surface', '#f6fafe',
      'surface_alt', '#f8fbfd',
      'accent', '#50bbdf'
    )
    when b.slug = 'grupo-corca' then jsonb_build_object(
      'primary', '#1a7a67',
      'primary_dark', '#135c4e',
      'ink', '#17324b',
      'surface', '#f6fafe',
      'surface_alt', '#ffffff',
      'accent', '#2474a1'
    )
    else jsonb_build_object(
      'primary', coalesce(b.palette->>0, '#3089ba'),
      'ink', '#17324b',
      'surface', '#f8fbfd'
    )
  end,
  jsonb_build_object(
    'display_font', 'Plus Jakarta Sans',
    'body_font', 'Inter',
    'weights', jsonb_build_array(400, 500, 600, 700, 800),
    'hierarchy', jsonb_build_object(
      'eyebrow', '18px/1.2 uppercase tracking-widest 700',
      'headline', '64px/1.08 tracking-tight 800',
      'subheadline', '28px/1.35 500',
      'cta', '22px/1.2 700'
    )
  ),
  b.logo_path,
  case
    when b.slug = 'bravat' then
      'Usar paleta azul oceano (#3089ba, #2474a1, #17324b, #f6fafe). Evitar fondos negros o neon genericos de IA. Mantener minimo 30% de espacio negativo y el logo oficial siempre en zona despejada.'
    when b.slug = 'grupo-corca' then
      'Estetica editorial inmobiliaria limpia, luminosa y confiable. Sin precios ni propiedades inventadas. Mantener minimo 30% de espacio negativo y el logo de Grupo Corca legible.'
    else
      'Respetar la guia oficial de marca, mantener minimo 30% de espacio negativo y evitar cliches visuales de IA.'
  end,
  jsonb_build_object(
    '1:1', jsonb_build_object('top', 64, 'right', 64, 'bottom', 64, 'left', 64),
    '4:5', jsonb_build_object('top', 72, 'right', 68, 'bottom', 84, 'left', 68),
    '9:16', jsonb_build_object('top', 220, 'right', 72, 'bottom', 340, 'left', 72),
    '1200x627', jsonb_build_object('top', 48, 'right', 56, 'bottom', 48, 'left', 56)
  )
from public.brands b
on conflict (brand_id) do nothing;

commit;
