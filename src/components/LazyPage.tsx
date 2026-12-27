/**
 * Pages loaded when they are first opened, and what happens when that fails.
 *
 * After a new version is put online the files of the running one are gone
 * from the server: opening a page not loaded yet then fails, which without a
 * boundary would blank the whole app. That was the reason for the update
 * notice that could not be closed. Instead: the pages used every day are
 * loaded ahead, once the hands are at rest (`loadAhead`), so they work until
 * the app is closed, and any other page says what to do.
 */

import { Component, type ComponentType, type ReactNode, createElement, lazy, useState } from "react";
import { watchBetweenAttempts } from "../services/attemptState";

/**
 * React's `lazy`, but at once when the file is there already (`load` was
 * called ahead): `lazy` waits for its promise all the same, and React then
 * holds the picture back until 300 ms after the empty one before it.
 */
export function lazyPage<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  let ready: ComponentType<P> | null = null;
  const get = () => load().then((m) => ((ready = m.default), m));
  const Later = lazy(get) as unknown as ComponentType<P>;
  function Page(props: P) {
    // the same one for as long as it is shown: another component would start over
    const [Shown] = useState<ComponentType<P>>(() => ready ?? Later);
    return createElement(Shown, props);
  }
  return Object.assign(Page, { load: get });
}

/** Loads the pages one after another between attempts, starting a moment after the first page is up. */
export function loadAhead(pages: readonly { load: () => Promise<unknown> }[]): () => void {
  const left = [...pages];
  let between = false;
  let busy = false;
  const next = () => {
    if (!between || busy || !left.length) return;
    busy = true;
    void left
      .shift()!
      .load()
      .catch(() => undefined)
      .then(() => {
        busy = false;
        setTimeout(next, 200);
      });
  };
  let stop = () => {};
  const timer = setTimeout(() => {
    stop = watchBetweenAttempts((b) => {
      between = b;
      next();
    });
  }, 4000);
  return () => {
    clearTimeout(timer);
    stop();
    left.length = 0;
  };
}

const missingFile = (err: unknown) => /imported module|module script|Loading chunk/i.test(String((err as Error)?.message ?? err));

/** `page`: opening another page is a new start. */
export class PageBoundary extends Component<{ page: string; children: ReactNode }, { error: unknown; page: string }> {
  state = { error: null as unknown, page: this.props.page };

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  static getDerivedStateFromProps(props: { page: string }, state: { page: string }) {
    return props.page === state.page ? null : { page: props.page, error: null };
  }

  render() {
    if (!this.state.error) return this.props.children;
    const old = missingFile(this.state.error);
    return (
      <main className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6">
        <p className="max-w-[48ch] text-[22px] leading-snug text-white">
          {old ? "This page did not load. Either you are offline, or a new version is out. Reload to get it." : "Something went wrong on this page. Your solves are safe. Reload to go on."}
        </p>
        <button onClick={() => location.reload()} className="mt-5 min-h-12 rounded-xl bg-gray-100 px-6 text-[18px] font-semibold text-gray-950 hover:bg-white">
          Reload
        </button>
      </main>
    );
  }
}
