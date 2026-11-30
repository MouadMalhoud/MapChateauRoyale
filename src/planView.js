import { el, safe, logo } from './ui.js';
import { listPins, addPin, listPlanDrawings, savePlanDrawing } from './api.js';
import { createDrawingEditor } from './drawing.js';
import { confirmLeave } from './unsavedDialog.js';
import { isAdmin, canDraw } from './roles.js';
import { openPhotoViewer } from './photoView.js';
import { openHistory } from './historyView.js';
import { PLACES, placeName, placeImage } from './places.js';


/** Écran principal : plan de l'étage (ou du parking) choisi avec ses points cliquables (et, pour les modérateurs, du dessin). */
export function renderPlan(root, member, onLogout) {
  const state = { floor: 1, adding: false, drawing: false };
  let editor = null;

  const header = el('header', { class: 'bar' });
  const toolsBar = el('div', { class: 'plan-tools' });
  const pinLayer = el('div', { class: 'pins' });
  const plan = el('div', { class: 'plan', onClick: safe(onPlanClick) });

  const canLeave = () => confirmLeave(editor);

  async function onPlanClick(event) {
    if (!state.adding) return;
    const label = prompt('Nom du point ?');
    if (!label?.trim()) return;
    const rect = plan.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    await addPin(state.floor, x, y, label.trim());
    state.adding = false;
    await refreshPins();
    applyMode();
  }

  const renderPin = (pin) =>
    el('button', {
      class: 'pin',
      'data-label': pin.label,
      ariaLabel: pin.label,
      style: { left: `${pin.x * 100}%`, top: `${pin.y * 100}%` },
      onClick: safe(async (event) => {
        event.stopPropagation();
        await openPhotoViewer({ member, pin, onPinDeleted: refreshPins, onPinRenamed: refreshPins });
      }),
    });

  const refreshPins = async () => pinLayer.replaceChildren(...(await listPins(state.floor)).map(renderPin));

  // Un seul mode à la fois : ajouter un point OU dessiner.
  const toggleMode = (mode) =>
    safe(async () => {
      if (mode === 'drawing' && state.drawing) {
        if (!(await canLeave())) return;
        if (editor.isDirty()) await loadFloor(); // dessin abandonné : on revient à la version enregistrée
      }
      const other = mode === 'adding' ? 'drawing' : 'adding';
      state[mode] = !state[mode];
      if (state[mode]) state[other] = false;
      applyMode();
    });

  const modeButton = (mode, className, label, activeLabel) =>
    el('button', { class: `btn${className}${state[mode] ? ' on' : ''}`, onClick: toggleMode(mode) }, state[mode] ? activeLabel : label);

  const drawHeader = () =>
    header.replaceChildren(
      logo(),
      el('h1', {}, 'Château Royal'),
      el(
        'nav',
        { class: 'tabs' },
        ...PLACES.map(({ id: floor, name }) =>
          el(
            'button',
            {
              class: `tab${floor === state.floor ? ' active' : ''}`,
              onClick: safe(async () => {
                if (floor === state.floor || !(await canLeave())) return;
                state.floor = floor;
                await loadFloor();
              }),
            },
            name,
          ),
        ),
      ),
      el(
        'div',
        { class: 'bar-actions' },
        isAdmin(member) && modeButton('adding', ' admin', '+ Point', 'Cliquez sur le plan…'),
        canDraw(member) && modeButton('drawing', '', 'Dessiner', 'Sortir du mode dessin'),
        el('button', { class: 'btn', onClick: safe(() => openPhotoViewer({ member })) }, 'Galerie'),
        el('button', { class: 'btn', onClick: safe(() => openHistory()) }, 'Historique'),
        el('span', { class: 'who' }, member.name),
        el('button', { class: 'link', onClick: safe(async () => (await canLeave()) && onLogout()) }, 'Quitter'),
      ),
    );

  // Les outils de dessin ne s'affichent qu'en mode dessin ; les calques des autres, toujours.
  function applyMode() {
    plan.classList.toggle('adding', state.adding);
    plan.classList.toggle('drawing', state.drawing);
    drawHeader();
    toolsBar.replaceChildren(...[state.drawing && editor.toolbar, editor.layerList].filter(Boolean));
  }

  async function loadFloor() {
    const floor = state.floor;
    const layers = await listPlanDrawings(floor);
    const image = el('img', { src: placeImage(floor), alt: `Plan : ${placeName(floor)}`, draggable: false });
    editor = createDrawingEditor({
      image,
      layers,
      memberId: member.id,
      editable: canDraw(member),
      save: (strokes) => savePlanDrawing(floor, strokes),
    });
    await refreshPins();
    plan.replaceChildren(image, editor.canvas, pinLayer);
    applyMode();
  }

  // Fermer ou recharger la page avec un dessin non enregistré : le navigateur demande confirmation.
  // Attention : pour onbeforeunload, retourner « false » déclenche aussi l'alerte ; il faut ne rien retourner.
  window.onbeforeunload = (event) => {
    if (editor?.isDirty()) event.preventDefault();
  };

  root.replaceChildren(header, toolsBar, plan);
  return safe(loadFloor)();
}
