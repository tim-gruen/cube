/**
 * The browser's back button goes to the page before, without loading the site
 * again: the cube stays connected (a reload drops it). Every page opened is an
 * entry of the browser's history that carries its name; the address stays.
 *
 * Not in the middle of an attempt, and not out of a dialog: an accidental
 * press (a thumb button of the mouse, a swipe on a phone) must not cost a
 * solve, and with a dialog open it means the dialog. A view inside a page (the
 * library, a guide) is left the same way: one step back, to its page.
 */

export interface PageHistoryParts<T extends string> {
  history: Pick<History, "state" | "pushState" | "replaceState" | "go">;
  first: T;
  isPage: (name: unknown) => name is T;
  /** Shows a page. */
  show: (page: T) => void;
  /** An attempt is going on. */
  busy: () => boolean;
  /** Closes the dialog on top; false: there is none. */
  closeDialog: () => boolean;
  /** Leaves the view inside the page that is open; false: there is none. */
  leaveView?: () => boolean;
}

export class PageHistory<T extends string> {
  private page: T;
  /** Which entry this is, to return to it from either side. */
  private at: number;
  constructor(private readonly parts: PageHistoryParts<T>) {
    this.page = parts.first;
    // also after a reload, which begins at the first page: what lies before it stays reachable
    this.at = (parts.history.state as { at?: number } | null)?.at ?? 0;
    parts.history.replaceState({ page: this.page, at: this.at }, "");
  }

  open(page: T): void {
    // the entry the browser stands on: while a dialog closes that is the one before the page shown
    const on = (this.parts.history.state as { page?: unknown } | null)?.page;
    if (page !== on) this.parts.history.pushState({ page, at: ++this.at }, "");
    this.page = page;
    this.parts.show(page);
  }

  /** The browser went back or forward (`popstate`). */
  moved(state: unknown): void {
    const { history, isPage, show, busy, closeDialog, leaveView } = this.parts;
    const { page, at } = (state ?? {}) as { page?: unknown; at?: unknown };
    // a link within the page, or an entry that is not ours; or back where it was, after a refusal
    if (!isPage(page) || typeof at !== "number" || at === this.at) return;
    // To where it was, instead of a new entry: the browser jumps over entries made without a press.
    const from = this.at;
    const was = this.page;
    this.at = at;
    if (busy() || closeDialog() || (at < from && leaveView?.())) {
      // closing it may have opened a page, from where the browser stands now
      if (this.at === at && this.page === was) history.go((this.at = from) - at);
      return;
    }
    this.page = page;
    show(page);
  }
}
