/**
 * The devices of a page's own header row. The cube is in the app's header on
 * every page (CubeStatus), so what is left here is the separate Bluetooth
 * timer, and the cube where a dialog covers the header (`cubeHere`).
 */

import { Bluetooth, Timer } from "lucide-react";
import type { DeviceConnection } from "../types/hardware";
import { Battery, DISCONNECT } from "./CubeStatus";
import { HeaderMenu } from "./HeaderMenu";

interface ConnectionPanelProps {
  cube: DeviceConnection;
  onConnectCube: () => void;
  onDisconnectCube: () => void;
  /** Show the cube as well: this is on top of the app's header. */
  cubeHere?: boolean;

  /** Omit entirely on pages that don't use a separate BT timer. */
  timer?: DeviceConnection;
  onConnectTimer?: () => void;
  onDisconnectTimer?: () => void;
}

const button = "inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-[15px] font-medium text-gray-400 hover:bg-white/[0.06] hover:text-white";

function Device({ connection, name, onConnect, onDisconnect }: { connection: DeviceConnection; name: "cube" | "timer"; onConnect: () => void; onDisconnect: () => void }) {
  const icon = name === "cube" ? <Bluetooth size={18} aria-hidden /> : <Timer size={18} aria-hidden />;
  if (!connection.connected) {
    return (
      <button onClick={onConnect} className={button}>
        {icon} Connect {name}
      </button>
    );
  }
  return (
    <HeaderMenu
      kind="dialog"
      className={button}
      panelClassName="w-64 p-4"
      label={
        <>
          {icon}
          <span className="max-w-32 truncate">{connection.deviceName ?? name}</span>
          {connection.battery !== null && <Battery level={connection.battery} />}
        </>
      }
    >
      {(close) => (
        <button
          className={DISCONNECT}
          onClick={() => {
            close();
            onDisconnect();
          }}
        >
          Disconnect the {name}
        </button>
      )}
    </HeaderMenu>
  );
}

export function ConnectionPanel({ cube, onConnectCube, onDisconnectCube, cubeHere = false, timer, onConnectTimer, onDisconnectTimer }: ConnectionPanelProps) {
  if (!cubeHere && !timer) return null;
  return (
    <div className="flex items-center gap-1">
      {cubeHere && <Device connection={cube} name="cube" onConnect={onConnectCube} onDisconnect={onDisconnectCube} />}
      {timer && onConnectTimer && onDisconnectTimer && <Device connection={timer} name="timer" onConnect={onConnectTimer} onDisconnect={onDisconnectTimer} />}
    </div>
  );
}
