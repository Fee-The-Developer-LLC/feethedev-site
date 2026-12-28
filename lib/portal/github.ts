/**
 * The few GitHub calls the site editor makes, for one repository at a time.
 *
 * The token is the Worker secret PORTAL_SITE_EDITOR_GITHUB_TOKEN: a
 * fine-grained token for client site repositories only, with Contents and
 * Pull requests set to read and write. It is never logged or sent to a
 * browser. `fetcher` is passed in so the calls can be checked without GitHub.
 *
 * Paths: `repo` is owner/name and every path is checked by
 * lib/portal/site-editor.ts before it reaches here.
 */

const API = 'https://api.github.com';

export class GitHubError extends Error {
  /** The HTTP status, or 0 when GitHub could not be reached. */
  readonly status: number;
  /** True when GitHub refused because too many calls were made. */
  readonly rateLimited: boolean;

  constructor(status: number, what: string, rateLimited = false) {
    super(
      `GitHub ${what} failed (${status}${rateLimited ? ', rate limit' : ''})`,
    );
    this.name = 'GitHubError';
    this.status = status;
    this.rateLimited = rateLimited;
  }
}

export type GitHubFile = {
  name: string;
  path: string;
  /** The git blob id of its content. */
  sha: string;
  size: number;
  type: string;
};

export type GitHubPull = {
  number: number;
  state: string;
  merged: boolean;
  mergeCommitSha: string | null;
  headRef: string;
  headSha: string;
  headRepo: string | null;
  baseRef: string;
  /** False when it conflicts with its target; null while GitHub works it out. */
  mergeable: boolean | null;
};

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let at = 0; at < bytes.length; at += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(binary);
}

export function fromBase64(text: string): Uint8Array {
  const binary = atob(text.replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let at = 0; at < binary.length; at += 1) {
    bytes[at] = binary.charCodeAt(at);
  }
  return bytes;
}

