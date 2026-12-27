/**
 * Keeps a setting or a small list in the browser, and goes on when the browser
 * has no room left (or allows none): what was pressed then holds until the page
 * is closed. `localStorage.setItem` throws in that case, and a throw while
 * drawing takes the whole page down.
 */
export function keep(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (err) {
    console.error(`Not kept, no room in the browser: ${key}`, err);
    return false;
  }
}
