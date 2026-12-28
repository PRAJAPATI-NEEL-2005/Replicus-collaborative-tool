import { createContext, useCallback, useEffect, useMemo, useState } from "react";
import { setOnLoggedOut } from "../api";

export const AuthContext = createContext();

const load = () => {
  try {
    const user = JSON.parse(localStorage.getItem("user"));
    const token = localStorage.getItem("token");
    return token && user ? { token, user } : { token: null, user: null };
  } catch {
    return { token: null, user: null };
  }
};

const AuthProvider = ({ children }) => {
  const [session, setSession] = useState(load);

  const login = useCallback((token, user) => {
    localStorage.setItem("token", token);
    localStorage.setItem("user", JSON.stringify(user));
    localStorage.setItem("role", user.role);
    setSession({ token, user });
  }, []);

  const logout = useCallback(() => {
    ["token", "user", "role"].forEach((key) => localStorage.removeItem(key));
    setSession({ token: null, user: null });
  }, []);

  useEffect(() => setOnLoggedOut(logout), [logout]);

  const value = useMemo(() => ({ ...session, login, logout }), [session, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export default AuthProvider;
