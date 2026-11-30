import { el, openModal, formatDate } from './ui.js';
import { listHistory } from './api.js';
import { placeName } from './places.js';

const ACTIONS = {
  'pins.insert': 'a ajouté un point',
  'pins.update': 'a modifié un point',
  'pins.delete': 'a supprimé un point',
  'photos.insert': 'a ajouté une photo',
  'photos.delete': 'a supprimé une photo',
  'notes.insert': 'a ajouté une note',
  'notes.delete': 'a supprimé une note',
  'drawings.insert': 'a enregistré un dessin',
  'drawings.update': 'a modifié son dessin',
  'drawings.delete': 'a supprimé un dessin',
  'plan_drawings.insert': 'a enregistré un dessin sur le plan',
  'plan_drawings.update': 'a modifié son dessin sur le plan',
  'plan_drawings.delete': 'a supprimé un dessin du plan',
};

const describe = ({ action, detail }) => {
  const where = [detail.floor && placeName(detail.floor), detail.pin].map((part) => (part ? ` · ${part}` : '')).join('');
  const what = detail.body ? ` · « ${detail.body} »` : '';
  return `${ACTIONS[action] ?? action}${where}${what}`;
};

/** Historique global, ou limité à une photo si `photoId` est fourni. */
export async function openHistory(photoId) {
  const entries = await listHistory(photoId);
  openModal(
    el(
      'div',
      { class: 'history' },
      el('h2', {}, photoId ? 'Historique de la photo' : 'Historique global'),
      entries.length
        ? el(
            'ul',
            {},
            ...entries.map((entry) =>
              el(
                'li',
                {},
                el('strong', {}, entry.actor?.name ?? 'Inconnu'),
                ` ${describe(entry)}`,
                el('time', {}, formatDate(entry.created_at)),
              ),
            ),
          )
        : el('p', { class: 'empty' }, 'Aucune modification pour le moment.'),
    ),
  );
}
