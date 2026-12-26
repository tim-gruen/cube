import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { connectError, pickDevice, retryWait, withDevice } from "./cubeLink";

const device = (id: string) => ({ id }) as unknown as BluetoothDevice;
let asked = 0;
const picker = async () => (asked++, device("picked"));
const bt = () => navigator.bluetooth;
/** What the connection library does: ask for a device, then use it. */
const library = async () => (await bt().requestDevice({ acceptAllDevices: true })).id;

describe("cubeLink", () => {
  beforeEach(() => {
    asked = 0;
    Object.defineProperty(navigator, "bluetooth", { configurable: true, value: { requestDevice: picker } });
  });
  afterEach(() => void delete (navigator as { bluetooth?: unknown }).bluetooth);

  it("tells which device was picked, and waits before it is used", async () => {
    const order: string[] = [];
    const r = await pickDevice(
      async () => (order.push(await library()), 7),
      async () => void order.push("waited")
    );
    expect(r).toEqual({ result: 7, device: device("picked") });
    expect(order).toEqual(["waited", "picked"]);
    expect(bt().requestDevice).toBe(picker);
  });

  it("a known device: no picker, for that one request only", async () => {
    expect(await withDevice(device("known"), library)).toBe("known");
    expect(asked).toBe(0);
    expect(await library()).toBe("picked");
  });

  it("the picker is back also when connecting fails before it asked", async () => {
    await expect(withDevice(device("known"), () => Promise.reject(new Error("x")))).rejects.toThrow("x");
    expect(bt().requestDevice).toBe(picker);
  });

  it("tries quickly at first, then every 5 s", () => {
    expect([0, 1, 4, 5, 100].map(retryWait)).toEqual([300, 1000, 5000, 5000, 5000]);
  });

  it("says what to do, and nothing when the picker was closed", () => {
    expect(connectError(new DOMException("User cancelled the requestDevice() chooser.", "NotFoundError"))).toBeNull();
    expect(connectError(new DOMException("Bluetooth adapter not available.", "NotFoundError"))).toStartWith("Bluetooth is off");
    expect(connectError(new DOMException("GATT Server is disconnected.", "NetworkError"))).toStartWith("The cube did not answer");
    expect(connectError(new Error("Failed to fetch dynamically imported module: x"))).toContain("Reload");
    delete (navigator as { bluetooth?: unknown }).bluetooth;
    expect(connectError(new TypeError("x"))).toContain("Chrome or Edge");
  });
});
