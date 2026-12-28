// Prettier is large, so it's only loaded when someone formats a file
const PRETTIER = {
  javascript: ["babel", () => [import("prettier/plugins/babel"), import("prettier/plugins/estree")]],
  typescript: ["typescript", () => [import("prettier/plugins/typescript"), import("prettier/plugins/estree")]],
  json: ["json", () => [import("prettier/plugins/babel"), import("prettier/plugins/estree")]],
  html: ["html", () => [import("prettier/plugins/html"), import("prettier/plugins/babel"), import("prettier/plugins/estree"), import("prettier/plugins/postcss")]],
  css: ["css", () => [import("prettier/plugins/postcss")]],
  markdown: ["markdown", () => [import("prettier/plugins/markdown")]],
};

// These can be indented correctly, which is as far as we can go in a browser
const INDENT_ONLY = ["java", "cpp", "c", "php"];

export const canFormat = (language) => language in PRETTIER || INDENT_ONLY.includes(language);
export const usesIndent = (language) => INDENT_ONLY.includes(language);

export const formatCode = async (language, code) => {
  const [parser, load] = PRETTIER[language];
  const [{ format }, ...plugins] = await Promise.all([import("prettier/standalone"), ...load()]);
  return format(code, { parser, plugins: plugins.map((p) => p.default || p) });
};
