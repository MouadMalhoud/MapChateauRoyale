-- Schéma Supabase : à coller tel quel dans « SQL Editor » puis « Run ».

-- ───────── Tables ─────────
create table members (
  id   uuid primary key references auth.users on delete cascade,
  name text not null check (length(trim(name)) between 1 and 40),
  role text not null default 'member' check (role in ('member', 'admin')),
  active boolean not null default true  -- false = accès retiré, sans perdre ses notes ni son historique
);

create table pins (
  id    uuid primary key default gen_random_uuid(),
  floor int  not null check (floor in (1, 2)),
  x     real not null check (x between 0 and 1),
  y     real not null check (y between 0 and 1),
  label text not null
);

create table photos (
  id         uuid primary key default gen_random_uuid(),
  pin_id     uuid not null references pins on delete cascade,
  path       text not null,
  created_at timestamptz not null default now()
);

create table notes (
  id         uuid primary key default gen_random_uuid(),
  photo_id   uuid not null references photos on delete cascade,
  author_id  uuid not null default auth.uid() references members,
  body       text not null check (length(trim(body)) > 0),
  created_at timestamptz not null default now()
);

-- Un calque de dessin par personne et par photo.
-- strokes = [{ "color": "#RRGGBB", "points": [[x, y], ...] }], x/y normalisés 0..1
create table drawings (
  photo_id   uuid not null references photos on delete cascade,
  author_id  uuid not null default auth.uid() references members,
  strokes    jsonb not null default '[]',
  updated_at timestamptz not null default now(),
  primary key (photo_id, author_id)
);

-- Pas de clé étrangère sur photo_id : l'historique survit à la suppression d'une photo.
create table history (
  id         bigint generated always as identity primary key,
  photo_id   uuid,
  actor_id   uuid references members,
  action     text not null,
  detail     jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table settings (key text primary key, value text not null);
insert into settings values ('team_code', 'CHANGE-MOI');

-- ───────── Rôles ─────────
create function is_member() returns boolean
language sql stable security definer set search_path = public
as $$ select exists (select 1 from members where id = auth.uid() and active) $$;

create function is_admin() returns boolean
language sql stable security definer set search_path = public
as $$ select exists (select 1 from members where id = auth.uid() and role = 'admin' and active) $$;

-- Un collègue rejoint l'équipe avec le code ; le code n'est jamais lisible côté client.
create function join_team(p_name text, p_code text) returns void
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  if trim(p_code) is distinct from (select value from settings where key = 'team_code') then
    raise exception 'Code d''équipe invalide';
  end if;
  insert into members (id, name) values (auth.uid(), trim(p_name))
  on conflict (id) do update set name = excluded.name;
end
$$;

-- ───────── Sécurité (RLS) ─────────
alter table members  enable row level security;
alter table pins     enable row level security;
alter table photos   enable row level security;
alter table notes    enable row level security;
alter table drawings enable row level security;
alter table history  enable row level security;
alter table settings enable row level security;  -- aucune policy : illisible côté client

create policy "voir les membres"  on members for select using (id = auth.uid() or is_member());

create policy "voir les points"   on pins   for select using (is_member());
create policy "admin: points"     on pins   for all    using (is_admin()) with check (is_admin());

create policy "voir les photos"   on photos for select using (is_member());
create policy "admin: photos"     on photos for all    using (is_admin()) with check (is_admin());

create policy "voir les notes"    on notes  for select using (is_member());
create policy "écrire une note"   on notes  for insert with check (is_member() and author_id = auth.uid());
create policy "supprimer une note" on notes for delete using (author_id = auth.uid() or is_admin());

create policy "voir les dessins"  on drawings for select using (is_member());
create policy "créer mon calque"  on drawings for insert with check (is_member() and author_id = auth.uid());
create policy "modifier mon calque" on drawings for update using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy "supprimer un calque" on drawings for delete using (author_id = auth.uid() or is_admin());

create policy "voir l'historique" on history for select using (is_member());

-- ───────── Historique (écrit uniquement par les triggers : non falsifiable) ─────────
create function log_history() returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  r   jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  pid uuid  := case tg_table_name
                 when 'photos' then (r->>'id')::uuid
                 when 'pins'   then null
                 else (r->>'photo_id')::uuid
               end;
begin
  insert into history (photo_id, actor_id, action, detail)
  values (
    pid,
    auth.uid(),
    tg_table_name || '.' || lower(tg_op),
    jsonb_build_object(
      'pin', case tg_table_name
               when 'pins' then r->>'label'
               else (select p.label from photos ph join pins p on p.id = ph.pin_id where ph.id = pid)
             end,
      'body', r->>'body',
      'strokes', jsonb_array_length(r->'strokes')
    )
  );
  return null;
end
$$;

create trigger log_pins     after insert or update or delete on pins     for each row execute function log_history();
create trigger log_photos   after insert or update or delete on photos   for each row execute function log_history();
create trigger log_notes    after insert or update or delete on notes    for each row execute function log_history();
create trigger log_drawings after insert or update or delete on drawings for each row execute function log_history();

-- ───────── Stockage des photos (lecture publique, écriture admin) ─────────
insert into storage.buckets (id, name, public) values ('photos', 'photos', true);

create policy "admin: envoyer des photos" on storage.objects
  for insert with check (bucket_id = 'photos' and is_admin());
create policy "admin: supprimer des photos" on storage.objects
  for delete using (bucket_id = 'photos' and is_admin());
