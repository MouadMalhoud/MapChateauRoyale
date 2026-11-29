import { el, safe, logo } from './ui.js';
import { listPins, addPin } from './api.js';
import { openPhotoViewer } from './photoView.js';
import { openHistory } from './historyView.js';

const FLOORS = [1, 2];
const planSrc = (floor) => `${import.meta.env.BASE_URL}plans/etage${floor}.png`;

/** Écran principal : plan de l'étage choisi avec ses points cliquables. */
export function renderPlan(root, member, onLogout) {
  const isAdmin = member.role === 'admin';
  const state = { floor: 1, adding: false };

  const header = el('header', { class: 'bar' });
  const plan = el('div', { class: 'plan', onClick: safe(onPlanClick) });

  async function onPlanClick(event) {
    if (!state.adding) return;
    const label = prompt('Nom du point ?');
    if (!label?.trim()) return;
    const rect = plan.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    await addPin(state.floor, x, y, label.trim());
    state.adding = false;
    await draw();
  }

  const renderPin = (pin) =>
    el('button', {
      class: 'pin',
      'data-label': pin.label,
      ariaLabel: pin.label,
      style: { left: `${pin.x * 100}%`, top: `${pin.y * 100}%` },
      onClick: safe(async (event) => {
        event.stopPropagation();
        await openPhotoViewer({ member, pin, onPinDeleted: draw });
      }),
    });

  const drawHeader = () =>
    header.replaceChildren(
      logo(),
      el('h1', {}, 'Château Royal'),
      el(
        'nav',
        { class: 'tabs' },
        ...FLOORS.map((floor) =>
          el(
            'button',
            {
              class: `tab${floor === state.floor ? ' active' : ''}`,
              onClick: safe(async () => {
                state.floor = floor;
                await draw();
              }),
            },
            `Étage ${floor}`,
          ),
        ),
      ),
      el(
        'div',
        { class: 'bar-actions' },
        isAdmin &&
          el(
            'button',
            {
              class: `btn admin${state.adding ? ' on' : ''}`,
              onClick: safe(async () => {
                state.adding = !state.adding;
                await draw();
              }),
            },
            state.adding ? 'Cliquez sur le plan…' : '+ Point',
          ),
        el('button', { class: 'btn', onClick: safe(() => openPhotoViewer({ member })) }, 'Galerie'),
        el('button', { class: 'btn', onClick: safe(() => openHistory()) }, 'Historique'),
        el('span', { class: 'who' }, member.name),
        el('button', { class: 'link', onClick: onLogout }, 'Quitter'),
      ),
    );

  async function draw() {
    drawHeader();
    const pins = await listPins(state.floor);
    plan.classList.toggle('adding', state.adding);
    plan.replaceChildren(el('img', { src: planSrc(state.floor), alt: `Plan de l'étage ${state.floor}`, draggable: false }), ...pins.map(renderPin));
  }

  root.replaceChildren(header, plan);
  return safe(draw)();
}
