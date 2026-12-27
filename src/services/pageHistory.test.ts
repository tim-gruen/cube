import { describe, expect, it } from "bun:test";
import { PageHistory } from "./pageHistory";

type P = "solve" | "coach" | "cross";

/** A browser: a list of entries and where it stands in it. */
function site() {
  const entries: unknown[] = [null];
  let at = 0;
  const shown: P[] = [];
  const is = { busy: false, dialog: false, closing: () => {}, view: false };
  const go = (to: number) => {
    if (to < 0 || to >= entries.length) return;
    at = to;
    pages.moved(entries[at]);
  };
  const pages: PageHistory<P> = new PageHistory<P>({
    history: {
      get state() {
        return entries[at];
      },
      pushState: (s: unknown) => void (entries.splice(++at, Infinity, s)),
      replaceState: (s: unknown) => void (entries[at] = s),
      go: (by = 0) => go(at + by),
    },
    first: "solve",
    isPage: (x): x is P => x === "solve" || x === "coach" || x === "cross",
    show: (p) => void shown.push(p),
    busy: () => is.busy,
    leaveView: () => is.view && !(is.view = false),
    closeDialog: () => {
      if (!is.dialog) return false;
      is.dialog = false;
      is.closing();
      return true;
    },
  });
  return { pages, shown, is, entries, back: () => go(at - 1), forward: () => go(at + 1) };
}

describe("the browser's back button", () => {
  it("goes through the pages, back and forward", () => {
    const s = site();
    s.pages.open("coach");
    s.pages.open("cross");
    s.back();
    s.back();
    s.forward();
    expect(s.shown).toEqual(["coach", "cross", "coach", "solve", "coach"]);
  });

  it("a page opened again is no step of its own", () => {
    const s = site();
    s.pages.open("coach");
    s.pages.open("coach");
    s.back();
    expect(s.shown.at(-1)).toBe("solve");
    expect(s.entries).toHaveLength(2);
  });

  it("does nothing in the middle of a solve, and works after it", () => {
    const s = site();
    s.pages.open("coach");
    s.pages.open("solve");
    s.is.busy = true;
    s.back();
    s.back();
    expect(s.shown).toEqual(["coach", "solve"]);
    s.is.busy = false;
    s.back();
    expect(s.shown.at(-1)).toBe("coach");
  });

  it("nor forward out of a solve", () => {
    const s = site();
    s.pages.open("coach");
    s.pages.open("cross");
    s.back();
    s.back();
    s.is.busy = true;
    s.forward();
    s.is.busy = false;
    s.forward();
    expect(s.shown.slice(2)).toEqual(["coach", "solve", "coach"]);
  });

  it("closes a dialog first", () => {
    const s = site();
    s.pages.open("coach");
    s.is.dialog = true;
    s.back();
    expect(s.shown).toEqual(["coach"]);
    s.back();
    expect(s.shown.at(-1)).toBe("solve");
  });

  it("a dialog that opens another page as it closes", () => {
    const s = site();
    s.pages.open("cross");
    s.is.dialog = true;
    s.is.closing = () => s.pages.open("coach");
    s.back();
    expect(s.shown.at(-1)).toBe("coach");
    s.back();
    expect(s.shown.at(-1)).toBe("solve");
    s.forward();
    expect(s.shown.at(-1)).toBe("coach");
  });

  it("a dialog that goes to the page before as it closes", () => {
    const s = site();
    s.pages.open("coach");
    s.pages.open("cross");
    s.is.dialog = true;
    s.is.closing = () => s.pages.open("coach");
    s.back();
    s.back();
    expect(s.shown.slice(2)).toEqual(["coach", "solve"]);
  });

  it("leaves a view inside the page first; forward goes on at once", () => {
    const s = site();
    s.pages.open("coach");
    s.pages.open("cross");
    s.back();
    s.is.view = true;
    s.back();
    expect(s.shown).toEqual(["coach", "cross", "coach"]);
    s.is.view = true;
    s.forward();
    expect(s.shown.at(-1)).toBe("cross");
    s.is.view = false;
    s.back();
    s.back();
    expect(s.shown.slice(-2)).toEqual(["coach", "solve"]);
  });

  it("leaves entries alone that are not its own", () => {
    const s = site();
    s.pages.moved(null);
    s.pages.moved({ page: "gone" });
    expect(s.shown).toEqual([]);
  });
});
