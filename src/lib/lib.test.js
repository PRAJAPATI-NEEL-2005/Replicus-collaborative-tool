import * as Y from "yjs";
import { roomIdFrom, safeNext } from "./links";
import { duration, timeAgo } from "./time";
import { changesBetween, collapse, lineDiff } from "./diff";
import { buildPreview } from "./preview";
import { exportCommit, exportGist, importFiles, parseGitHubLink } from "./github";
import { Replay, toBase64 } from "./replay";
import { reportMarkdown } from "./report";
import { isValidFileName, LANGUAGES, languageOf, starterFiles } from "../shared/languages";

describe("links", () => {
  test("a room is found from its ID or any link to it", () => {
    expect(roomIdFrom(" abcd-efgh-jkmn ")).toBe("abcd-efgh-jkmn");
    expect(roomIdFrom("https://example.test/editor/abcd-efgh?x=1")).toBe("abcd-efgh");
    expect(roomIdFrom("https://example.test/other")).toBe(null);
    expect(roomIdFrom("")).toBe(null);
  });
  test("logging in can only lead to pages of this site", () => {
    expect(safeNext("/editor/abcd-efgh")).toBe("/editor/abcd-efgh");
    for (const bad of [null, "", "//evil.test", "https://evil.test", "/\\evil.test", "/editor/a/../../x", "/editor/a?b", "javascript:alert(1)"]) expect(safeNext(bad)).toBe(null);
  });
});

test("times are readable", () => {
  expect(duration(65000)).toBe("1:05");
  expect(duration(3725000)).toBe("1:02:05");
  expect(duration(-30000)).toBe("-0:30");
  expect(duration(-400)).toBe("0:00");
  const now = Date.now();
  expect([10e3, 5 * 60e3, 3 * 3600e3, 2 * 86400e3].map((ms) => timeAgo(now - ms, now))).toEqual(["just now", "5 min ago", "3 h ago", "2 d ago"]);
});

describe("diff", () => {
  test("compares line by line", () => {
    expect(lineDiff("a\nb\nc", "a\nX\nc")).toEqual([
      { kind: "same", text: "a" }, { kind: "removed", text: "b" }, { kind: "added", text: "X" }, { kind: "same", text: "c" },
    ]);
  });
  test("hides long parts that didn't change", () => {
    const rows = lineDiff(Array.from({ length: 20 }, (_, i) => i).join("\n"), [...Array.from({ length: 20 }, (_, i) => i), "new"].join("\n"));
    expect(collapse(rows)[0]).toEqual({ kind: "gap", count: 17 });
    expect(collapse(rows)).toHaveLength(5);
  });
  test("gives edits that turn one text into the other", () => {
    for (const [before, after] of [["hello world", "hallo wörld!"], ["", "x"], ["x", ""], ["same", "same"], ["a😀b", "a😁b"]]) {
      let text = before;
      [...changesBetween(before, after)].reverse().forEach(({ from, to = from, insert = "" }) => { text = text.slice(0, from) + insert + text.slice(to); });
      expect(text).toBe(after);
    }
  });
});

test("the preview puts the room's own files into the page, and leaves links to other sites alone", () => {
  const html = buildPreview([
    { name: "web/index.html", content: '<link rel="stylesheet" href="../css/a.css"><link rel="stylesheet" href="https://cdn.test/b.css"><script src="app.js"></script><script src="missing.js"></script>' },
    { name: "css/a.css", content: "b{color:red}" },
    { name: "web/app.js", content: 'x="</script>"' },
  ], "web/index.html");
  expect(html).toContain("<style>b{color:red}</style>");
  expect(html).toContain("https://cdn.test/b.css");
  expect(html).toContain(encodeURIComponent('x="</script>"'));
  expect(html).toContain('src="missing.js"');
});

