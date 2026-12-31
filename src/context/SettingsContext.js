import { createContext, useCallback, useEffect, useMemo, useState } from "react";

// This person's own preferences, kept in their browser
export const SettingsContext = createContext();

const defaults = () => ({
  theme: window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light",
  editorTheme: "auto",
  fontSize: 14,
  tabSize: "auto",
  wrap: false,
  sound: false,
});

const load = () => {
  try {
    return { ...defaults(), ...JSON.parse(localStorage.getItem("settings")) };
  } catch {
    return defaults();
  }
};

const SettingsProvider = ({ children }) => {
  const [settings, setSettings] = useState(load);

  useEffect(() => {
    document.documentElement.setAttribute("data-bs-theme", settings.theme);
    localStorage.setItem("settings", JSON.stringify(settings));
  }, [settings]);

  const change = useCallback((part) => setSettings((old) => ({ ...old, ...part })), []);
  const value = useMemo(() => ({ ...settings, change }), [settings, change]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
};

export default SettingsProvider;
