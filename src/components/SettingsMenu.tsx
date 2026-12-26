/** Behind the gear: the settings, the check of the cube's connection, and light or dark. On a phone also what the app has to say (components/HeaderOffer). */

import { Settings } from "lucide-react";
import { useTheme } from "../hooks/useTheme";
import { HeaderMenu } from "./HeaderMenu";
import { OfferPanel, type OpenOffer } from "./HeaderOffer";
import { MenuItem, headerButton } from "./NavBar";

export function SettingsMenu({ tab, offer, onSelect }: { tab: string; offer: OpenOffer | null; onSelect: (t: "settings" | "debug") => void }) {
  const { theme, toggleTheme } = useTheme();
  return (
    <HeaderMenu
      title="Settings"
      className={`${headerButton(tab === "settings" || tab === "debug")} relative w-11 justify-center !px-0`}
      panelClassName="w-80 p-1.5"
      label={
        <>
          <Settings size={22} aria-hidden />
          {offer && <span aria-hidden className="absolute right-1.5 top-1.5 size-2.5 rounded-full bg-[var(--accent-bright)] md:hidden" />}
        </>
      }
    >
      {(close) => {
        const go = (t: "settings" | "debug") => () => {
          onSelect(t);
          close();
        };
        return (
          <>
            {offer && (
              <div className="mb-1.5 border-b border-white/10 px-3 pb-4 pt-2 md:hidden">
                <p className="mb-1 text-[18px] font-semibold text-gray-100">{offer.offer.label}</p>
                <OfferPanel open={offer} close={close} />
              </div>
            )}
            <MenuItem label="Settings" hint="Backup, how the cube looks, your cubes" current={tab === "settings"} onClick={go("settings")} />
            <MenuItem label="Check the cube" hint="Is it slow? Does it lose turns?" current={tab === "debug"} onClick={go("debug")} />
            <MenuItem label={theme === "dark" ? "Light colours" : "Dark colours"} onClick={toggleTheme} />
          </>
        );
      }}
    </HeaderMenu>
  );
}
