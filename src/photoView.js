import { el, safe, openModal } from './ui.js';
import { listPhotos, listDrawings, saveDrawing, photoUrl, uploadPhotos, deletePhoto, deletePin, renamePin } from './api.js';
import { createDrawingEditor } from './drawing.js';
import { confirmLeave } from './unsavedDialog.js';
import { isAdmin, canDraw } from './roles.js';
import { createNotesPanel } from './notesPanel.js';
import { openHistory } from './historyView.js';
import { placeName } from './places.js';

/**
 * Visionneuse de photos : celles d'un point (`pin` fourni, avec outils admin)
 * ou la galerie qui parcourt les photos de tous les points (sans `pin`).
 */
export async function openPhotoViewer({ member, pin = null, onPinDeleted = () => {}, onPinRenamed = () => {} }) {
  const canManage = isAdmin(member) && pin !== null;
  const content = el('div', { class: 'viewer' });
  let photos = await listPhotos(pin?.id);
  let index = 0;
  let editor = null;

  const canLeave = () => confirmLeave(editor);
  const close = openModal(content, { canClose: canLeave });

  const show = async (target) => {
    if (!(await canLeave())) return;
    index = target;
    const photo = photos[index];
    if (!photo) {
      editor = null;
      content.replaceChildren(header(), el('p', { class: 'empty' }, 'Aucune photo.'));
      return;
    }
    const layers = await listDrawings(photo.id);
    const image = el('img', { src: photoUrl(photo.path), alt: 'Photo', draggable: false });
    editor = createDrawingEditor({
      image,
      layers,
      memberId: member.id,
      editable: canDraw(member),
      save: (strokes) => saveDrawing(photo.id, strokes),
    });
    const notes = await createNotesPanel(photo.id, member);
    content.replaceChildren(
      header(photo),
      el(
        'div',
        { class: 'viewer-main' },
        el('div', { class: 'stage' }, image, editor.canvas),
        el('aside', { class: 'sidebar' }, el('div', { class: 'tools' }, editor.toolbar, editor.layerList), strip(), notes),
      ),
    );
    content.querySelector('.thumb.active')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  };

  const title = (photo) => (photo ? `${placeName(photo.pin.floor)} · ${photo.pin.label}` : (pin?.label ?? 'Galerie'));

  const header = (photo) =>
    el(
      'div',
      { class: 'viewer-head' },
      el('h2', {}, title(photo)),
      el(
        'div',
        { class: 'head-actions' },
        photo && el('button', { class: 'btn', onClick: safe(() => openHistory(photo.id)) }, 'Historique'),
        ...adminTools(photo),
      ),
    );

  // Flèches + aperçus (colonne de droite) : accès direct à n'importe quelle photo.
  const step = (delta) => safe(() => show(index + delta));

  const strip = () =>
    photos.length > 1 &&
    el(
      'div',
      { class: 'strip' },
      el(
        'div',
        { class: 'strip-nav' },
        el('button', { class: 'btn', title: 'Précédente', disabled: index === 0, onClick: step(-1) }, '←'),
        el('span', {}, `Photo ${index + 1} / ${photos.length}`),
        el('button', { class: 'btn', title: 'Suivante', disabled: index === photos.length - 1, onClick: step(1) }, '→'),
      ),
      el(
        'div',
        { class: 'thumbs' },
        ...photos.map((photo, position) =>
          el('img', {
            class: `thumb${position === index ? ' active' : ''}`,
            src: photoUrl(photo.path),
            alt: `Photo ${position + 1}`,
            loading: 'lazy',
            onClick: safe(() => show(position)),
          }),
        ),
      ),
    );

  const reloadAfter = (action) =>
    safe(async (...args) => {
      await action(...args);
      photos = await listPhotos(pin.id);
      await show(Math.min(index, Math.max(photos.length - 1, 0)));
    });

  const adminTools = (photo) => {
    if (!canManage) return [];
    const label = el('span', {}, 'Ajouter des photos');
    const picker = el('input', {
      type: 'file',
      accept: 'image/*',
      multiple: true,
      onChange: reloadAfter(async (event) => {
        await uploadPhotos(pin.id, [...event.target.files], (done, total) => (label.textContent = `Envoi ${done}/${total}…`));
      }),
    });
    return [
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
            const label = prompt('Nouveau nom du point ?', pin.label)?.trim();
            if (!label || label === pin.label) return;
            await renamePin(pin.id, label);
            pin.label = label;
            onPinRenamed();
            await reloadAfter(async () => {})(); // recharge les photos pour afficher le nouveau nom
          }),
        },
        'Renommer le point',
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
    ];
  };

  await show(0);
}
