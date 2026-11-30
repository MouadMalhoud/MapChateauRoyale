import { el, safe, openModal } from './ui.js';

/**
 * Si le dessin de `editor` a des changements non enregistrés, demande quoi en faire.
 * Résout `true` si on peut continuer (enregistré, ou abandonné), `false` si l'utilisateur annule.
 */
export function confirmLeave(editor) {
  if (!editor?.isDirty()) return Promise.resolve(true);
  return new Promise((resolve) => {
    const answer = (value) => () => {
      close();
      resolve(value);
    };
    const saveThenLeave = safe(async () => {
      await editor.commit();
      answer(true)();
    });
    const close = openModal(
      el(
        'div',
        { class: 'unsaved' },
        el('h2', {}, 'Dessins non enregistrés'),
        el('p', {}, 'Vous avez des dessins non enregistrés. Voulez-vous les enregistrer ?'),
        el(
          'div',
          { class: 'unsaved-actions' },
          el('button', { class: 'btn', onClick: saveThenLeave }, 'Enregistrer'),
          el('button', { class: 'btn admin', onClick: answer(true) }, 'Ne pas enregistrer'),
          el('button', { class: 'btn', onClick: answer(false) }, 'Annuler'),
        ),
      ),
      { canClose: () => (resolve(false), true) },
    );
  });
}
