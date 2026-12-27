/**
 * A headless browser that is already on the machine, driven over its DevTools
 * protocol, and the site as a production build with the test hooks of
 * useSmartCube left in. No package needed: Bun has fetch, a server and WebSocket.
 */
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "../..");

function findBrowser(): string {
  const given = process.env.BROWSER_PATH;
  if (given) return given;
  const local = process.env.LOCALAPPDATA ?? "";
  const playwright = [join(local, "ms-playwright"), join(homedir(), ".cache/ms-playwright"), join(homedir(), "Library/Caches/ms-playwright")]
    .filter((d) => existsSync(d))
    .flatMap((d) => readdirSync(d).filter((x) => /^chromium-\d+$/.test(x)).map((x) => join(d, x)))
    .flatMap((d) => ["chrome-win64/chrome.exe", "chrome-win/chrome.exe", "chrome-linux64/chrome", "chrome-linux/chrome", "chrome-mac/Chromium.app/Contents/MacOS/Chromium"].map((x) => join(d, x)));
  const all = [
    ...playwright,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ];
  const hit = all.find((p) => existsSync(p));
  if (!hit) throw new Error("No Chrome, Edge or Chromium found. Say where it is: BROWSER_PATH=…");
  return hit;
}

/** Builds the site into a folder of its own; `import.meta.env.DEV` is true in it, so the page has __nactSimulateMove and the others. */
export async function buildSite(): Promise<string> {
  const { build } = await import("vite");
  const outDir = mkdtempSync(join(tmpdir(), "cube-speed-site-"));
  await build({ root: ROOT, logLevel: "error", define: { "import.meta.env.DEV": "true" }, build: { outDir, emptyOutDir: true, minify: false, chunkSizeWarningLimit: 9999 } });
  return outDir;
}

/** Serves the build. `extra`: other paths, answered by a function; "/empty" is a page without the app, to fill the storage from. */
export function serve(dir: string, extra: Record<string, () => string>) {
  return Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(req) {
      const path = decodeURIComponent(new URL(req.url).pathname);
      if (path === "/favicon.ico") return new Response(null, { status: 204 });
      if (path === "/empty") return new Response("<!doctype html><title>empty</title>", { headers: { "content-type": "text/html" } });
      if (extra[path]) return new Response(extra[path](), { headers: { "content-type": "application/json" } });
      const file = Bun.file(join(dir, path === "/" ? "index.html" : path));
      return (await file.exists()) ? new Response(file) : new Response("not found", { status: 404 });
    },
  });
}

type Json = Record<string, any>;

export interface Page {
  send: (method: string, params?: Json) => Promise<any>;
  /** Runs a function in the page and gives back what it returns (awaited). */
  run: <R, A extends unknown[]>(fn: (...args: A) => R, ...args: A) => Promise<Awaited<R>>;
  goto: (url: string) => Promise<void>;
  wait: (fn: () => unknown, what: string, ms?: number) => Promise<void>;
  /** Presses the first visible button, link or tab with this text (or aria-label). A real press: it unlocks sound too. */
  press: (text: string | RegExp, must?: boolean) => Promise<boolean>;
  shot: (file: string) => Promise<void>;
  resize: (width: number, height: number) => Promise<void>;
  metrics: () => Promise<Record<string, number>>;
  /** Console errors, warnings and exceptions so far. */
  problems: string[];
  close: () => void;
}

