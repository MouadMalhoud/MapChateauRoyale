// Droits par rôle (doublés côté base par les policies RLS : ici, c'est seulement pour l'affichage).
// member = voir + notes · moderator = + dessiner · admin = + points et photos.
export const isAdmin = (member) => member.role === 'admin';
export const canDraw = (member) => member.role === 'admin' || member.role === 'moderator';
