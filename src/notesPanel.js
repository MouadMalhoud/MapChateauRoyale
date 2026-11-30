import { el, safe, formatDate } from './ui.js';
import { listNotes, addNote, deleteNote } from './api.js';
import { isAdmin } from './roles.js';

/** Panneau latéral des notes d'une photo. */
export async function createNotesPanel(photoId, member) {
  const list = el('ul', { class: 'notes' });
  const input = el('textarea', { placeholder: 'Ajouter une note…', rows: 3 });

  const canDelete = (note) => note.author_id === member.id || isAdmin(member);

  const refresh = async () => {
    const notes = await listNotes(photoId);
    list.replaceChildren(
      ...notes.map((note) =>
        el(
          'li',
          {},
          el('strong', {}, note.author.name),
          el('time', {}, formatDate(note.created_at)),
          el('p', {}, note.body),
          canDelete(note) &&
            el(
              'button',
              {
                class: 'link',
                onClick: safe(async () => {
                  await deleteNote(note.id);
                  await refresh();
                }),
              },
              'Supprimer',
            ),
        ),
      ),
    );
  };

  const submit = safe(async () => {
    const body = input.value.trim();
    if (!body) return;
    await addNote(photoId, body);
    input.value = '';
    await refresh();
  });

  await refresh();
  return el('section', { class: 'notes-panel' }, el('h3', {}, 'Notes'), list, input, el('button', { class: 'btn', onClick: submit }, 'Ajouter'));
}
