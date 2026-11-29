import { defineConfig } from 'vite';

// Chemins relatifs : le site fonctionne sous n'importe quelle adresse
// (https://<user>.github.io/<nom-du-depot>/ ou localhost), quel que soit le nom du dépôt.
export default defineConfig({ base: './' });
