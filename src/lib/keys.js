const isMac = /Mac|iPhone|iPad/.test(window.navigator.platform || "");

// "Mod+Shift+F" -> "Ctrl Shift F", or "⌘ ⇧ F" on a Mac
export const keyLabels = (keys) => keys.split("+").map((key) => ({ Mod: isMac ? "⌘" : "Ctrl", Shift: isMac ? "⇧" : "Shift", Enter: "Enter" }[key] || key));

export const matches = (e, keys) => {
  const parts = keys.split("+");
  const key = parts[parts.length - 1].toLowerCase();
  return e.key.toLowerCase() === key && (e.ctrlKey || e.metaKey) === parts.includes("Mod") && e.shiftKey === parts.includes("Shift") && !e.altKey;
};

export const isTyping = (target) => Boolean(target.closest?.("input, textarea, select, [contenteditable='true']"));
