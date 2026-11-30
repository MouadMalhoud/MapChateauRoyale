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

// Supabase exige un courriel : on le fabrique à partir du nom d'utilisateur (aucun courriel n'est envoyé).
// Une saisie contenant déjà « @ » (ex. le compte admin) est utilisée telle quelle.
// Les fonctions SQL de création de compte renvoient un message d'erreur (ou null si tout va bien).
const failIf = (message) => {
  if (message) throw new Error(message);
};

// Supabase refuse les domaines sans serveur de messagerie (ex. example.com) : on prend un domaine « noreply ».
// Ne plus jamais changer cette valeur : tous les comptes existants en dépendent.
const LOGIN_DOMAIN = 'noreply.github.com';
const toEmail = (login) => (login.includes('@') ? login.trim() : `${login.trim().toLowerCase()}@${LOGIN_DOMAIN}`);

/** Création de compte : le code et le nom d'utilisateur sont validés AVANT de créer le compte (5 essais / 15 min). */
export async function register(username, password, code) {
  failIf(unwrap(await supabase.rpc('check_signup', { p_name: username, p_code: code })));
  const { data, error } = await supabase.auth.signUp({ email: toEmail(username), password });
  if (error?.code === 'user_already_exists') throw new Error('Ce nom d’utilisateur est déjà pris.');
  if (error) throw error;
  if (!data.session) throw new Error('Supabase attend une confirmation par courriel : désactive « Confirm email » dans Authentication.');
  failIf(unwrap(await supabase.rpc('join_team', { p_name: username, p_code: code })));
  return currentMember();
}

export async function login(username, password) {
  unwrap(await supabase.auth.signInWithPassword({ email: toEmail(username), password }));
  const member = await currentMember();
  if (!member) {
    await signOut();
    throw new Error('Accès refusé : crée ton compte avec le code d’équipe, ou contacte l’admin.');
  }
  return member;
}

export const signOut = () => supabase.auth.signOut();

// ── Points ──
export const listPins = async (floor) =>
  unwrap(await supabase.from('pins').select('*').eq('floor', floor));

export const addPin = async (floor, x, y, label) =>
  unwrap(await supabase.from('pins').insert({ floor, x, y, label }));

// Renommer ne touche qu'à la colonne « label » : les photos restent liées au point par son id.
export const renamePin = async (id, label) => unwrap(await supabase.from('pins').update({ label }).eq('id', id));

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

// ── Dessins (un calque par personne, sur une photo ou sur le plan d'un étage) ──
const layersOf = (table, column) => async (value) =>
  unwrap(await supabase.from(table).select('*, author:members(name)').eq(column, value));

const saveLayer = (table, column) => async (value, strokes) =>
  unwrap(await supabase.from(table).upsert({ [column]: value, strokes, updated_at: new Date().toISOString() }));

export const listDrawings = layersOf('drawings', 'photo_id');
export const saveDrawing = saveLayer('drawings', 'photo_id');
export const listPlanDrawings = layersOf('plan_drawings', 'floor');
export const savePlanDrawing = saveLayer('plan_drawings', 'floor');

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
