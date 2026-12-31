const COLORS = ["#2563eb", "#db2777", "#047857", "#a16207", "#7c3aed", "#0e7490", "#dc2626", "#4d7c0f", "#9333ea", "#c2410c"];

// The same person always has the same colour
export const colorOf = (userId) => COLORS[[...String(userId)].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) >>> 0, 0) % COLORS.length];

export const initials = (name) => name.trim().split(/\s+/).slice(0, 2).map((word) => [...word][0] || "").join("").toUpperCase();
