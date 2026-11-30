create table public.lead_offer_applications (
  id uuid primary key,
  edit_token_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null,
  business_name text not null,
  email text not null,
  phone text not null,
  project_type text not null,
  service_area text not null,
  average_job_size text not null,
  monthly_revenue text not null,
  capacity text not null,
  consent boolean not null check (consent),
  utm_source text,
  utm_medium text,
  utm_campaign text
);

alter table public.lead_offer_applications enable row level security;
revoke all on public.lead_offer_applications from public, anon, authenticated;
grant select, insert, update on public.lead_offer_applications to service_role;
