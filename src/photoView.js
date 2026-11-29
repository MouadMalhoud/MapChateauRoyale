import { el, safe, openModal } from './ui.js';
import { listPhotos, listDrawings, photoUrl, uploadPhotos, deletePhoto, deletePin } from './api.js';
import { createDrawingEditor } from './drawing.js';
import { createNotesPanel } from './notesPanel.js';
import { openHistory } from './historyView.js';

const UNSAVED = 'Dessin non enregistré. Continuer quand même ?';

/** Fenêtre d'un point : photos, dessin, notes, et outils admin. */
export async function openPhotoViewer(pin, member, onPinDeleted) {
  const isAdmin = member.role === 'admin';
  const content = el('div', { class: 'viewer' });
  let photos = await listPhotos(pin.id);
  let index = 0;
  let editor = null;

  const canLeave = () => !editor?.isDirty() || confirm(UNSAVED);
  const close = openModal(content, { canClose: canLeave });

  const show = async (target) => {
    if (!canLeave()) return;
    index = target;
    const photo = photos[index];
    if (!photo) {
      editor = null;
      content.replaceChildren(header(), el('p', { class: 'empty' }, 'Aucune photo pour ce point.'), adminTools());
      return;
    }
    const layers = await listDrawings(photo.id);
    editor = createDrawingEditor({ url: photoUrl(photo.path), photoId: photo.id, layers, memberId: member.id });
    const notes = await createNotesPanel(photo.id, member);
    content.replaceChildren(
      header(photo),
      el('div', { class: 'viewer-main' }, el('div', {}, editor.element, navigation()), notes),
      adminTools(photo),
    );
  };

  const header = (photo) =>
    el(
      'div',
      { class: 'viewer-head' },
      el('h2', {}, pin.label, photo && el('small', {}, ` ${index + 1}/${photos.length}`)),
      photo && el('button', { class: 'btn', onClick: safe(() => openHistory(photo.id)) }, 'Historique'),
    );

  const navigation = () =>
    el(
      'div',
      { class: 'nav' },
      el('button', { class: 'btn', disabled: index === 0, onClick: safe(() => show(index - 1)) }, '← Précédente'),
      el('button', { class: 'btn', disabled: index >= photos.length - 1, onClick: safe(() => show(index + 1)) }, 'Suivante →'),
    );

  const reloadAfter = (action) =>
    safe(async (...args) => {
      await action(...args);
      photos = await listPhotos(pin.id);
      await show(Math.min(index, Math.max(photos.length - 1, 0)));
    });

  const adminTools = (photo) => {
    if (!isAdmin) return null;
    const label = el('span', {}, 'Ajouter des photos');
    const picker = el('input', {
      type: 'file',
      accept: 'image/*',
      multiple: true,
      onChange: reloadAfter(async (event) => {
        await uploadPhotos(pin.id, [...event.target.files], (done, total) => (label.textContent = `Envoi ${done}/${total}…`));
      }),
    });
    return el(
      'div',
      { class: 'admin-tools' },
      el('label', { class: 'btn admin' }, label, picker),
      photo &&
        el(
          'button',
          {
            class: 'btn admin',
            onClick: () =>
              confirm('Supprimer cette photo ?') &&
              reloadAfter(async () => {
                editor = null; // la photo disparaît : rien à confirmer
                await deletePhoto(photo);
              })(),
          },
          'Supprimer la photo',
        ),
      el(
        'button',
        {
          class: 'btn admin',
          onClick: safe(async () => {
            if (!confirm('Supprimer ce point et toutes ses photos ?')) return;
            await deletePin(pin.id);
            close();
            onPinDeleted();
          }),
        },
        'Supprimer le point',
      ),
    );
  };

  await show(0);
}