describe("file names and languages", () => {
  test("names can't leave the folder or break a zip", () => {
    for (const good of ["a.js", "src/a b.js", "[id].tsx"]) expect(isValidFileName(good)).toBe(true);
    for (const bad of ["", " ", "../a", "a/../b", "/a", "a//b", "a\\b", "a<b>", "x".repeat(101), null]) expect(isValidFileName(bad)).toBe(false);
  });
  test("every language has a starter file that is recognised", () => {
    Object.keys(LANGUAGES).forEach((id) => {
      const [first] = starterFiles(id);
      expect(first.content).not.toMatch(/stdin|cin\b|System\.in|input\(/i);
      expect([languageOf(first.name), isValidFileName(first.name), first.content.length > 0]).toEqual([id, true, true]);
    });
  });
});

describe("GitHub", () => {
  const calls = [];
  const answer = (routes) => {
    calls.length = 0;
    global.fetch = jest.fn(async (url, options = {}) => {
      calls.push({ url, method: options.method || "GET", headers: options.headers, body: options.body && JSON.parse(options.body) });
      const key = `${options.method || "GET"} ${url.replace("https://api.github.com", "")}`;
      const found = routes[key];
      const body = found?.status ? {} : found;
      return { ok: Boolean(found) && !found.status, status: found?.status || (found ? 200 : 404), headers: new Map(), json: async () => body, text: async () => body };
    });
  };

  test("understands links", () => {
    expect(parseGitHubLink("github.com/o/r.git")).toMatchObject({ kind: "repo", owner: "o", repo: "r", branch: undefined, path: "" });
    expect(parseGitHubLink("https://github.com/o/r/blob/main/src/a.js")).toMatchObject({ branch: "main", path: "src/a.js", isFile: true });
    expect(parseGitHubLink("https://gist.github.com/me/0123456789abcdef0123")).toEqual({ kind: "gist", id: "0123456789abcdef0123" });
    for (const bad of ["", "https://evil.test/o/r", "https://github.com.evil.test/o/r", "https://github.com/o"]) expect(parseGitHubLink(bad)).toBe(null);
  });

  test("imports the code files of a folder", async () => {
    answer({
      "GET /repos/o/r": { default_branch: "main" },
      "GET /repos/o/r/git/trees/main?recursive=1": { tree: [
        { type: "blob", path: "src/a.js", size: 5 }, { type: "blob", path: "src/logo.png", size: 5 }, { type: "blob", path: "src/node_modules/x.js", size: 5 },
        { type: "blob", path: "other/b.js", size: 5 }, { type: "blob", path: "src/big.js", size: 9e6 },
      ] },
      "GET https://raw.githubusercontent.com/o/r/main/src/a.js": "a\r\nb",
    });
    expect(await importFiles("https://github.com/o/r/tree/main/src")).toEqual({ files: [{ name: "a.js", language: "javascript", content: "a\nb" }], skipped: 0 });
    await expect(importFiles("https://github.com/o/missing")).rejects.toThrow("Only public");
  });

  test("commits on top of the branch, and sends the token only to GitHub", async () => {
    answer({
      "GET /repos/o/r": { default_branch: "main" },
      "GET /repos/o/r/git/ref/heads/new": { status: 404 },
      "GET /repos/o/r/git/ref/heads/main": { object: { sha: "c1" } },
      "GET /repos/o/r/git/commits/c1": { tree: { sha: "t1" } },
      "POST /repos/o/r/git/trees": { sha: "t2" },
      "POST /repos/o/r/git/commits": { sha: "c2", html_url: "https://github.com/o/r/commit/c2" },
      "POST /repos/o/r/git/refs": {},
    });
    const url = await exportCommit({ token: "secret", repoLink: "o/r", branch: "new", folder: "/code/", files: [{ name: "a.js", content: "x" }], message: "m" });
    expect(url).toContain("c2");
    expect(calls.find((c) => c.url.endsWith("/git/trees")).body).toEqual({ base_tree: "t1", tree: [{ path: "code/a.js", mode: "100644", type: "blob", content: "x" }] });
    expect(calls.find((c) => c.method === "POST" && c.url.endsWith("/git/commits")).body.parents).toEqual(["c1"]);
    expect(calls[calls.length - 1].body).toEqual({ ref: "refs/heads/new", sha: "c2" });
    expect(calls.every((c) => c.url.startsWith("https://api.github.com/") && c.headers.Authorization === "Bearer secret")).toBe(true);
  });

  test("a gist is private unless asked, and skips empty files", async () => {
    answer({ "POST /gists": { html_url: "https://gist.github.com/1" } });
    await exportGist({ token: "t", files: [{ name: "src/a.js", content: "x" }, { name: "b.js", content: "" }], description: "d", isPublic: false });
    expect(calls[0].body).toEqual({ description: "d", public: false, files: { "src-a.js": { content: "x" } } });
  });
});

test("a replay can go forwards and backwards", () => {
  const doc = new Y.Doc();
  const events = [];
  doc.on("update", (update) => events.push({ at: 1000 + events.length * 60000, by: "Ann", update: toBase64(update) }));
  const file = new Y.Map();
  const text = new Y.Text("a");
  doc.transact(() => { file.set("name", "a.js"); file.set("text", text); doc.getMap("files").set("f1", file); });
  text.insert(1, "b");
  text.insert(2, "c");

  const replay = new Replay(events);
  expect(replay.seek(3)).toMatchObject({ changedFile: "f1", by: "Ann", files: [{ content: "abc" }] });
  expect(replay.seek(1).files[0].content).toBe("a");
  expect(replay.times).toEqual([0, 1500, 3000]);
});

test("the report keeps code blocks intact", () => {
  const text = reportMarkdown({
    name: "R", brief: { title: "", text: "Q" }, interview: { minutes: 30, startedAt: "2026-01-01T10:00:00Z", endedAt: "2026-01-01T10:20:00Z" },
    people: [{ name: "Ann", role: "host" }], notes: [{ name: "Ann", text: "Good", rating: 4, decision: "yes" }], runs: [],
    files: [{ name: "a.md", language: "markdown", content: "```js\nx\n```" }],
  });
  expect(text).toContain("Decision: Yes · Rating: 4/5");
  expect(text).toContain("Length: 20:00");
  expect(text).toContain("````markdown\n```js\nx\n```\n````");
});
