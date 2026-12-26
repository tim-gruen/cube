/** Behind the gear: the settings, the check of the cube's connection, and light or dark. */

import { Settings } from "lucide-react";
import { useTheme } from "../hooks/useTheme";
import { HeaderMenu } from "./HeaderMenu";
import { MenuItem, headerButton } from "./NavBar";

export function SettingsMenu({ tab, onSelect }: { tab: string; onSelect: (t: "settings" | "debug") => void }) {
  const { theme, toggleTheme } = useTheme();
  return (
    <HeaderMenu
      title="Settings"
      className={`${headerButton(tab === "settings" || tab === "debug")} w-11 justify-center !px-0`}
      panelClassName="w-80 p-1.5"
      label={<Settings size={22} aria-hidden />}
    >
      {(close) => {
        const go = (t: "settings" | "debug") => () => {
          onSelect(t);
          close();
        };
        return (
          <>
            <MenuItem label="Settings" hint="Backup, how the cube looks, your cubes" current={tab === "settings"} onClick={go("settings")} />
            <MenuItem label="Check the cube" hint="Is it slow? Does it lose turns?" current={tab === "debug"} onClick={go("debug")} />
            <MenuItem label={theme === "dark" ? "Light colours" : "Dark colours"} onClick={toggleTheme} />
          </>
        );
      }}
    </HeaderMenu>
  );
}
