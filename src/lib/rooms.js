export const SORTS = {
  active: { label: "Last used", compare: (a, b) => new Date(b.lastActiveAt) - new Date(a.lastActiveAt) },
  name: { label: "Name", compare: (a, b) => a.name.localeCompare(b.name) },
  members: { label: "Most members", compare: (a, b) => b.memberCount - a.memberCount },
};

// The rooms to show, with the pinned ones first
export const arrangeRooms = (rooms, { search = "", filter = "all", sort = "active", pinned = [] }) => {
  const text = search.trim().toLowerCase();
  const { compare } = SORTS[sort] || SORTS.active;
  return rooms
    .filter((r) => (filter === "all" || r.mode === filter) && `${r.name} ${r.ownerName || ""}`.toLowerCase().includes(text))
    .sort((a, b) => pinned.includes(b.roomId) - pinned.includes(a.roomId) || compare(a, b));
};
