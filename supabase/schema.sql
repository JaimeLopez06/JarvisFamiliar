-- Panel Familiar: esquema inicial. Ejecutar en Supabase > SQL Editor.
-- Crea las cuentas familiares desde Authentication y desactiva los registros
-- públicos. Las políticas limitan el acceso a sesiones autenticadas.

create table if not exists public.family_members (
  id text primary key,
  name text not null,
  color text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.family_recurring_task_rules (
  id text primary key,
  title text not null check (char_length(title) between 1 and 120),
  weekday smallint not null check (weekday between 0 and 6),
  member_id text not null references public.family_members(id) on delete cascade,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 100),
  event_date date not null,
  event_time time,
  notify_day_before boolean not null default true,
  assigned_to text references public.family_members(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.calendar_events
  add column if not exists notify_day_before boolean not null default true;

create table if not exists public.family_tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 120),
  due_date date not null,
  assigned_to text not null references public.family_members(id) on delete restrict,
  recurring_rule_id text references public.family_recurring_task_rules(id) on delete set null,
  recurrence_date date,
  completed boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.family_tasks
  add column if not exists recurring_rule_id text
    references public.family_recurring_task_rules(id) on delete set null,
  add column if not exists recurrence_date date;

create unique index if not exists family_tasks_recurring_occurrence_unique
  on public.family_tasks (recurring_rule_id, recurrence_date);

create table if not exists public.daily_menus (
  id uuid primary key default gen_random_uuid(),
  menu_date date not null unique,
  lunch text not null default '' check (char_length(lunch) <= 160),
  dinner text not null default '' check (char_length(dinner) <= 160),
  created_at timestamptz not null default now()
);

create table if not exists public.calendar_event_assignees (
  event_id uuid not null references public.calendar_events(id) on delete cascade,
  member_id text not null references public.family_members(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, member_id)
);

create table if not exists public.family_task_assignees (
  task_id uuid not null references public.family_tasks(id) on delete cascade,
  member_id text not null references public.family_members(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (task_id, member_id)
);

insert into public.calendar_event_assignees (event_id, member_id)
select id, assigned_to
from public.calendar_events
where assigned_to is not null
on conflict (event_id, member_id) do nothing;

insert into public.family_task_assignees (task_id, member_id)
select id, assigned_to
from public.family_tasks
where assigned_to is not null
on conflict (task_id, member_id) do nothing;

insert into public.family_members (id, name, color) values
  ('member-1', 'Alicia', '#e8785d'),
  ('member-2', 'Mamá', '#5c8f76'),
  ('member-3', 'Papá', '#6485c4'),
  ('member-4', 'Jaime', '#c28b45'),
  ('member-5', 'Hogar', '#8a6bb8')
on conflict (id) do update set
  name = excluded.name,
  color = excluded.color
where public.family_members.name in ('Usuario 1', 'Usuario 2', 'Usuario 3', 'Usuario 4');

insert into public.family_recurring_task_rules (id, title, weekday, member_id) values
  ('laundry-alicia-tuesday', 'Recoge la ropa sucia', 2, 'member-1'),
  ('laundry-jaime-friday', 'Recoge la ropa sucia', 5, 'member-4')
on conflict (id) do nothing;

alter table public.family_members enable row level security;
alter table public.family_recurring_task_rules enable row level security;
alter table public.calendar_events enable row level security;
alter table public.family_tasks enable row level security;
alter table public.daily_menus enable row level security;
alter table public.calendar_event_assignees enable row level security;
alter table public.family_task_assignees enable row level security;

drop policy if exists "Authenticated family can read members" on public.family_members;
create policy "Authenticated family can read members" on public.family_members
  for select to authenticated using (true);

drop policy if exists "Authenticated family can read recurring task rules" on public.family_recurring_task_rules;
create policy "Authenticated family can read recurring task rules" on public.family_recurring_task_rules
  for select to authenticated using (true);

drop policy if exists "Authenticated family can manage members" on public.family_members;
create policy "Authenticated family can manage members" on public.family_members
  for all to authenticated using (true) with check (true);

drop policy if exists "Authenticated family can manage events" on public.calendar_events;
create policy "Authenticated family can manage events" on public.calendar_events
  for all to authenticated using (true) with check (true);

drop policy if exists "Authenticated family can manage tasks" on public.family_tasks;
create policy "Authenticated family can manage tasks" on public.family_tasks
  for all to authenticated using (true) with check (true);

drop policy if exists "Authenticated family can manage menus" on public.daily_menus;
create policy "Authenticated family can manage menus" on public.daily_menus
  for all to authenticated using (true) with check (true);

drop policy if exists "Authenticated family can manage event assignees" on public.calendar_event_assignees;
create policy "Authenticated family can manage event assignees" on public.calendar_event_assignees
  for all to authenticated using (true) with check (true);

drop policy if exists "Authenticated family can manage task assignees" on public.family_task_assignees;
create policy "Authenticated family can manage task assignees" on public.family_task_assignees
  for all to authenticated using (true) with check (true);

grant usage on schema public to authenticated;
grant select, insert, update, delete on table
  public.family_members,
  public.calendar_events,
  public.family_tasks,
  public.daily_menus,
  public.calendar_event_assignees,
  public.family_task_assignees
to authenticated;
grant select on table public.family_recurring_task_rules to authenticated;
grant select on table public.family_members to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('family-photos', 'family-photos', false, 8388608, array['image/jpeg','image/png','image/webp','image/gif','image/heic'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Authenticated family can view photos" on storage.objects;
create policy "Authenticated family can view photos" on storage.objects
  for select to authenticated using (bucket_id = 'family-photos');

drop policy if exists "Authenticated family can upload photos" on storage.objects;
create policy "Authenticated family can upload photos" on storage.objects
  for insert to authenticated with check (bucket_id = 'family-photos');

drop policy if exists "Authenticated family can delete photos" on storage.objects;
create policy "Authenticated family can delete photos" on storage.objects
  for delete to authenticated using (bucket_id = 'family-photos');

do $$
declare
  table_name text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach table_name in array array[
      'family_members',
      'calendar_events',
      'family_tasks',
      'daily_menus',
      'calendar_event_assignees',
      'family_task_assignees'
    ]
    loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = table_name
      ) then
        execute format('alter publication supabase_realtime add table public.%I', table_name);
      end if;
    end loop;
  end if;
end
$$;
