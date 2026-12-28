export const roomPath = (roomId) => `/editor/${encodeURIComponent(roomId)}`;
export const roomLink = (roomId) => window.location.origin + roomPath(roomId);

// Accepts a room ID or a pasted link to a room
export const roomIdFrom = (text) => {
  const value = text.trim();
  const match = value.match(/\/editor\/([^/?#\s]+)/);
  if (match) return decodeURIComponent(match[1]);
  return /^[\w-]{1,100}$/.test(value) ? value : null;
};

// Where to go after logging in. Only pages of this site, so that a link can't send people elsewhere.
export const safeNext = (next) => (/^\/(editor|report)\/[\w-]+$/.test(next || "") ? next : null);

export const copy = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
};

export const download = (name, content, type = "text/plain") => {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
