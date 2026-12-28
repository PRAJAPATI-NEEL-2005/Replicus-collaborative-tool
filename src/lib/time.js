export const timeAgo = (date, now = Date.now()) => {
  const minutes = Math.floor((now - new Date(date)) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  if (minutes < 7 * 24 * 60) return `${Math.floor(minutes / 1440)} d ago`;
  return new Date(date).toLocaleDateString();
};

export const clock = (date) => new Date(date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

// 65000 -> "1:05", and "-0:30" once the time is over
export const duration = (ms) => {
  const seconds = Math.floor(Math.abs(ms) / 1000);
  const pad = (n) => String(n).padStart(2, "0");
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return `${ms < -999 ? "-" : ""}${hours ? `${hours}:${pad(minutes)}` : minutes}:${pad(seconds % 60)}`;
};
