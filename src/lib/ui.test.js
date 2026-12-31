import { arrangeRooms } from "./rooms";
import { isTyping, matches } from "./keys";
import { readStored, store } from "./stored";
import { indentSize } from "./indent";
import { colorOf } from "./colors";

const rooms = [
  { roomId: "a", name: "Sorting", mode: "collab", ownerName: "Asha", lastActiveAt: "2026-01-01", memberCount: 5 },
  { roomId: "b", name: "Frontend", mode: "interview", ownerName: "Ben", lastActiveAt: "2026-01-03", memberCount: 2 },
  { roomId: "c", name: "Python", mode: "classroom", ownerName: "Asha", lastActiveAt: "2026-01-02", memberCount: 30 },
];
const ids = (options) => arrangeRooms(rooms, options).map((r) => r.roomId).join("");

test("rooms are sorted, with the pinned ones first", () => {
  expect(ids({})).toBe("bca");
  expect(ids({ sort: "name" })).toBe("bca");
  expect(ids({ sort: "members" })).toBe("cab");
  expect(ids({ sort: "something old" })).toBe("bca");
  expect(ids({ pinned: ["a"] })).toBe("abc");
  expect(rooms.map((r) => r.roomId).join("")).toBe("abc"); // the list itself stays as it was
});

test("rooms can be found by name, owner and kind", () => {
  expect(ids({ search: " SORT" })).toBe("a");
  expect(ids({ search: "asha" })).toBe("ca");
  expect(ids({ search: "asha", filter: "classroom" })).toBe("c");
  expect(ids({ search: "nothing" })).toBe("");
});

test("shortcuts need exactly their own keys", () => {
  const press = (key, more) => ({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...more });
  expect(matches(press("k", { ctrlKey: true }), "Mod+K")).toBe(true);
  expect(matches(press("k", { metaKey: true }), "Mod+K")).toBe(true);
  expect(matches(press("k"), "Mod+K")).toBe(false);
  expect(matches(press("Enter", { ctrlKey: true, shiftKey: true }), "Mod+Enter")).toBe(false);
  expect(matches(press("Enter", { ctrlKey: true, shiftKey: true }), "Mod+Shift+Enter")).toBe(true);
  expect(matches(press("b", { ctrlKey: true, altKey: true }), "Mod+B")).toBe(false);
});

test("typing in a field isn't a shortcut", () => {
  document.body.innerHTML = "<textarea></textarea><button><i></i></button>";
  expect(isTyping(document.querySelector("textarea"))).toBe(true);
  expect(isTyping(document.querySelector("i"))).toBe(false);
});

test("what the browser remembers survives broken values", () => {
  store("size", 240);
  expect(readStored("size", 1)).toBe(240);
  localStorage.setItem("size", "{oops");
  expect(readStored("size", 1)).toBe(1);
  expect(readStored("missing", 7)).toBe(7);
});

test("white initials can be read on every colour", () => {
  const light = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  const colors = new Set(Array.from({ length: 500 }, (_, i) => colorOf(`user${i}`)));
  expect(colors.size).toBe(10);
  colors.forEach((color) => expect(1.05 / (light(color) + 0.05)).toBeGreaterThanOrEqual(4.5));
});

test("indents follow the language unless a size is chosen", () => {
  expect(indentSize("auto", "python")).toBe(4);
  expect(indentSize("auto", "javascript")).toBe(2);
  expect(indentSize(8, "javascript")).toBe(8);
});
