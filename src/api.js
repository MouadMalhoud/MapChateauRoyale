// Seul module qui parle à Supabase : le reste de l'app ignore le fournisseur.
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_ANON_KEY, PHOTO_BUCKET } from './config.js';

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const storage = () => supabase.storage.from(PHOTO_BUCKET);

const unwrap = ({ data, error }) => {
  if (error) throw error;
  return data;
};
const userId = async () => (await supabase.auth.getSession()).data.session?.user.id;
const removeRow = async (table, id) => unwrap(await supabase.from(table).delete().eq('id', id));

// ── Authentification ──
export async function currentMember() {
  const id = await userId();
  if (!id) return null;
  return unwrap(await supabase.from('members').select('*').eq('id', id).eq('active', true).maybeSingle());
}

export async function joinTeam(name, code) {
  if (!(await userId())) unwrap(await supabase.auth.signInAnonymously());
  unwrap(await supabase.rpc('join_team', { p_name: name, p_code: code }));
  return currentMember();
}

export async function signInAdmin(email, password) {
  unwrap(await supabase.auth.signInWithPassword({ email, password }));
  const member = await currentMember();
  if (member?.role !== 'admin') {
    await signOut();
    throw new Error('Compte non autorisé');
  }
  return member;
}

export const signOut = () => supabase.auth.signOut();

// ── Points ──
export const listPins = async (floor) =>
  unwrap(await supabase.from('pins').select('*').eq('floor', floor));

export const addPin = async (floor, x, y, label) =>
  unwrap(await supabase.from('pins').insert({ floor, x, y, label }));

export async function deletePin(id) {
  const paths = (await listPhotos(id)).map((photo) => photo.path);
  if (paths.length) unwrap(await storage().remove(paths));
  await removeRow('pins', id);
}

// ── Photos ──
const byPlace = (a, b) => a.pin.floor - b.pin.floor || a.pin.label.localeCompare(b.pin.label);

/** Photos d'un point, ou de tous les points (étage puis nom du point) si `pinId` est absent. */
export async function listPhotos(pinId) {
  let query = supabase.from('photos').select('*, pin:pins(label, floor)').order('created_at');
  if (pinId) query = query.eq('pin_id', pinId);
  const photos = unwrap(await query);
  return pinId ? photos : photos.sort(byPlace);
}

export const photoUrl = (path) => storage().getPublicUrl(path).data.publicUrl;

export async function uploadPhotos(pinId, files, onProgress = () => {}) {
  for (const [index, file] of files.entries()) {
    onProgress(index + 1, files.length);
    const path = `${crypto.randomUUID()}.jpg`;
    unwrap(await storage().upload(path, file, { contentType: file.type }));
    unwrap(await supabase.from('photos').insert({ pin_id: pinId, path }));
  }
}

export async function deletePhoto(photo) {
  unwrap(await storage().remove([photo.path]));
  await removeRow('photos', photo.id);
}

// ── Notes ──
export const listNotes = async (photoId) =>
  unwrap(
    await supabase
      .from('notes')
      .select('*, author:members(name)')
      .eq('photo_id', photoId)
      .order('created_at'),
  );

export const addNote = async (photoId, body) =>
  unwrap(await supabase.from('notes').insert({ photo_id: photoId, body }));

export const deleteNote = (id) => removeRow('notes', id);

// ── Dessins (un calque par personne) ──
export const listDrawings = async (photoId) =>
  unwrap(await supabase.from('drawings').select('*, author:members(name)').eq('photo_id', photoId));

export const saveDrawing = async (photoId, strokes) =>
  unwrap(
    await supabase
      .from('drawings')
      .upsert({ photo_id: photoId, strokes, updated_at: new Date().toISOString() }),
  );

// ── Historique ──
export async function listHistory(photoId) {
  let query = supabase
    .from('history')
    .select('*, actor:members(name)')
    .order('created_at', { ascending: false })
    .limit(200);
  if (photoId) query = query.eq('photo_id', photoId);
  return unwrap(await query);
}
