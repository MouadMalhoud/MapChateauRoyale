import { el, safe } from './ui.js';
import { createUndoStack } from './undoStack.js';

const COLORS = ['#FFC20E', '#00A9A5', '#8B0A50', '#111111', '#FFFFFF', '#E5252A'];
const ERASER = 'eraser';
// Épaisseurs en fraction de la largeur de l'image. `shape` : tracé défini par deux points (départ, arrivée).
const TOOLS = {
  pen: { label: 'Crayon', width: 0.006 },
  highlighter: { label: 'Surligneur', width: 0.025, alpha: 0.35, cap: 'square' },
  line: { label: 'Ligne', width: 0.006, shape: true },
  arrow: { label: 'Flèche', width: 0.006, shape: true },
  rect: { label: 'Rectangle', width: 0.006, shape: true },
  ellipse: { label: 'Ellipse', width: 0.006, shape: true },
  text: { label: 'Texte', width: 0.002, shape: true },
  [ERASER]: { label: 'Gomme' },
};
// Texte : tailles en fraction de la largeur de l'image ; contour contrasté pour rester lisible sur les photos.
const TEXT_SIZE = 0.025;
const TEXT_MIN_WIDTH = 0.2;
const LINE_HEIGHT = 1.25;
const contrast = (color) => (['#FFC20E', '#FFFFFF'].includes(color) ? '#111111' : '#FFFFFF');
const ERASER_RADIUS = 0.015;
const ARROW_HEAD = 0.025;
const ELLIPSE_STEPS = 48;
const round = (value) => Math.round(value * 10000) / 10000;

// Un trait = { tool, color, points } ; les anciens traits sans `tool` sont des traits de crayon.
// `outline` le convertit en suite de points à relier : sert au rendu ET à la gomme.
const rectOutline = ([a, b]) => [a, [b[0], a[1]], b, [a[0], b[1]], a];
const OUTLINES = {
  rect: rectOutline,
  text: rectOutline, // aperçu de la zone pendant qu'on la trace
  ellipse: ([a, b]) =>
    Array.from({ length: ELLIPSE_STEPS + 1 }, (_, i) => {
      const angle = (i / ELLIPSE_STEPS) * 2 * Math.PI;
      return [(a[0] + b[0]) / 2 + (Math.cos(angle) * (b[0] - a[0])) / 2, (a[1] + b[1]) / 2 + (Math.sin(angle) * (b[1] - a[1])) / 2];
    }),
};
const toolOf = ({ tool = 'pen' }) => ({ name: tool, ...TOOLS[tool] });
const outline = (stroke) => (OUTLINES[toolOf(stroke).name] ?? ((points) => points))(stroke.points);
const isDegenerate = ({ points: [start, end] }) => start[0] === end[0] && start[1] === end[1];

function distanceToSegment(point, start, end) {
  const [dx, dy] = [end[0] - start[0], end[1] - start[1]];
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared
    ? Math.max(0, Math.min(1, ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / lengthSquared))
    : 0;
  return Math.hypot(point[0] - (start[0] + t * dx), point[1] - (start[1] + t * dy));
}

/**
 * Canvas de dessin à superposer à `image` (photo ou plan). Les traits sont stockés en coordonnées normalisées (0..1) :
 * un calque par personne. Si `editable`, mon calque est modifiable (`save(strokes)` l'enregistre) ; les calques des
 * autres sont affichables/masquables. Retourne le `canvas`, la `toolbar` (null si lecture seule) et `layerList`
 * (null s'il n'y a rien à masquer), à placer par l'appelant. `commit()` enregistre mon calque.
 */
