/**
 * How much of the window is left for the exercise, from its top edge down, less
 * the edge of what comes below it, which shows that there is more. As
 * `--stage` on the element, so nothing renders again for it. What stands above
 * (header, session's line, a cube to connect) may change its height.
 */

import { type RefObject, useLayoutEffect } from "react";

/** The heading of what comes next is seen in it. */
const PEEK = 52;
const LEAST = 320;

export function useStage(stage: RefObject<HTMLElement | null>, more: boolean): void {
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    let was = 0;
    const fit = () => {
      const top = el.getBoundingClientRect().top + window.scrollY;
      const height = Math.max(LEAST, Math.floor(window.innerHeight - top - (more ? PEEK : 16)));
      if (height === was) return;
      was = height;
      el.style.setProperty("--stage", `${height}px`);
    };
    fit();
    // Its own place only changes with the height of something in the page.
    const watch = new ResizeObserver(fit);
    watch.observe(document.body);
    for (let e: Element | null = el.parentElement?.firstElementChild ?? null; e && e !== el; e = e.nextElementSibling) watch.observe(e);
    window.addEventListener("resize", fit);
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [stage, more]);
}
