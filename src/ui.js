// Helpers DOM partagés par tous les écrans.

/** Crée un élément. Props : `onXxx` = écouteur, `class`, `style` (objet), sinon propriété DOM. */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'class') node.className = value;
    else if (key === 'style') Object.assign(node.style, value);
    else if (key.startsWith('data-')) node.setAttribute(key, value);
    else node[key] = value;
  }
  node.append(...children.flat().filter((child) => child != null && child !== false));
  return node;
}

/** Logo FestivalM (version claire : à poser sur fond foncé). */
export const logo = () =>
  el('img', { class: 'logo', src: `${import.meta.env.BASE_URL}logo.webp`, alt: 'FestivalM' });

/** Enveloppe un gestionnaire async : toute erreur est affichée à l'utilisateur. */
export const safe =
  (handler) =>
  async (...args) => {
    try {
      return await handler(...args);
    } catch (error) {
      alert(error.message);
    }
  };

/** Ouvre une fenêtre modale. Retourne `close()` (fermeture forcée). */
export function openModal(content, { canClose = () => true } = {}) {
  const close = () => overlay.remove();
  const tryClose = async () => (await canClose()) && close();
  const overlay = el(
    'div',
    { class: 'overlay', onClick: (event) => event.target === overlay && tryClose() },
    el(
      'div',
      { class: 'modal' },
      el('button', { class: 'close', title: 'Fermer', onClick: tryClose }, '×'),
      content,
    ),
  );
  document.body.append(overlay);
  return close;
}

export const formatDate = (iso) =>
  new Date(iso).toLocaleString('fr-CA', { dateStyle: 'short', timeStyle: 'short' });
