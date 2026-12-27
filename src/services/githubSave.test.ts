/** The tests are in githubSave.alone.ts: they start the app's one database and stop the clock, which every other test shares, so they run in a process of their own. */
import { expect, it } from "bun:test";
import { join } from "node:path";

it("when the copy to GitHub is made (githubSave.alone.ts)", async () => {
  const p = Bun.spawn([process.execPath, "test", "./src/services/githubSave.alone.ts"], { cwd: join(import.meta.dir, "../.."), stdout: "ignore", stderr: "pipe" });
  const said = await new Response(p.stderr).text();
  expect(await p.exited, said).toBe(0);
  expect(said).toContain("6 pass");
}, 60_000);
