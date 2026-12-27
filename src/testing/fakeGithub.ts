/**
 * GitHub's API as far as the copy of the data uses it (services/githubSync/api),
 * in memory: files, trees and commits with git's own names for the files, a
 * branch that only moves forward. Nothing here ever reaches the network.
 *
 * `before` sees each request first: it can answer in GitHub's place, throw (the
 * line is dead), or let something else happen in that moment.
 */

import { gitSha } from "../logic/githubSync/files";

export interface FakeRequest {
  method: string;
  /** Behind /repos/<owner>/<name> */
  path: string;
  body: Record<string, unknown>;
  headers: Record<string, string>;
}
type Files = ReadonlyMap<string, string>;
interface Commit {
  tree: string;
  parents: string[];
  message: string;
}

export class FakeGitHub {
  readonly blobs = new Map<string, string>();
  readonly trees = new Map<string, Files>();
  readonly commits = new Map<string, Commit>();
  branch: string | null = null;
  id = 77;
  private = true;
  canWrite = true;
  log: FakeRequest[] = [];
  before: (r: FakeRequest) => Response | undefined | Promise<Response | undefined> = () => undefined;
  /** It has been done; throwing now loses the answer. */
  after: (r: FakeRequest) => undefined | Promise<undefined> = () => undefined;
  private n = 0;

  constructor(
    readonly repo = "someone/practice",
    readonly token = "github_pat_right"
  ) {}

  /** The files of the newest commit. */
  files(): Map<string, string> {
    if (!this.branch) return new Map();
    return new Map([...this.trees.get(this.commits.get(this.branch)!.tree)!].map(([p, sha]) => [p, this.blobs.get(sha)!]));
  }
  /** Oldest first. */
  history(): Commit[] {
    const out: Commit[] = [];
    for (let c = this.branch; c; c = this.commits.get(c)!.parents[0] ?? null) out.unshift(this.commits.get(c)!);
    return out;
  }
  /** A commit made on the website, or by somebody else. null: the file is deleted. */
  async put(path: string, text: string | null): Promise<void> {
    const files = new Map(this.branch ? this.trees.get(this.commits.get(this.branch)!.tree)! : []);
    if (text === null) files.delete(path);
    else files.set(path, await this.blob(text));
    this.branch = this.commit(this.tree(files), this.branch ? [this.branch] : [], "by hand");
  }
  private async blob(text: string): Promise<string> {
    const sha = await gitSha(text);
    this.blobs.set(sha, text);
    return sha;
  }
  private name(kind: string): string {
    return `${kind}${String(++this.n).padStart(39, "0")}`;
  }
  private tree(files: Files): string {
    const sha = this.name("7");
    this.trees.set(sha, files);
    return sha;
  }
  private commit(tree: string, parents: string[], message: string): string {
    const sha = this.name("c");
    this.commits.set(sha, { tree, parents, message });
    return sha;
  }

  fetch = async (url: string, init: RequestInit = {}): Promise<Response> => {
    const at = new URL(url);
    if (at.origin !== "https://api.github.com") throw new Error(`a request to ${at.origin}`);
    if (at.href.includes(this.token)) throw new Error("the token is in the address");
    const headers = Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]));
    const r: FakeRequest = {
      method: init.method ?? "GET",
      path: (at.pathname + at.search).replace(`/repos/${this.repo}`, ""),
      body: init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {},
      headers,
    };
    this.log.push(r);
    const other = await this.before(r);
    if (other) return other;
    const answer = await this.answer(r, at.pathname.startsWith(`/repos/${this.repo}`));
    await this.after(r);
    return answer;
  };

  private async answer({ method, path, body, headers }: FakeRequest, ours: boolean): Promise<Response> {
    const json = (status: number, v: unknown) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
    const no = (status: number, message: string) => json(status, { message });
    if (headers.authorization !== `Bearer ${this.token}`) return no(401, "Bad credentials");
    if (!ours) return no(404, "Not Found");
    if (method === "GET" && path === "") return json(200, { id: this.id, private: this.private, default_branch: "main", permissions: { push: true } });
    if (method !== "GET" && !this.canWrite) return no(403, "Resource not accessible by personal access token");
    if (method === "PUT" && path === "/contents/README.md") {
      if (this.branch) return no(422, "sha wasn't supplied");
      await this.put("README.md", atob(String(body.content)));
      return json(201, {});
    }
    if (!this.branch) return no(409, "Git Repository is empty.");
    const last = path.split("/").pop()!.split("?")[0];
    if (method === "POST" && path === "/git/blobs") return json(201, { sha: await this.blob(String(body.content)) });
    if (method === "GET" && path === "/git/ref/heads/main") return json(200, { object: { sha: this.branch } });
    if (method === "GET" && path.startsWith("/git/commits/")) return this.commits.has(last) ? json(200, { tree: { sha: this.commits.get(last)!.tree } }) : no(404, "Not Found");
    if (method === "GET" && path.startsWith("/git/trees/")) {
      const t = this.trees.get(last);
      return t ? json(200, { truncated: false, tree: [...t].map(([p, sha]) => ({ path: p, type: "blob", sha })) }) : no(404, "Not Found");
    }
    if (method === "GET" && path.startsWith("/git/blobs/")) return this.blobs.has(last) ? new Response(this.blobs.get(last)) : no(404, "Not Found");
    if (method === "POST" && path === "/git/trees") {
      const files = new Map(this.trees.get(String(body.base_tree)));
      for (const e of body.tree as { path: string; sha?: null; content?: string }[]) {
        if (e.sha === null) {
          if (!files.delete(e.path)) return no(422, "GitRPC::BadObjectState");
        } else files.set(e.path, await this.blob(e.content!));
      }
      return json(201, { sha: this.tree(files) });
    }
    if (method === "POST" && path === "/git/commits") return json(201, { sha: this.commit(String(body.tree), body.parents as string[], String(body.message)) });
    if (method === "PATCH" && path === "/git/refs/heads/main") {
      if (this.commits.get(String(body.sha))?.parents[0] !== this.branch) return no(422, "Update is not a fast forward");
      this.branch = String(body.sha);
      return json(200, {});
    }
    return no(404, `not faked: ${method} ${path}`);
  }
}
