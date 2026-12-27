/**
 * The few calls to GitHub's API (api.github.com, nothing else) the copy of the
 * data needs. A save is one commit: its files are sent, then the commit, and
 * only the last call moves the branch to it. Whatever breaks before that has
 * changed nothing anybody can see.
 *
 * The token is in the Authorization header and nowhere else: an error is a
 * word of our own, never what the browser or GitHub said.
 */

export type Trouble =
  /** Wrong, revoked or expired. */
  | "token"
  /** No such repository, or the token was not given it. */
  | "repo"
  | "public"
  /** The token may not write. */
  | "write"
  | "offline"
  /** Too many requests: later. */
  | "busy"
  /** Someone else saved in the same moment, again and again. */
  | "conflict"
  /** A newer version of the site has saved for this computer: this page must not write over it. */
  | "old"
  | "other";

export class SyncError extends Error {
  constructor(
    readonly trouble: Trouble,
    /** GitHub's status, for whoever looks into it. */
    readonly status = 0
  ) {
    super(trouble);
    this.name = "SyncError";
  }
}

const API = "https://api.github.com";
/** One call; a big first save goes in several. */
const TIMEOUT_MS = 90_000;

export interface Entry {
  path: string;
  sha: string;
}
export type Change = { path: string; text: string } | { path: string; gone: true };
export interface Head {
  commit: string;
  tree: string;
  files: Entry[];
}
type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export class GitHub {
  private branch = "main";

  constructor(
    private readonly repo: string,
    private readonly token: string,
    private readonly send: Fetch = (url, init) => fetch(url, init)
  ) {}

  private async call(method: string, path: string, body?: unknown, raw = false): Promise<Response> {
    // a sign that does not belong in a header would be named in the browser's own error
    if (!/^[\w-]+$/.test(this.token)) throw new SyncError("token");
    try {
      return await this.send(`${API}/repos/${this.repo}${path}`, {
        method,
        headers: { Authorization: `Bearer ${this.token}`, Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json", ...(body !== undefined && { "Content-Type": "application/json" }) },
        ...(body !== undefined && { body: JSON.stringify(body) }),
        // GitHub lets the browser keep answers for a minute: the branch would seem to stand still
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new SyncError("offline");
    }
  }
  private fail(r: Response): never {
    if (r.status === 401) throw new SyncError("token", 401);
    if (r.status === 429 || (r.status === 403 && (r.headers.get("x-ratelimit-remaining") === "0" || r.headers.has("retry-after")))) throw new SyncError("busy", r.status);
    if (r.status === 403) throw new SyncError("write", 403);
    if (r.status === 404) throw new SyncError("repo", 404);
    if (r.status === 409) throw new SyncError("conflict", 409);
    if (r.status >= 500) throw new SyncError("busy", r.status);
    throw new SyncError("other", r.status);
  }
  private async json<T>(method: string, path: string, body?: unknown): Promise<T> {
    const r = await this.call(method, path, body);
    if (!r.ok) this.fail(r);
    try {
      return (await r.json()) as T;
    } catch {
      throw new SyncError("offline"); // broke off in the middle
    }
  }

  /** The repository is there and private. Asked before every save: it may have been made public since. */
  async open(): Promise<{ id: number }> {
    const r = await this.json<{ id: number; private: boolean; default_branch: string }>("GET", "");
    if (r.private !== true) throw new SyncError("public");
    this.branch = r.default_branch;
    return { id: r.id };
  }

  /** Whether the token may write: a file no commit knows, which GitHub throws away again. */
  async tryToWrite(): Promise<void> {
    const r = await this.call("POST", "/git/blobs", { content: "Can this token write?\n", encoding: "utf-8" });
    // 409: still empty; the first save makes its first commit
    if (r.ok || r.status === 409) return;
    // it was found a moment ago: now it is the right that is missing
    if (r.status === 404) throw new SyncError("write", 404);
    this.fail(r);
  }

  /** The newest commit with all its files; an empty repository gets its first one. */
  async head(): Promise<Head> {
    const ref = `/git/ref/heads/${encodeURIComponent(this.branch)}`;
    let r = await this.call("GET", ref);
    if (r.status === 404 || r.status === 409) {
      const text = "# Practice data of the cube trainer\n\nWritten by the site. A folder for each computer under `devices`.\n";
      const first = await this.call("PUT", "/contents/README.md", { message: "Start", content: btoa(text) });
      // 409, 422: another tab was quicker
      if (!first.ok && first.status !== 409 && first.status !== 422) this.fail(first);
      r = await this.call("GET", ref);
    }
    if (!r.ok) this.fail(r);
    const commit = ((await r.json()) as { object: { sha: string } }).object.sha;
    const { tree } = await this.json<{ tree: { sha: string } }>("GET", `/git/commits/${commit}`);
    const list = await this.json<{ tree: { path: string; type: string; sha: string }[]; truncated: boolean }>("GET", `/git/trees/${tree.sha}?recursive=1`);
    // a part of the list would look like files that are missing
    if (list.truncated) throw new SyncError("other", 200);
    return { commit, tree: tree.sha, files: list.tree.filter((e) => e.type === "blob").map(({ path, sha }) => ({ path, sha })) };
  }

  async read(sha: string): Promise<string> {
    const r = await this.call("GET", `/git/blobs/${sha}`, undefined, true);
    if (!r.ok) this.fail(r);
    try {
      return await r.text();
    } catch {
      throw new SyncError("offline");
    }
  }

  /** One commit on top of `on`. Null: the branch has moved on meanwhile, and nothing has changed. */
  async commit(on: Pick<Head, "commit" | "tree">, changes: readonly Change[], message: string): Promise<Pick<Head, "commit" | "tree"> | null> {
    const tree = await this.json<{ sha: string }>("POST", "/git/trees", {
      base_tree: on.tree,
      tree: changes.map((c) => ({ path: c.path, mode: "100644", type: "blob", ...("gone" in c ? { sha: null } : { content: c.text }) })),
    });
    const commit = await this.json<{ sha: string }>("POST", "/git/commits", { message, tree: tree.sha, parents: [on.commit] });
    const r = await this.call("PATCH", `/git/refs/heads/${encodeURIComponent(this.branch)}`, { sha: commit.sha, force: false });
    if (r.status === 409 || r.status === 422) return null;
    if (!r.ok) this.fail(r);
    return { commit: commit.sha, tree: tree.sha };
  }
}
