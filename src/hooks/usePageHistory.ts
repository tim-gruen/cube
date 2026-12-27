/** The page shown, with the browser's back and forward buttons (services/pageHistory). */

import { useCallback, useEffect, useRef, useState } from "react";
import { attemptGoingOn } from "../services/attemptState";
import { PageHistory } from "../services/pageHistory";

/** Whatever lies over the page has `data-dialog` and closes with Escape (or asks first, with something unsaved in it). */
function closeDialog(): boolean {
  const open = [...document.querySelectorAll<HTMLElement>("[data-dialog]")].at(-1);
  if (!open) return false;
  (open.contains(document.activeElement) ? document.activeElement! : open).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  return true;
}

export function usePageHistory<T extends string>(first: T, isPage: (name: unknown) => name is T, onShow: (page: T) => void): [T, (page: T) => void] {
  const [page, setPage] = useState(first);
  const pages = useRef<PageHistory<T> | null>(null);
  const begin = useRef({ first, isPage, onShow });
  useEffect(() => {
    const { first, isPage, onShow } = begin.current;
    const mine = new PageHistory<T>({
      history: window.history,
      first,
      isPage,
      show: (p) => {
        onShow(p);
        setPage(p);
      },
      busy: () => attemptGoingOn(performance.now()),
      closeDialog,
    });
    pages.current = mine;
    const moved = (e: PopStateEvent) => mine.moved(e.state);
    // Before the first page there is another site: the browser asks, as there is no staying here without it.
    const leaving = (e: BeforeUnloadEvent) => {
      if (attemptGoingOn(performance.now())) e.preventDefault();
    };
    window.addEventListener("popstate", moved);
    window.addEventListener("beforeunload", leaving);
    return () => {
      window.removeEventListener("popstate", moved);
      window.removeEventListener("beforeunload", leaving);
    };
  }, []);
  return [page, useCallback((p: T) => pages.current?.open(p), [])];
}
