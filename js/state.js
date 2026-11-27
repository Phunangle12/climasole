/* Trạng thái dùng chung giữa các section (chế độ AIR / DRY). */
const listeners = new Set();

export const state = {
  mode: 'air',
};

export function setMode(mode, source = 'ui') {
  if (mode !== 'air' && mode !== 'dry') return;
  if (mode === state.mode) return;
  state.mode = mode;
  listeners.forEach((fn) => fn(mode, source));
}

export function onModeChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