/** The git blob id of some bytes, as GitHub lists it for a file. */
export async function blobSha(bytes: Uint8Array): Promise<string> {
  const header = new TextEncoder().encode(`blob ${bytes.length}\0`);
  const whole = new Uint8Array(header.length + bytes.length);
  whole.set(header);
  whole.set(bytes, header.length);
  const digest = await crypto.subtle.digest('SHA-1', whole);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

const segments = (path: string) =>
  path.split('/').map(encodeURIComponent).join('/');

type Json = Record<string, unknown>;

export type GitHub = ReturnType<typeof gitHub>;

export function gitHub(token: string, fetcher: typeof fetch = fetch) {
  async function call<T>(
    what: string,
    method: string,
    path: string,
    body?: Json,
  ): Promise<T> {
    let response: Response;
    try {
      response = await fetcher(`${API}${path}`, {
        method,
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'client-portal-site-editor',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new GitHubError(0, what);
    }
    if (!response.ok) {
      // The body can echo the request, so it is dropped unread.
      await response.body?.cancel().catch(() => undefined);
      const limited =
        response.status === 429 ||
        (response.status === 403 &&
          (response.headers.get('x-ratelimit-remaining') === '0' ||
            response.headers.has('retry-after')));
      throw new GitHubError(response.status, what, limited);
    }
    if (response.status === 204) return undefined as T;
    try {
      return (await response.json()) as T;
    } catch {
      // The parser's own error repeats the start of the body, so it is not
      // passed on.
      throw new GitHubError(response.status, what);
    }
  }

  const base = (repo: string) => `/repos/${repo}`;

  const pull = (raw: Json): GitHubPull => {
    const head = (raw.head ?? {}) as Json;
    const headRepo = (head.repo ?? null) as Json | null;
    return {
      number: Number(raw.number),
      state: String(raw.state),
      merged: raw.merged === true,
      mergeCommitSha:
        typeof raw.merge_commit_sha === 'string' ? raw.merge_commit_sha : null,
      headRef: String(head.ref),
      headSha: String(head.sha),
      headRepo:
        typeof headRepo?.full_name === 'string' ? headRepo.full_name : null,
      baseRef: String(((raw.base ?? {}) as Json).ref),
      mergeable: typeof raw.mergeable === 'boolean' ? raw.mergeable : null,
    };
  };

  return {
    /** Whether the repository can be seen, and what it is. */
    async repo(repo: string) {
      const raw = await call<Json>('repository read', 'GET', base(repo));
      return {
        fullName: String(raw.full_name),
        isPrivate: raw.private === true,
        defaultBranch: String(raw.default_branch),
        archived: raw.archived === true,
        /** False only when GitHub says squash merging is switched off. */
        squashAllowed: raw.allow_squash_merge !== false,
      };
    },

    /** The commit a branch points at. */
    async branchHead(repo: string, branch: string): Promise<string> {
      const raw = await call<{ object: { sha: string } }>(
        'branch read',
        'GET',
        `${base(repo)}/git/ref/heads/${segments(branch)}`,
      );
      return raw.object.sha;
    },

    /** The tree of a commit. */
    async commitTree(repo: string, sha: string): Promise<string> {
      const raw = await call<{ tree: { sha: string } }>(
        'commit read',
        'GET',
        `${base(repo)}/git/commits/${sha}`,
      );
      return raw.tree.sha;
    },

    /** One file's bytes at a commit. */
    async readFile(
      repo: string,
      path: string,
      ref: string,
    ): Promise<{ sha: string; bytes: Uint8Array }> {
      const raw = await call<Json>(
        'file read',
        'GET',
        `${base(repo)}/contents/${segments(path)}?ref=${encodeURIComponent(ref)}`,
      );
      if (Array.isArray(raw) || raw.type !== 'file') {
        throw new GitHubError(422, 'file read');
      }
      const sha = String(raw.sha);
      if (raw.encoding === 'base64' && typeof raw.content === 'string') {
        return { sha, bytes: fromBase64(raw.content) };
      }
      // Larger files come without their content; the blob has it.
      const blob = await call<{ content: string }>(
        'file read',
        'GET',
        `${base(repo)}/git/blobs/${sha}`,
      );
      return { sha, bytes: fromBase64(blob.content) };
    },

    /** The files in one folder at a commit. */
    async listFolder(
      repo: string,
      path: string,
      ref: string,
    ): Promise<GitHubFile[]> {
      const raw = await call<unknown>(
        'folder read',
        'GET',
        `${base(repo)}/contents/${segments(path)}?ref=${encodeURIComponent(ref)}`,
      );
      if (!Array.isArray(raw)) throw new GitHubError(422, 'folder read');
      return raw.map((item: Json) => ({
        name: String(item.name),
        path: String(item.path),
        sha: String(item.sha),
        size: Number(item.size),
        type: String(item.type),
      }));
    },

    async createBlob(repo: string, bytes: Uint8Array): Promise<string> {
      const raw = await call<{ sha: string }>(
        'file save',
        'POST',
        `${base(repo)}/git/blobs`,
        { content: toBase64(bytes), encoding: 'base64' },
      );
      return raw.sha;
    },

    /** A new tree: the base tree with these files replaced. */
    async createTree(
      repo: string,
      baseTree: string,
      files: { path: string; sha: string }[],
    ): Promise<string> {
      const raw = await call<{ sha: string }>(
        'tree save',
        'POST',
        `${base(repo)}/git/trees`,
        {
          base_tree: baseTree,
          tree: files.map((file) => ({
            path: file.path,
            mode: '100644',
            type: 'blob',
            sha: file.sha,
          })),
        },
      );
      return raw.sha;
    },

    async createCommit(
      repo: string,
      message: string,
      tree: string,
      parent: string,
    ): Promise<string> {
      const raw = await call<{ sha: string }>(
        'commit save',
        'POST',
        `${base(repo)}/git/commits`,
        { message, tree, parents: [parent] },
      );
      return raw.sha;
    },

    async createBranch(repo: string, branch: string, sha: string) {
      await call<Json>('branch save', 'POST', `${base(repo)}/git/refs`, {
        ref: `refs/heads/${branch}`,
        sha,
      });
    },

    async deleteBranch(repo: string, branch: string) {
      await call<void>(
        'branch delete',
        'DELETE',
        `${base(repo)}/git/refs/heads/${segments(branch)}`,
      );
    },

    async openPull(
      repo: string,
      input: { title: string; body: string; head: string; base: string },
    ): Promise<number> {
      const raw = await call<{ number: number }>(
        'pull request open',
        'POST',
        `${base(repo)}/pulls`,
        { ...input, maintainer_can_modify: false },
      );
      return raw.number;
    },

    async getPull(repo: string, number: number): Promise<GitHubPull> {
      return pull(
        await call<Json>(
          'pull request read',
          'GET',
          `${base(repo)}/pulls/${number}`,
        ),
      );
    },

    async pullFiles(
      repo: string,
      number: number,
    ): Promise<{ filename: string; status: string }[]> {
      const raw = await call<Json[]>(
        'pull request files read',
        'GET',
        `${base(repo)}/pulls/${number}/files?per_page=100`,
      );
      return raw.map((file) => ({
        filename: String(file.filename),
        status: String(file.status),
      }));
    },

    /** Merges only if the branch still ends at `sha`. */
    async mergePull(
      repo: string,
      number: number,
      input: { sha: string; title: string },
    ): Promise<string | null> {
      const raw = await call<{ merged: boolean; sha: string }>(
        'pull request merge',
        'PUT',
        `${base(repo)}/pulls/${number}/merge`,
        {
          merge_method: 'squash',
          sha: input.sha,
          commit_title: input.title,
          // Set here so a repository setting cannot put other text in it.
          commit_message: 'Made in the client dashboard site editor.',
        },
      );
      return raw.merged ? raw.sha : null;
    },

    /** Closes it, and returns it as GitHub has it afterwards. */
    async closePull(repo: string, number: number): Promise<GitHubPull> {
      return pull(
        await call<Json>(
          'pull request close',
          'PATCH',
          `${base(repo)}/pulls/${number}`,
          { state: 'closed' },
        ),
      );
    },
  };
}
