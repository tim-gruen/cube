/**
 * The cube, in the header of every page: connect it, see that it is there and
 * how full it is. Disconnecting takes two deliberate steps (open, then
 * "Disconnect"), because a stray click on it used to end the connection.
 */

import { BatteryFull, BatteryLow, BatteryMedium, Bluetooth, BluetoothOff } from "lucide-react";
import { useSmartCubeConnection } from "../hooks/useSmartCube";
import { cubeLabel } from "../services/cubeRegistry";
import { HeaderMenu } from "./HeaderMenu";

const LOW = 20;

export function Battery({ level }: { level: number }) {
  const Icon = level > 60 ? BatteryFull : level > LOW ? BatteryMedium : BatteryLow;
  return (
    <span className={`inline-flex items-center gap-1 tabular-nums ${level <= LOW ? "text-red-400" : "text-gray-300"}`} title={`Battery ${level} %`}>
      <Icon size={20} aria-hidden />
      {level}%
    </span>
  );
}

const button = "inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-[16px] font-semibold sm:px-4";
export const DISCONNECT = "min-h-11 w-full rounded-lg bg-white/[0.06] px-4 text-[16px] font-semibold text-gray-100 hover:bg-white/[0.12]";

/** `quiet`: the page has a "Connect cube" of its own, or does not need one. */
export function CubeStatus({ quiet }: { quiet: boolean }) {
  const cube = useSmartCubeConnection();
  if (!cube) return null;
  const { link, connected, battery } = cube;

  if (link === "held" || link === "lost") {
    return (
      <span role="status" className={`${button} text-[var(--insight-slow)]`}>
        <BluetoothOff size={20} aria-hidden />
        <span className="hidden sm:inline">Reconnecting</span>
      </span>
    );
  }
  if (!connected) {
    return (
      <button
        data-now="connect"
        onClick={() => void cube.connect()}
        disabled={link === "connecting"}
        className={`${button} ${quiet ? "bg-white/[0.06] text-gray-100 hover:bg-white/[0.12]" : "bg-gray-100 text-gray-950 hover:bg-white"} disabled:opacity-70`}
      >
        <Bluetooth size={20} aria-hidden />
        {link === "connecting" ? "Connecting" : <span>Connect<span className="hidden sm:inline"> cube</span></span>}
      </button>
    );
  }
  const name = (cube.cubeId && cubeLabel(cube.cubeId)) || cube.deviceName || "Cube";
  return (
    <HeaderMenu
      kind="dialog"
      title={`${name} is connected${battery === null ? "" : `, battery ${battery} %`}`}
      className={`${button} text-gray-300 hover:bg-white/5 hover:text-white`}
      panelClassName="w-72 p-4"
      label={
        <>
          <Bluetooth size={20} aria-hidden className="text-[var(--seq-done)]" />
          <span className="hidden max-w-44 truncate md:inline">{name}</span>
          {battery !== null && <Battery level={battery} />}
        </>
      }
    >
      {(close) => (
        <>
          <p className="text-[18px] font-semibold text-white [overflow-wrap:anywhere]">{name}</p>
          <p className="mb-4 mt-1 text-[15px] text-gray-300">
            Connected.{battery !== null && ` Battery ${battery} %.${battery <= LOW ? " Charge it soon." : ""}`}
          </p>
          <button
            className={DISCONNECT}
            onClick={() => {
              close();
              void cube.disconnect();
            }}
          >
            Disconnect
          </button>
        </>
      )}
    </HeaderMenu>
  );
}
