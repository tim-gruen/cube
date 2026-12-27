/**
 * The header's pages: the few used every day by name, at a size that reads
 * from half a metre, everything else one click further under "More", with a
 * line each on what it is for. While one of those is open, the button carries
 * its name.
 */

import { type ReactNode, useEffect, useRef } from "react";
import { ChevronDown } from "lucide-react";
import { HeaderMenu } from "./HeaderMenu";

export interface NavItem<T extends string> {
  id: T;
  label: string;
  /** What it is for, in one short line (menus). */
  hint?: string;
}

export const headerButton = (on: boolean) =>
  `inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-[18px] font-semibold sm:px-4 ${
    on ? "bg-white/10 text-white" : "text-gray-400 hover:bg-white/5 hover:text-white"
  }`;

export function MenuItem({ label, hint, current = false, onClick }: { label: ReactNode; hint?: string; current?: boolean; onClick: () => void }) {
  return (
    <button
      role="menuitem"
      aria-current={current ? "page" : undefined}
      onClick={onClick}
      className={`block w-full rounded-lg px-3 py-2 text-left ${current ? "bg-white/10" : "hover:bg-white/5"}`}
    >
      <span className="block text-[18px] font-semibold leading-snug text-gray-100">{label}</span>
      {hint && <span className="block text-[15px] leading-snug text-gray-400">{hint}</span>}
    </button>
  );
}

export function NavBar<T extends string>({ main, more, tab, onSelect }: { main: readonly NavItem<T>[]; more: readonly NavItem<T>[]; tab: T; onSelect: (t: T) => void }) {
  const inMore = more.find((i) => i.id === tab);
  // On a phone the row is wider than the screen: a page opened from elsewhere (the coach) has its name in sight.
  const row = useRef<HTMLElement>(null);
  const at = main.findIndex((i) => i.id === tab);
  useEffect(() => {
    if (at < 0 && !inMore) return;
    const all = row.current?.children;
    all?.[at < 0 ? all.length - 1 : at]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [at, inMore]);
  return (
    <nav ref={row} aria-label="Pages" className="flex w-max items-center gap-0.5 sm:gap-1">
      {main.map((i) => (
        <button key={i.id} onClick={() => onSelect(i.id)} aria-current={tab === i.id ? "page" : undefined} className={headerButton(tab === i.id)}>
          {i.label}
        </button>
      ))}
      <HeaderMenu
        className={headerButton(!!inMore)}
        panelClassName="w-96 p-1.5"
        label={
          <>
            {inMore?.label ?? "More"}
            <ChevronDown size={18} aria-hidden className="opacity-70" />
          </>
        }
      >
        {(close) =>
          more.map((i) => (
            <MenuItem
              key={i.id}
              label={i.label}
              hint={i.hint}
              current={i.id === tab}
              onClick={() => {
                onSelect(i.id);
                close();
              }}
            />
          ))
        }
      </HeaderMenu>
    </nav>
  );
}
