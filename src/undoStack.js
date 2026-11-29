/** Pile undo/redo d'états immuables. */
export function createUndoStack(initial) {
  const states = [initial];
  let index = 0;

  return {
    get current() {
      return states[index];
    },
    get canUndo() {
      return index > 0;
    },
    get canRedo() {
      return index < states.length - 1;
    },
    push(state) {
      states.splice(index + 1);
      states.push(state);
      index += 1;
    },
    undo() {
      if (index > 0) index -= 1;
    },
    redo() {
      if (index < states.length - 1) index += 1;
    },
  };
}
