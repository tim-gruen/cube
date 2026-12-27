/**
 * The page stands for one block of the coach: nothing around the exercise is
 * shown then, not even the site's header (App). A page says so by showing the
 * block's line (components/practice/SessionLine), and it ends with that.
 *
 * `opened` is the block somebody pressed a button for, since the page was
 * loaded. The timer needs it: a solve belongs to a block or not, but whoever
 * opens Solve by the header wants the timer with everything on it.
 */

let shown = 0;
let openedBlock: string | null = null;
const listeners = new Set<() => void>();
const tell = () => [...listeners].forEach((fn) => fn());

export function onPractising(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export const practising = (): boolean => shown > 0;
export const opened = (): string | null => openedBlock;

/** A page with a block's line is there; the returned function: no longer. */
export function practise(): () => void {
  shown++;
  if (shown === 1) tell();
  let over = false;
  return () => {
    if (over) return;
    over = true;
    shown--;
    if (!shown) tell();
  };
}
export function setOpened(id: string | null): void {
  if (openedBlock === id) return;
  openedBlock = id;
  tell();
}
