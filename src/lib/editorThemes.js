import { EditorView } from "@codemirror/view";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import { oneDark } from "@codemirror/theme-one-dark";

const make = ({ dark = false, back, text, quiet, line, select, panel, border, caret, code }) => [
  EditorView.theme({
    "&": { backgroundColor: back, color: text },
    ".cm-content": { caretColor: caret },
    ".cm-cursor, .cm-dropCursor": { borderLeftColor: caret, borderLeftWidth: "2px" },
    "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": { backgroundColor: select },
    ".cm-gutters": { backgroundColor: back, color: quiet, border: 0 },
    ".cm-activeLine": { backgroundColor: line },
    ".cm-activeLineGutter": { backgroundColor: line, color: text },
    ".cm-foldPlaceholder": { backgroundColor: panel, border: 0, color: quiet },
    ".cm-matchingBracket, &.cm-focused .cm-matchingBracket": { backgroundColor: select, outline: `1px solid ${border}` },
    ".cm-selectionMatch": { backgroundColor: select },
    ".cm-placeholder": { color: quiet },
    ".cm-panels": { backgroundColor: panel, color: text },
    ".cm-panels.cm-panels-bottom": { borderTop: `1px solid ${border}` },
    ".cm-panel.cm-search input, .cm-panel.cm-search button, .cm-panel.cm-gotoLine input, .cm-panel.cm-gotoLine button": { backgroundColor: back, backgroundImage: "none", border: `1px solid ${border}`, borderRadius: "6px", color: text },
    ".cm-tooltip": { backgroundColor: panel, border: `1px solid ${border}`, borderRadius: "8px", color: text, overflow: "hidden" },
    ".cm-tooltip-autocomplete > ul > li[aria-selected]": { backgroundColor: select, color: text },
  }, { dark }),
  syntaxHighlighting(HighlightStyle.define([
    { tag: [t.keyword, t.operatorKeyword, t.modifier, t.controlKeyword], color: code.keyword },
    { tag: [t.string, t.special(t.string), t.regexp, t.character], color: code.string },
    { tag: [t.number, t.bool, t.null, t.atom, t.constant(t.name)], color: code.number },
    { tag: [t.comment, t.meta], color: code.comment, fontStyle: "italic" },
    { tag: [t.function(t.variableName), t.function(t.propertyName), t.labelName], color: code.name },
    { tag: [t.typeName, t.className, t.namespace, t.tagName], color: code.type },
    { tag: [t.propertyName, t.attributeName, t.definition(t.propertyName)], color: code.property },
    { tag: t.heading, color: code.keyword, fontWeight: "bold" },
    { tag: t.link, color: code.name, textDecoration: "underline" },
    { tag: t.strong, fontWeight: "bold" },
    { tag: t.emphasis, fontStyle: "italic" },
    { tag: t.invalid, color: code.wrong },
  ])),
];

const light = make({
  back: "#ffffff", text: "#12162b", quiet: "#6b7493", line: "#f3f5fb", select: "#d5daff", panel: "#f6f7fb", border: "#c5cbdf", caret: "#4353e0",
  code: { keyword: "#7338c4", string: "#13754a", number: "#a04a00", comment: "#656e8c", name: "#0a6c9c", type: "#0b7285", property: "#3543c6", wrong: "#bd2436" },
});
const dark = make({
  dark: true, back: "#111526", text: "#dfe3f5", quiet: "#6f7aa3", line: "#181d32", select: "#2d3768", panel: "#181d32", border: "#3d476c", caret: "#9aa6ff",
  code: { keyword: "#b8a4ff", string: "#7fdcb0", number: "#f0bd66", comment: "#8590b8", name: "#7cc7ff", type: "#5bd0ea", property: "#a9b6ff", wrong: "#ff8f9b" },
});
const paper = make({
  back: "#fbf6ea", text: "#3a3226", quiet: "#83775f", line: "#f4ecd9", select: "#e6d9b8", panel: "#f4ecd9", border: "#d8c9a5", caret: "#9a4b16",
  code: { keyword: "#8f3a6b", string: "#4d6a16", number: "#9a4b16", comment: "#7b6f58", name: "#23608f", type: "#176d63", property: "#5b4a9e", wrong: "#b3261e" },
});
const contrast = make({
  dark: true, back: "#000000", text: "#ffffff", quiet: "#c8c8c8", line: "#1f1f1f", select: "#0a4a8f", panel: "#111111", border: "#ffffff", caret: "#ffd400",
  code: { keyword: "#ffd400", string: "#7dff9b", number: "#ffa6e4", comment: "#c8c8c8", name: "#7fe3ff", type: "#7fe3ff", property: "#ffffff", wrong: "#ff8080" },
});

export const EDITOR_THEMES = {
  auto: { label: "Match the site" },
  light: { label: "Daylight", theme: light },
  paper: { label: "Paper", theme: paper },
  dark: { label: "Ink", theme: dark },
  onedark: { label: "One Dark", theme: oneDark },
  contrast: { label: "High contrast", theme: contrast },
};

export const themeFor = (siteTheme, editorTheme) => EDITOR_THEMES[editorTheme]?.theme || (siteTheme === "dark" ? dark : light);
