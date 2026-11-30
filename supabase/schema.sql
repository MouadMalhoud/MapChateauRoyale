-- Schéma Supabase : à coller tel quel dans « SQL Editor » puis « Run ».

-- ───────── Tables ─────────
create table members (
  id   uuid primary key references auth.users on delete cascade,
  name text not null check (length(trim(name)) between 1 and 40),
  -- member = voir + notes ; moderator = + dessiner ; admin = + points, photos
  role text not null default 'member' check (role in ('member', 'moderator', 'admin')),
  active boolean not null default true  -- false = accès retiré, sans perdre ses notes ni son historique
);

create table pins (
  id    uuid primary key default gen_random_uuid(),
  floor int  not null check (floor in (1, 2, 3)),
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

-- Un calque de dessin par personne et par photo (modérateurs et admin seulement).
-- strokes = [{ "tool": "pen|highlighter|line|arrow|rect|ellipse", "color": "#RRGGBB", "points": [[x, y], ...] }], x/y normalisés 0..1
create table drawings (
  photo_id   uuid not null references photos on delete cascade,
  author_id  uuid not null default auth.uid() references members,
  strokes    jsonb not null default '[]',
  updated_at timestamptz not null default now(),
  primary key (photo_id, author_id)
);

-- Idem sur les plans : un calque par personne et par étage (floor 3 = parking).
create table plan_drawings (
  floor      int  not null check (floor in (1, 2, 3)),
  author_id  uuid not null default auth.uid() references members,
  strokes    jsonb not null default '[]',
  updated_at timestamptz not null default now(),
  primary key (floor, author_id)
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

-- Essais de code ratés, pour limiter les tentatives (voir check_signup). Illisible côté client.
create table code_attempts (
  ip text not null,
  at timestamptz not null default now()
);
create index on code_attempts (ip, at);
alter table code_attempts enable row level security;

-- ───────── Rôles ─────────
create function is_member() returns boolean
language sql stable security definer set search_path = public
as $$ select exists (select 1 from members where id = auth.uid() and active) $$;

create function is_admin() returns boolean
language sql stable security definer set search_path = public
as $$ select exists (select 1 from members where id = auth.uid() and role = 'admin' and active) $$;

create function can_draw() returns boolean
language sql stable security definer set search_path = public
as $$ select exists (select 1 from members where id = auth.uid() and role in ('moderator', 'admin') and active) $$;

-- Vérifie un code d'équipe et un nom d'utilisateur ; renvoie un message d'erreur, ou null si tout va bien.
-- (Elle renvoie le message au lieu de lever une erreur : une erreur annulerait l'enregistrement de l'essai raté.)
-- Limite : 5 codes erronés par adresse IP sur 15 minutes. Appelable avant la création du compte.
create function check_signup(p_name text, p_code text) returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_headers json := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json;
  v_ip      text := coalesce(v_headers->>'cf-connecting-ip', v_headers->>'x-real-ip',
                             split_part(v_headers->>'x-forwarded-for', ',', 1), 'inconnu');
  v_failed  int;
begin
  select count(*) into v_failed from code_attempts where ip = v_ip and at > now() - interval '15 minutes';
  if v_failed >= 5 then
    return 'Trop d''essais. Réessaie dans 15 minutes.';
  end if;

  if trim(p_code) is distinct from (select value from settings where key = 'team_code') then
    insert into code_attempts (ip) values (v_ip);
    delete from code_attempts where at < now() - interval '1 day';
    return format('Code d''équipe invalide. Essais restants : %s', 4 - v_failed);
  end if;
  if trim(p_name) !~ '^[A-Za-z0-9._-]{3,30}$' then
    return 'Nom d''utilisateur invalide (3 à 30 caractères : lettres, chiffres, . _ -)';
  end if;
  if exists (select 1 from members where lower(name) = lower(trim(p_name)) and id is distinct from auth.uid()) then
    return 'Ce nom d''utilisateur est déjà pris';
  end if;
  return null;
end
$$;

-- Le compte vient d'être créé : il rejoint l'équipe. Renvoie un message d'erreur, ou null en cas de succès.
create function join_team(p_name text, p_code text) returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_error text;
begin
  if auth.uid() is null then return 'Non connecté'; end if;
  v_error := check_signup(p_name, p_code);
  if v_error is not null then return v_error; end if;
  insert into members (id, name) values (auth.uid(), trim(p_name))
  on conflict (id) do update set name = excluded.name;
  return null;
end
$$;

-- ───────── Sécurité (RLS) ─────────
alter table members  enable row level security;
alter table pins     enable row level security;
alter table photos   enable row level security;
alter table notes    enable row level security;
alter table drawings enable row level security;
alter table plan_drawings enable row level security;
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
create policy "créer mon calque"  on drawings for insert with check (can_draw() and author_id = auth.uid());
create policy "modifier mon calque" on drawings for update using (can_draw() and author_id = auth.uid()) with check (can_draw() and author_id = auth.uid());
create policy "supprimer un calque" on drawings for delete using (author_id = auth.uid() or is_admin());

create policy "voir les dessins du plan"  on plan_drawings for select using (is_member());
create policy "créer mon calque du plan"  on plan_drawings for insert with check (can_draw() and author_id = auth.uid());
create policy "modifier mon calque du plan" on plan_drawings for update using (can_draw() and author_id = auth.uid()) with check (can_draw() and author_id = auth.uid());
create policy "supprimer un calque du plan" on plan_drawings for delete using (author_id = auth.uid() or is_admin());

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
      'floor', r->>'floor',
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
create trigger log_plan_drawings after insert or update or delete on plan_drawings for each row execute function log_history();

-- ───────── Stockage des photos (lecture publique, écriture admin) ─────────
insert into storage.buckets (id, name, public) values ('photos', 'photos', true);

create policy "admin: envoyer des photos" on storage.objects
  for insert with check (bucket_id = 'photos' and is_admin());
create policy "admin: supprimer des photos" on storage.objects
  for delete using (bucket_id = 'photos' and is_admin());

-- ── Migration : ajout du parking (floor = 3) sur une base déjà créée ──
-- À exécuter une seule fois dans le SQL Editor. (Inutile sur une base neuve : les tables ci-dessus l'acceptent déjà.)
-- alter table pins          drop constraint pins_floor_check;
-- alter table pins          add  constraint pins_floor_check check (floor in (1, 2, 3));
-- alter table plan_drawings drop constraint plan_drawings_floor_check;
-- alter table plan_drawings add  constraint plan_drawings_floor_check check (floor in (1, 2, 3));
