import { el, safe, logo } from './ui.js';
import { register, login } from './api.js';

// Chaque mode = ses champs + son action (ajouter un mode ne touche pas au reste).
const MODES = {
  login: {
    title: 'Connexion',
    fields: [
      { name: 'username', label: 'Nom d’utilisateur', type: 'text', autocomplete: 'username' },
      { name: 'password', label: 'Mot de passe', type: 'password', autocomplete: 'current-password' },
    ],
    submit: ({ username, password }) => login(username, password),
    switchTo: 'register',
    switchLabel: 'Première visite ? Créer mon compte',
  },
  register: {
    title: 'Créer mon compte',
    fields: [
      {
        name: 'username',
        label: 'Nom d’utilisateur (sans espace ni accent)',
        type: 'text',
        autocomplete: 'username',
        pattern: '[A-Za-z0-9._\\-]{3,30}',
        title: '3 à 30 caractères : lettres, chiffres, point, tiret, tiret bas',
      },
      { name: 'password', label: 'Mot de passe (8 caractères min.)', type: 'password', minLength: 8, autocomplete: 'new-password' },
      { name: 'code', label: 'Code d’équipe', type: 'text', autocomplete: 'off' },
    ],
    submit: ({ username, password, code }) => register(username, password, code),
    switchTo: 'login',
    switchLabel: 'J’ai déjà un compte',
  },
};

/** Écran de connexion / création de compte. `onLogin(member)` est appelé une fois connecté. */
export function renderLogin(root, onLogin, modeName = 'login') {
  const mode = MODES[modeName];

  const form = el(
    'form',
    {
      class: 'login',
      onSubmit: safe(async (event) => {
        event.preventDefault();
        onLogin(await mode.submit(Object.fromEntries(new FormData(form))));
      }),
    },
    el('div', { class: 'login-head' }, logo(), el('div', { class: 'brand-bar' })),
    el('h1', {}, 'Château Royal'),
    el('h2', {}, mode.title),
    ...mode.fields.map(({ label, ...input }) => el('label', {}, label, el('input', { ...input, required: true }))),
    el('button', { class: 'btn', type: 'submit' }, 'Entrer'),
    el('button', { class: 'link', type: 'button', onClick: () => renderLogin(root, onLogin, mode.switchTo) }, mode.switchLabel),
  );
  root.replaceChildren(form);
}
