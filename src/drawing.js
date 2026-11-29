import { el, safe } from './ui.js';
import { createUndoStack } from './undoStack.js';
import { saveDrawing } from './api.js';

const COLORS = ['#FFC20E', '#00A9A5', '#8B0A50', '#111111', '#FFFFFF', '#E5252A'];
const LINE_WIDTH = 0.006; // fraction de la largeur de l'image
const ERASER_RADIUS = 0.015; // fraction de la largeur de l'image
const round = (value) => Math.round(value * 10000) / 10000;

function distanceToSegment(point, start, end) {
  const [dx, dy] = [end[0] - start[0], end[1] - start[1]];
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared
    ? Math.max(0, Math.min(1, ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / lengthSquared))
    : 0;
  return Math.hypot(point[0] - (start[0] + t * dx), point[1] - (start[1] + t * dy));
}

/**
 * Photo + canvas de dessin (`stage`) et ses outils (`tools`), à placer par l'appelant. Les traits sont stockés en coordonnées normalisées (0..1) :
 * seul mon calque est éditable, ceux des autres sont affichables/masquables.
 */
export function createDrawingEditor({ url, photoId, layers, memberId }) {
  const mine = layers.find((layer) => layer.author_id === memberId);
  const others = layers.filter((layer) => layer.author_id !== memberId);
  const stack = createUndoStack(mine?.strokes ?? []);
  const hidden = new Set();
  let saved = stack.current;
  let color = COLORS[0];
  let tool = 'pen'; // 'pen' | 'eraser'
  let current = null; // trait en cours de tracé
  let working = null; // traits restants pendant un geste de gomme

  const img = el('img', { src: url, alt: 'Photo', draggable: false });
  const canvas = el('canvas', {
    onPointerDown: (event) => {
      canvas.setPointerCapture(event.pointerId);
      if (tool === 'eraser') {
        working = stack.current;
        erase(toPoint(event));
      } else {
        current = { color, points: [toPoint(event)] };
        render();
      }
    },
    onPointerMove: (event) => {
      if (working) erase(toPoint(event));
      else if (current) {
        current.points.push(toPoint(event));
        render();
      }
    },
    onPointerUp: () => finishStroke(),
    onPointerCancel: () => finishStroke(),
  });
  const ctx = canvas.getContext('2d');

  const toPoint = (event) => {
    const rect = canvas.getBoundingClientRect();
    return [round((event.clientX - rect.left) / rect.width), round((event.clientY - rect.top) / rect.height)];
  };

  const drawStroke = ({ color: strokeColor, points }) => {
    const [first, ...rest] = points;
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = LINE_WIDTH * canvas.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(first[0] * canvas.width, first[1] * canvas.height);
    (rest.length ? rest : [first]).forEach(([x, y]) => ctx.lineTo(x * canvas.width, y * canvas.height));
    ctx.stroke();
  };

  const render = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const othersStrokes = others.filter((layer) => !hidden.has(layer.author_id)).flatMap((layer) => layer.strokes);
    [...othersStrokes, ...(working ?? stack.current), ...(current ? [current] : [])].forEach(drawStroke);
  };

  const scale = ([x, y]) => [x * canvas.width, y * canvas.height];

  // La gomme retire les traits de mon calque touchés par le pointeur.
  const erase = (point) => {
    const target = scale(point);
    const radius = ERASER_RADIUS * canvas.width;
    const touched = ({ points }) =>
      points.some((p, i) => distanceToSegment(target, scale(points[Math.max(i - 1, 0)]), scale(p)) <= radius);
    const kept = working.filter((stroke) => !touched(stroke));
    if (kept.length === working.length) return;
    working = kept;
    render();
  };

  // Fin d'un geste (tracé ou gomme) : un seul pas d'historique undo/redo.
  const finishStroke = () => {
    const result = current ? [...stack.current, current] : working;
    current = null;
    working = null;
    if (result && result !== stack.current) stack.push(result);
    refresh();
  };

  // Le canvas épouse la taille affichée de l'image (résolution écran incluse).
  new ResizeObserver(() => {
    const ratio = window.devicePixelRatio || 1;
    canvas.style.width = `${img.clientWidth}px`;
    canvas.style.height = `${img.clientHeight}px`;
    canvas.width = img.clientWidth * ratio;
    canvas.height = img.clientHeight * ratio;
    render();
  }).observe(img);

  // ── Barre d'outils ──
  const swatches = COLORS.map((swatchColor) =>
    el('button', {
      class: 'swatch',
      title: swatchColor,
      style: { background: swatchColor },
      onClick: () => {
        color = swatchColor;
        tool = 'pen';
        refresh();
      },
    }),
  );
  const eraserButton = el(
    'button',
    {
      class: 'btn',
      onClick: () => {
        tool = tool === 'eraser' ? 'pen' : 'eraser';
        refresh();
      },
    },
    'Gomme',
  );
  const undoButton = el('button', { class: 'btn', onClick: () => (stack.undo(), refresh()) }, 'Annuler');
  const redoButton = el('button', { class: 'btn', onClick: () => (stack.redo(), refresh()) }, 'Rétablir');
  const saveButton = el(
    'button',
    {
      class: 'btn',
      onClick: safe(async () => {
        await saveDrawing(photoId, stack.current);
        saved = stack.current;
        refresh();
      }),
    },
    'Enregistrer',
  );

  function refresh() {
    swatches.forEach((swatch, index) => swatch.classList.toggle('active', tool === 'pen' && COLORS[index] === color));
    eraserButton.classList.toggle('on', tool === 'eraser');
    canvas.classList.toggle('erasing', tool === 'eraser');
    undoButton.disabled = !stack.canUndo;
    redoButton.disabled = !stack.canRedo;
    saveButton.disabled = stack.current === saved;
    render();
  }

  const layerToggles = others.map((layer) =>
    el(
      'label',
      {},
      el('input', {
        type: 'checkbox',
        checked: true,
        onChange: (event) => {
          if (event.target.checked) hidden.delete(layer.author_id);
          else hidden.add(layer.author_id);
          render();
        },
      }),
      ` ${layer.author.name}`,
    ),
  );

  const stage = el('div', { class: 'stage' }, img, canvas);
  const tools = el(
    'div',
    { class: 'tools' },
    el('div', { class: 'toolbar' }, ...swatches, eraserButton, undoButton, redoButton, saveButton),
    layerToggles.length ? el('div', { class: 'layers' }, 'Calques des autres :', ...layerToggles) : null,
  );
  refresh();

  return { stage, tools, isDirty: () => stack.current !== saved };
}
