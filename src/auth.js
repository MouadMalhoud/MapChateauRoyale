import { el, safe, logo } from './ui.js';
import { joinTeam, signInAdmin } from './api.js';

// Chaque mode de connexion = ses champs + son action (ajouter un mode ne touche pas au reste).
const MODES = {
  member: {
    title: 'Rejoindre l’équipe',
    fields: [
      { name: 'name', label: 'Prénom', type: 'text' },
      { name: 'code', label: 'Code d’équipe', type: 'text' },
    ],
    submit: ({ name, code }) => joinTeam(name, code),
    switchLabel: 'Accès administrateur',
  },
  admin: {
    title: 'Administrateur',
    fields: [
      { name: 'email', label: 'Courriel', type: 'email' },
      { name: 'password', label: 'Mot de passe', type: 'password' },
    ],
    submit: ({ email, password }) => signInAdmin(email, password),
    switchLabel: 'Retour',
  },
};

/** Écran de connexion. `onLogin(member)` est appelé une fois connecté. */
export function renderLogin(root, onLogin, modeName = 'member') {
  const mode = MODES[modeName];
  const otherMode = modeName === 'member' ? 'admin' : 'member';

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
    ...mode.fields.map((field) =>
      el('label', {}, field.label, el('input', { name: field.name, type: field.type, required: true })),
    ),
    el('button', { class: 'btn', type: 'submit' }, 'Entrer'),
    el('button', { class: 'link', type: 'button', onClick: () => renderLogin(root, onLogin, otherMode) }, mode.switchLabel),
  );
  root.replaceChildren(form);
}
