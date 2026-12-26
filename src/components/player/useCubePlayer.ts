/**
 * A bare <cube-player> in a box: made once, with the app's look, the page's
 * theme and the drag kept clean. What it plays, and when, is the caller's —
 * nothing here ever starts it.
 *
 * Call it first in a component: the player is there for the effects after it.
 */

import { useEffect, useRef, type RefObject } from "react";
import "@wodzik/cubecore/element";
import type { CubePlayer } from "@wodzik/cubecore/element";
import { useCubeLook } from "../../hooks/useCubeLook";
import { guardDragSurface } from "../dragGuard";

const pageTheme = () => (document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark");

/** `controls`: the element's own buttons and bar (a recorded replay); else the caller brings its own. */
export function useCubePlayer({ controls = false }: { controls?: boolean } = {}): { host: RefObject<HTMLDivElement | null>; player: RefObject<CubePlayer | null> } {
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<CubePlayer | null>(null);
  const { skin } = useCubeLook();

  useEffect(() => {
    const p = document.createElement("cube-player") as CubePlayer;
    if (controls) p.setAttribute("progress", "");
    else p.setAttribute("controls", "none");
    p.setAttribute("back-view", "top-right");
    p.style.cssText = "width:100%;height:100%;min-width:0;min-height:0";
    const theme = () => {
      p.setAttribute("theme", pageTheme());
      // its controls are drawn in currentColor
      p.style.color = pageTheme() === "light" ? "#1f2937" : "#e5e7eb";
    };
    theme();
    host.current?.append(p);
    player.current = p;
    const unguard = guardDragSurface(p);
    const watcher = new MutationObserver(theme);
    watcher.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      watcher.disconnect();
      unguard();
      p.pause();
      p.remove();
      player.current = null;
    };
  }, [controls]);

  useEffect(() => {
    if (player.current) player.current.skin = skin;
  }, [skin]);

  return { host, player };
}