export function createDrawingEditor({ image, layers, memberId, editable, save }) {
  const mine = editable ? layers.find((layer) => layer.author_id === memberId) : undefined;
  const others = layers.filter((layer) => layer !== mine);
  const stack = createUndoStack(mine?.strokes ?? []);
  const hidden = new Set();
  let saved = stack.current;
  let color = COLORS[0];
  let tool = 'pen';
  let current = null; // trait en cours de tracé
  let working = null; // traits restants pendant un geste de gomme
  let input = null; // saisie de texte ouverte : { node, stroke }

  const handlers = {
    onPointerDown: (event) => {
      // Empêche le navigateur (surtout au tactile) de retirer le focus de la zone de saisie.
      if (input || tool === 'text') event.preventDefault();
      if (input) return closeText(true); // un clic ailleurs valide
      canvas.setPointerCapture(event.pointerId);
      const point = toPoint(event);
      if (tool === ERASER) {
        working = stack.current;
        erase(point);
      } else {
        current = { tool, color, points: TOOLS[tool].shape ? [point, point] : [point] };
        render();
      }
    },
    onPointerMove: (event) => {
      const point = toPoint(event);
      if (working) return erase(point);
      if (!current) return;
      if (TOOLS[current.tool].shape) current.points[1] = point;
      else current.points.push(point);
      render();
    },
    onPointerUp: () => finishStroke(),
    onPointerCancel: () => finishStroke(),
  };
  const canvas = el('canvas', editable ? handlers : {});
  const ctx = canvas.getContext('2d');

  const toPoint = (event) => {
    const rect = canvas.getBoundingClientRect();
    return [round((event.clientX - rect.left) / rect.width), round((event.clientY - rect.top) / rect.height)];
  };
  const scale = ([x, y]) => [x * canvas.width, y * canvas.height];

  const addArrowHead = (from, to) => {
    const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
    const size = ARROW_HEAD * canvas.width;
    [-1, 1].forEach((side) => {
      ctx.moveTo(...to);
      ctx.lineTo(to[0] - size * Math.cos(angle + (side * Math.PI) / 6), to[1] - size * Math.sin(angle + (side * Math.PI) / 6));
    });
  };

  // Découpe le texte à la largeur de la zone (au dernier espace, sinon en plein mot) et mesure son encombrement.
  const layoutText = ({ text, points }) => {
    const [start, end] = points.map(scale);
    const size = TEXT_SIZE * canvas.width;
    ctx.font = `600 ${size}px system-ui, sans-serif`;
    const lines = text.split('\n').flatMap((paragraph) => {
      const wrapped = [];
      let line = '';
      for (const char of paragraph) {
        line += char;
        if (line.length === 1 || ctx.measureText(line).width <= end[0] - start[0]) continue;
        const cut = line.lastIndexOf(' ') + 1 || line.length - 1;
        wrapped.push(line.slice(0, cut));
        line = line.slice(cut);
      }
      return [...wrapped, line];
    });
    const width = Math.max(...lines.map((line) => ctx.measureText(line).width));
    return { start, size, lines, width, lineHeight: size * LINE_HEIGHT };
  };

  const drawText = (stroke) => {
    ctx.save();
    const { start, size, lines, lineHeight } = layoutText(stroke);
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.18;
    ctx.strokeStyle = contrast(stroke.color);
    ctx.fillStyle = stroke.color;
    lines.forEach((line, index) => {
      const y = start[1] + (index + 0.5) * lineHeight;
      ctx.strokeText(line, start[0], y);
      ctx.fillText(line, start[0], y);
    });
    ctx.restore();
  };

  const drawStroke = (stroke) => {
    if (stroke.text) return drawText(stroke);
    const { name, width, alpha = 1, cap = 'round' } = toolOf(stroke);
    const [first, ...rest] = outline(stroke).map(scale);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = width * canvas.width;
    ctx.lineCap = cap;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(...first);
    (rest.length ? rest : [first]).forEach((point) => ctx.lineTo(...point));
    if (name === 'arrow') addArrowHead(first, rest.at(-1));
    ctx.stroke();
    ctx.restore();
  };

  const render = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const othersStrokes = others.filter((layer) => !hidden.has(layer.author_id)).flatMap((layer) => layer.strokes);
    [...othersStrokes, ...(working ?? stack.current), ...(current ? [current] : [])].forEach(drawStroke);
  };

  // La gomme retire les traits de mon calque touchés par le pointeur.
  const erase = (point) => {
    const target = scale(point);
    const radius = ERASER_RADIUS * canvas.width;
    const touched = (stroke) => {
      if (stroke.text) {
        const { start, lines, width, lineHeight } = layoutText(stroke);
        const inside = (value, from, length) => value >= from - radius && value <= from + length + radius;
        return inside(target[0], start[0], width) && inside(target[1], start[1], lines.length * lineHeight);
      }
      const points = outline(stroke).map(scale);
      return points.some((p, i) => distanceToSegment(target, points[Math.max(i - 1, 0)], p) <= radius);
    };
    const kept = working.filter((stroke) => !touched(stroke));
    if (kept.length === working.length) return;
    working = kept;
    render();
  };

  // Fin d'un geste (tracé ou gomme) : un seul pas d'historique undo/redo.
  const finishStroke = () => {
    if (current?.tool === 'text') return openText(current);
    const drawn = current && !(TOOLS[current.tool].shape && isDegenerate(current)) ? [...stack.current, current] : null;
    const result = drawn ?? working;
    current = null;
    working = null;
    if (result && result !== stack.current) stack.push(result);
    refresh();
  };

  // ── Saisie de texte : un champ posé sur la zone tracée ──
  const placeText = () => {
    if (!input) return;
    const { node, stroke: { points: [a, b] } } = input;
    Object.assign(node.style, {
      left: `${a[0] * image.clientWidth}px`,
      top: `${a[1] * image.clientHeight}px`,
      width: `${(b[0] - a[0]) * image.clientWidth}px`,
      fontSize: `${TEXT_SIZE * image.clientWidth}px`,
      height: 'auto',
    });
    node.style.height = `${Math.max(node.scrollHeight, (b[1] - a[1]) * image.clientHeight)}px`;
  };

  const openText = ({ color, points: [a, b] }) => {
    current = null;
    const width = Math.max(Math.abs(b[0] - a[0]), TEXT_MIN_WIDTH);
    const left = Math.max(0, Math.min(a[0], b[0], 1 - width));
    const top = Math.max(0, Math.min(a[1], b[1], 0.95));
    const node = el('textarea', {
      class: 'text-input',
      style: { color, textShadow: `0 0 3px ${contrast(color)}` },
      onInput: () => (placeText(), refresh()),
      onBlur: () => closeText(true),
      onKeydown: (event) => event.key === 'Escape' && closeText(false),
    });
    input = { node, stroke: { tool: 'text', color, points: [[left, top], [round(left + width), Math.max(a[1], b[1])]] } };
    canvas.after(node);
    placeText();
    node.focus();
    render();
  };

  function closeText(keep) {
    if (!input) return;
    const { node, stroke } = input;
    input = null; // avant remove() : retirer le champ déclenche « blur »
    node.remove();
    const text = node.value.trimEnd();
    if (keep && text) stack.push([...stack.current, { ...stroke, text }]);
    refresh();
  }

  const isDirty = () => stack.current !== saved || Boolean(input?.node.value.trim());

  // Le canvas épouse la taille affichée de l'image (résolution écran incluse).
  new ResizeObserver(() => {
    const ratio = window.devicePixelRatio || 1;
    canvas.style.width = `${image.clientWidth}px`;
    canvas.style.height = `${image.clientHeight}px`;
    canvas.width = image.clientWidth * ratio;
    canvas.height = image.clientHeight * ratio;
    render();
    placeText();
  }).observe(image);

  // ── Barre d'outils ──
  const swatches = COLORS.map((swatchColor) =>
    el('button', {
      class: 'swatch',
      title: swatchColor,
      style: { background: swatchColor },
      onClick: () => {
        color = swatchColor;
        if (tool === ERASER) tool = 'pen';
        refresh();
      },
    }),
  );
  const toolButtons = Object.entries(TOOLS).map(([name, { label }]) => [
    name,
    el('button', { class: 'btn', onClick: () => ((tool = name), refresh()) }, label),
  ]);
  const undoButton = el('button', { class: 'btn', onClick: () => (stack.undo(), refresh()) }, 'Annuler');
  const redoButton = el('button', { class: 'btn', onClick: () => (stack.redo(), refresh()) }, 'Rétablir');
  const commit = async () => {
    closeText(true);
    await save(stack.current);
    saved = stack.current;
    refresh();
  };
  const saveButton = el('button', { class: 'btn save', onClick: safe(commit) }, '');

  function refresh() {
    swatches.forEach((swatch, index) => swatch.classList.toggle('active', tool !== ERASER && COLORS[index] === color));
    toolButtons.forEach(([name, button]) => button.classList.toggle('on', tool === name));
    canvas.classList.toggle('erasing', tool === ERASER);
    undoButton.disabled = !stack.canUndo;
    redoButton.disabled = !stack.canRedo;
    saveButton.disabled = !isDirty();
    saveButton.textContent = saveButton.disabled ? 'Dessin enregistré ✓' : 'Enregistrer le dessin';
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

  canvas.classList.toggle('readonly', !editable);
  refresh();

  return {
    canvas,
    toolbar: editable
      ? el(
          'div',
          { class: 'toolbar' },
          el('div', { class: 'tool-row' }, ...toolButtons.map(([, button]) => button)),
          el('div', { class: 'tool-row' }, ...swatches, undoButton, redoButton),
          saveButton,
        )
      : null,
    layerList: layerToggles.length ? el('div', { class: 'layers' }, editable ? 'Calques des autres :' : 'Calques :', ...layerToggles) : null,
    isDirty,
    commit,
  };
}
