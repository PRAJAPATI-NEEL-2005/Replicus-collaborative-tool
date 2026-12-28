// Talks to GitHub from the browser. A token the user enters is sent only to GitHub, never to our server.
import { isValidFileName, languageOf, LANGUAGES, MAX_FILES } from "../shared/languages";

const API = "https://api.github.com";
const MAX_SIZE = 200000;
const TEXT_FILE = /\.(jsx?|mjs|cjs|tsx?|py|java|cpp|cc|hpp|h|c|php|html?|css|json|xml|sql|md|txt|yml)$/i;
const SKIP = /(^|\/)(node_modules|dist|build|vendor|\.git)\/|(^|\/)package-lock\.json$/;

// Understands links to a repository, folder, file or gist
export const parseGitHubLink = (link) => {
  let url;
  try {
    url = new URL(link.trim().replace(/^(?!https?:)/, "https://"));
  } catch {
    return null;
  }
  const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  if (url.hostname === "gist.github.com") {
    const id = parts.find((p) => /^[0-9a-f]{20,}$/i.test(p));
    return id ? { kind: "gist", id } : null;
  }
  if (!["github.com", "www.github.com"].includes(url.hostname) || parts.length < 2) return null;
  const [owner, repo, kind, branch, ...path] = parts;
  return {
    kind: "repo", owner, repo: repo.replace(/\.git$/, ""),
    branch: ["tree", "blob"].includes(kind) ? branch : undefined,
    path: path.join("/"), isFile: kind === "blob",
  };
};

const call = async (path, { token, method = "GET", body } = {}) => {
  let res;
  try {
    res = await fetch(API + path, {
      method,
      headers: { Accept: "application/vnd.github+json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error("Can't reach GitHub. Check your connection and try again.");
  }
  if (res.ok) return res.json();
  const limited = res.status === 429 || (res.status === 403 && res.headers.get("x-ratelimit-remaining") === "0");
  const problem = {
    401: "GitHub didn't accept this token.",
    403: "This token isn't allowed to do that. Check its permissions.",
    404: token ? "Not found, or this token can't access it." : "Not found. Only public repositories can be imported.",
    409: "This repository is empty. Add a first commit on GitHub, then try again.",
    422: "GitHub refused this. The branch may have changed; try again.",
  }[res.status];
  throw Object.assign(new Error(limited ? "GitHub's limit was reached. Try again in an hour." : problem || "GitHub returned an error. Try again."), { status: res.status });
};

const pathOf = (path) => path.split("/").map(encodeURIComponent).join("/");

export const importFiles = async (link) => {
  const target = parseGitHubLink(link);
  if (!target) throw new Error("Paste a link to a GitHub repository, folder, file or gist.");

  if (target.kind === "gist") {
    const gist = await call(`/gists/${target.id}`);
    const files = Object.values(gist.files).filter((f) => isValidFileName(f.filename) && !f.truncated && f.size <= MAX_SIZE);
    if (!files.length) throw new Error("This gist has no files that can be opened here.");
    return { files: files.slice(0, MAX_FILES).map((f) => ({ name: f.filename, language: languageOf(f.filename), content: f.content })), skipped: Math.max(0, files.length - MAX_FILES) };
  }

  const { owner, repo, path, isFile } = target;
  const repoPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const branch = target.branch || (await call(repoPath)).default_branch;
  const { tree } = await call(`${repoPath}/git/trees/${encodeURIComponent(branch)}?recursive=1`);

  const base = isFile ? path.split("/").slice(0, -1).join("/") : path;
  const found = tree
    .filter((f) => f.type === "blob" && (isFile ? f.path === path : !path || f.path.startsWith(`${path}/`)))
    .map((f) => ({ ...f, name: base ? f.path.slice(base.length + 1) : f.path }))
    .filter((f) => f.size <= MAX_SIZE && isValidFileName(f.name) && TEXT_FILE.test(f.name) && (isFile || !SKIP.test(f.name)));
  if (!found.length) throw new Error("No code files were found there.");

  const files = await Promise.all(found.slice(0, MAX_FILES).map(async (f) => {
    const res = await fetch(`https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(branch)}/${pathOf(f.path)}`);
    if (!res.ok) throw new Error(`Couldn't download ${f.path}.`);
    return { name: f.name, language: languageOf(f.name), content: (await res.text()).replace(/\r\n?/g, "\n") };
  }));
  return { files, skipped: Math.max(0, found.length - MAX_FILES) };
};

export const exportGist = async ({ token, files, description, isPublic }) => {
  // Gists have no folders, and refuse empty files
  const entries = files.filter((f) => f.content.trim()).map((f) => [f.name.replace(/\//g, "-"), { content: f.content }]);
  if (!entries.length) throw new Error("All the files are empty.");
  const gist = await call("/gists", { token, method: "POST", body: { description, public: isPublic, files: Object.fromEntries(entries) } });
  return gist.html_url;
};

// Adds the files to a repository in one commit. Other files there are left alone.
export const exportCommit = async ({ token, repoLink, branch, folder, files, message }) => {
  const target = parseGitHubLink(/github\.com/.test(repoLink) ? repoLink : `https://github.com/${repoLink}`);
  if (target?.kind !== "repo") throw new Error("Enter the repository as owner/name.");
  const repo = `/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}`;

  const { default_branch: main } = await call(repo, { token });
  const name = branch.trim() || main;
  const refOf = (b) => call(`${repo}/git/ref/heads/${pathOf(b)}`, { token });

  let isNew = false;
  let ref;
  try {
    ref = await refOf(name);
  } catch (error) {
    if (error.status !== 404 || name === main) throw error;
    ref = await refOf(main);
    isNew = true;
  }

  const parent = await call(`${repo}/git/commits/${ref.object.sha}`, { token });
  const prefix = folder.trim().replace(/^\/+|\/+$/g, "");
  const tree = await call(`${repo}/git/trees`, {
    token, method: "POST",
    body: { base_tree: parent.tree.sha, tree: files.map((f) => ({ path: prefix ? `${prefix}/${f.name}` : f.name, mode: "100644", type: "blob", content: f.content })) },
  });
  const commit = await call(`${repo}/git/commits`, { token, method: "POST", body: { message, tree: tree.sha, parents: [ref.object.sha] } });
  if (isNew) await call(`${repo}/git/refs`, { token, method: "POST", body: { ref: `refs/heads/${name}`, sha: commit.sha } });
  else await call(`${repo}/git/refs/heads/${pathOf(name)}`, { token, method: "PATCH", body: { sha: commit.sha } });
  return commit.html_url;
};

export const languageLabel = (id) => LANGUAGES[id]?.label || id;
