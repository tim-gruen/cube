/**
 * Getting a lost cube back without asking the user to pick it again.
 *
 * The connection library opens every connection with the browser's device
 * picker, which needs a click. The browser itself does not: a device picked
 * once can be connected to again for as long as the page lives, and where
 * `bluetooth.getDevices` exists (Chrome, behind a flag so far) on later visits
 * as well. So this module keeps the picked device (`pickDevice`) and, for a
 * reconnection, answers the library's request with it (`withDevice`). It
 * replaces `navigator.bluetooth.requestDevice` for that one request only; the
 * place for this would be an option in cubecore.
 *
 * What a reconnection may never do: open a dialog, or forget the cube.
 */

/** Waits between the tries, then the last one again and again. */
const WAITS_MS = [300, 1000, 2000, 3000, 5000];
/** A cube not back by then has been put away. */
export const GIVE_UP_MS = 10 * 60_000;
/** On a visit without a click: only a cube that is awake right now. */
export const GREET_MS = 60_000;

export const retryWait = (tries: number): number => WAITS_MS[Math.min(tries, WAITS_MS.length - 1)];

type Request = Bluetooth["requestDevice"];

/** The next requestDevice call goes to `answer`; undone after it, or by the returned function. */
function intercept(answer: (real: Request, options: Parameters<Request>[0]) => Promise<BluetoothDevice>): () => void {
  const bt = navigator.bluetooth;
  if (!bt) return () => undefined;
  const real = bt.requestDevice;
  const mine: Request = (options) => {
    undo();
    return answer(real.bind(bt), options);
  };
  const undo = () => {
    if (bt.requestDevice === mine) bt.requestDevice = real;
  };
  bt.requestDevice = mine;
  return undo;
}

/** Runs `connect` (which opens the picker) and tells which device was picked. `picked`: to be done before it is connected to. */
export async function pickDevice<T>(connect: () => Promise<T>, picked?: () => Promise<void>): Promise<{ result: T; device: BluetoothDevice | null }> {
  let device: BluetoothDevice | null = null;
  const undo = intercept(async (real, options) => {
    device = await real(options);
    await picked?.();
    return device;
  });
  try {
    return { result: await connect(), device };
  } finally {
    undo();
  }
}

/** Runs `connect` with `device` as if it had just been picked: no picker, no click needed. */
export async function withDevice<T>(device: BluetoothDevice, connect: () => Promise<T>): Promise<T> {
  const undo = intercept(async () => device);
  try {
    return await connect();
  } finally {
    undo();
  }
}

// ─── the cube of the last visit ───

/** The browser's own id of the device, which it makes up for this site. */
const KEY = "nact_last_cube_device";

export function rememberDevice(id: string | null): void {
  try {
    if (id) localStorage.setItem(KEY, id);
    else localStorage.removeItem(KEY);
  } catch {
    // Then it has to be picked again.
  }
}

/** The cube that was connected when this page was last left, if the browser hands it out without a click. */
export async function lastDevice(): Promise<BluetoothDevice | null> {
  try {
    const id = localStorage.getItem(KEY);
    if (!id || typeof navigator.bluetooth?.getDevices !== "function") return null;
    return (await navigator.bluetooth.getDevices()).find((d) => d.id === id) ?? null;
  } catch {
    return null;
  }
}

/** What to tell the user about a failed connection; null: they closed the picker themselves. */
export function connectError(err: unknown): string | null {
  if (!("bluetooth" in navigator) || !navigator.bluetooth) return "This browser cannot reach a cube. Open this page in Chrome or Edge.";
  const { name = "", message = "" } = (err ?? {}) as { name?: string; message?: string };
  if (name === "NotFoundError" && /cancel/i.test(message)) return null;
  if (name === "NotFoundError" && /adapter/i.test(message)) return "Bluetooth is off on this computer. Turn it on, then try again.";
  if (name === "NetworkError" || /timed? ?out/i.test(message)) return "The cube did not answer. Turn it once to wake it, then try again.";
  if (/imported module/i.test(message)) return "This page is an older version. Reload it, then connect.";
  return message || "The cube did not connect. Try again.";
}
