import { useCallback, useState } from "react";

// State that this browser remembers
export const readStored = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};

export const store = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The browser doesn't allow it or is full. Everything still works until the page closes.
  }
};

export const useStored = (key, fallback) => {
  const [value, setValue] = useState(() => readStored(key, fallback));
  const change = useCallback((next) => setValue((old) => {
    const result = typeof next === "function" ? next(old) : next;
    store(key, result);
    return result;
  }), [key]);
  return [value, change];
};
