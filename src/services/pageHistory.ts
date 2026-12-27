/**
 * The browser's back button goes to the page before, without loading the site
 * again: the cube stays connected (a reload drops it). Every page opened is an
 * entry of the browser's history that carries its name; the address stays.
 *
 * Not in the middle of an attempt, and not out of a dialog: an accidental
 * press (a thumb button of the mouse, a swipe on a phone) must not cost a
 * solve, and with a dialog open it means the dialog.
 */

export interface PageHistoryParts<T extends string> {
  history: Pick<History, "state" | "pushState" | "replaceState" | "forward">;
  first: T;
  isPage: (name: unknown) => name is T;
  /** Shows a page. */
  show: (page: T) => void;
  /** An attempt is going on. */
  busy: () => boolean;
  /** Closes the dialog on top; false: there is none. */
  closeDialog: () => boolean;
}

export class PageHistory<T extends string> {
  private page: T;
  constructor(private readonly parts: PageHistoryParts<T>) {
    this.page = parts.first;
    // also after a reload, which begins at the first page: what lies before it stays reachable
    parts.history.replaceState({ page: this.page }, "");
  }

  open(page: T): void {
    if (page !== this.page) this.parts.history.pushState({ page }, "");
    this.page = page;
    this.parts.show(page);
  }

  /** The browser went back or forward (`popstate`). */
  moved(state: unknown): void {
    const { history, isPage, show, busy, closeDialog } = this.parts;
    const page = (state as { page?: unknown } | null)?.page;
    // a link within the page, or an entry of an older version
    if (!isPage(page) || page === this.page) return;
    // To where it was, instead of a new entry: the browser jumps over entries made without a press.
    if (busy() || closeDialog()) return history.forward();
    this.page = page;
    show(page);
  }
}
