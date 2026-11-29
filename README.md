# Carte du Château Royal — FestivalM

Plan interactif (étage 1 / 2) : points → photos → dessin (un calque par personne) + notes + historique.
Front : Vite + JS natif, hébergé sur GitHub Pages. Backend : Supabase (DB, auth, stockage).

## Mise en place (une seule fois, ~5 min)

1. Créer un projet sur [supabase.com](https://supabase.com) (idéalement 1–2 jours avant l'événement : un projet gratuit inactif 7 jours est mis en pause).
2. **SQL Editor** → coller tout `supabase/schema.sql` → *Run*.
3. **Authentication → Sign In / Providers** → activer **Allow anonymous sign-ins**.
4. **Authentication → Users → Add user** : créer le compte admin (courriel + mot de passe), puis dans le SQL Editor :
   ```sql
   insert into members (id, name, role)
   select id, 'Admin', 'admin' from auth.users where email = 'VOTRE@COURRIEL';
   ```
5. Choisir le code d'équipe à donner aux collègues :
   ```sql
   update settings set value = 'MON-CODE' where key = 'team_code';
   ```
6. **Project Settings → API** : copier *Project URL* et la clé *anon public* dans `src/config.js`.

## Utilisation

```bash
npm install
npm run convert   # HEIC (Assets/) -> JPEG léger dans converted/
npm run dev       # http://localhost:5173/MapChateauRoyal/
```

- Admin : se connecter via « Accès administrateur », **+ Point** puis cliquer sur le plan, ouvrir le point, **Ajouter des photos** (sélectionner les JPEG de `converted/`).
- Collègues : prénom + code d'équipe.

## Déploiement

Pousser sur la branche `main` : le workflow `.github/workflows/deploy.yml` publie sur GitHub Pages
(dans le dépôt : *Settings → Pages → Source : GitHub Actions*).
