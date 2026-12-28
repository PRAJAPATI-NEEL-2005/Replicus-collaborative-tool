// Builds one page out of a room's HTML, CSS and JavaScript files
const resolve = (from, link) => {
  if (/^([a-z]+:|\/\/|#)/i.test(link)) return null; // another site
  const parts = link.startsWith("/") ? [] : from.split("/").slice(0, -1);
  for (const part of link.split(/[?#]/)[0].split("/")) {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  return parts.join("/");
};

export const buildPreview = (files, pageName) => {
  const page = files.find((f) => f.name === pageName);
  if (!page) return "";
  const byName = new Map(files.map((f) => [f.name, f.content]));
  const html = new DOMParser().parseFromString(page.content, "text/html");

  html.querySelectorAll('link[rel~="stylesheet"][href]').forEach((link) => {
    const content = byName.get(resolve(pageName, link.getAttribute("href")));
    if (content === undefined) return;
    const style = html.createElement("style");
    style.textContent = content;
    link.replaceWith(style);
  });
  html.querySelectorAll("script[src]").forEach((script) => {
    const content = byName.get(resolve(pageName, script.getAttribute("src")));
    if (content === undefined) return;
    // As a data link, so that "defer" and "module" keep working and "</script>" in the code is harmless
    script.setAttribute("src", `data:text/javascript;charset=utf-8,${encodeURIComponent(content)}`);
  });
  return `<!DOCTYPE html>\n${html.documentElement.outerHTML}`;
};