export async function openBrowser(options: { headed?: boolean; software?: boolean } = {}): Promise<Page> {
  const profile = mkdtempSync(join(tmpdir(), "cube-speed-profile-"));
  const child = Bun.spawn(
    [
      findBrowser(),
      ...(options.headed ? [] : ["--headless=new"]),
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
      "--autoplay-policy=no-user-gesture-required",
      // Windows would put a window nobody sees on the slow cores
      "--disable-features=UseEcoQoSForBackgroundProcess,CalculateNativeWinOcclusion",
      "--mute-audio",
      "--enable-precise-memory-info",
      "--window-size=1366,768",
      ...(options.software ? ["--disable-gpu"] : ["--enable-gpu", "--ignore-gpu-blocklist"]),
      "about:blank",
    ],
    { stdout: "ignore", stderr: "ignore" }
  );
  // also when the script fails or is stopped: a browser left behind goes on using the graphics card
  process.on("exit", () => child.kill());
  const portFile = join(profile, "DevToolsActivePort");
  for (let i = 0; !existsSync(portFile); i++) {
    if (i > 600) throw new Error("The browser did not start");
    await Bun.sleep(100);
  }
  await Bun.sleep(200);
  const port = readFileSync(portFile, "utf8").split("\n")[0].trim();
  const targets = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as Json[];
  const ws = new WebSocket(targets.find((t) => t.type === "page")!.webSocketDebuggerUrl);
  await new Promise((ok, no) => ((ws.onopen = ok), (ws.onerror = no)));

  let id = 0;
  const open = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>();
  const problems: string[] = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data)) as Json;
    if (m.id) {
      const p = open.get(m.id);
      open.delete(m.id);
      if (m.error) p?.no(new Error(m.error.message));
      else p?.ok(m.result);
    } else if (m.method === "Runtime.exceptionThrown") problems.push(`exception: ${m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text}`);
    else if (m.method === "Runtime.consoleAPICalled" && (m.params.type === "error" || m.params.type === "warning")) problems.push(`${m.params.type}: ${m.params.args.map((a: Json) => a.value ?? a.description).join(" ")}`);
    else if (m.method === "Log.entryAdded" && m.params.entry.level === "error") problems.push(`log: ${m.params.entry.text} ${m.params.entry.url ?? ""}`);
    else if (m.method === "Page.javascriptDialogOpening") void send("Page.handleJavaScriptDialog", { accept: true });
  };
  const send = (method: string, params: Json = {}) =>
    new Promise<any>((ok, no) => {
      open.set(++id, { ok, no });
      ws.send(JSON.stringify({ id, method, params }));
    });
  for (const d of ["Page", "Runtime", "Log", "Performance"]) await send(`${d}.enable`);

  const evaluate = async (expression: string) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  const run: Page["run"] = (fn, ...args) => evaluate(`(${fn.toString()})(...${JSON.stringify(args)})`);
  const wait: Page["wait"] = async (fn, what, ms = 90_000) => {
    const until = performance.now() + ms;
    while (!(await run(fn))) {
      if (performance.now() > until) throw new Error(`Waited ${ms / 1000} s for ${what}`);
      await Bun.sleep(50);
    }
  };
  const press: Page["press"] = async (text, must = true) => {
    const at = await run(
      (source, isRegex) => {
        const fits = (s: string | null) => (isRegex ? new RegExp(source).test((s ?? "").trim()) : (s ?? "").trim() === source);
        const el = [...document.querySelectorAll<HTMLElement>("button, a, [role=menuitem], [role=menuitemcheckbox], summary, label")].find((b) => (fits(b.textContent) || fits(b.getAttribute("aria-label"))) && b.getClientRects().length > 0 && getComputedStyle(b).visibility !== "hidden");
        if (!el) return null;
        el.scrollIntoView({ block: "center" });
        const r = el.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      },
      typeof text === "string" ? text : text.source,
      typeof text !== "string"
    );
    if (!at) {
      if (must) throw new Error(`No button "${text}"`);
      return false;
    }
    for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1 });
    return true;
  };

  return {
    send,
    run,
    wait,
    press,
    problems,
    async goto(url) {
      await send("Page.navigate", { url });
      await wait(() => document.readyState === "complete", `${url} to load`);
    },
    async shot(file) {
      const { data } = await send("Page.captureScreenshot", { format: "png" });
      await Bun.write(file, Buffer.from(data, "base64"));
    },
    resize: (width, height) => send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }),
    async metrics() {
      const { metrics } = await send("Performance.getMetrics");
      return Object.fromEntries((metrics as { name: string; value: number }[]).map((m) => [m.name, m.value]));
    },
    close() {
      ws.close();
      child.kill();
      void child.exited.then(() => {
        try {
          rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
        } catch {
          // still held by the browser: the system clears its temporary folder
        }
      });
    },
  };
}
