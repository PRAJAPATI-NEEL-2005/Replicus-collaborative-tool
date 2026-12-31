import { lazy, Suspense, useContext } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import { AuthContext } from "./context/AuthContext";
import { safeNext } from "./lib/links";
import Loading from "./Components/Loading";
import { Tooltips } from "./Components/ui";

const Landing = lazy(() => import("./Components/landing/Landing"));
const Login = lazy(() => import("./Components/Login"));
const Home = lazy(() => import("./Components/Home"));
const Workspace = lazy(() => import("./Components/workspace/Workspace"));
const Report = lazy(() => import("./Components/Report"));
const Analytics = lazy(() => import("./Components/Analytics"));

const startOf = (user) => (user.role === "admin" ? "/analytics" : "/home");

// Sends people to log in, then back to the page they wanted
const LoggedIn = ({ children }) => {
  const { token } = useContext(AuthContext);
  const { pathname } = useLocation();
  if (token) return children;
  return <Navigate to={safeNext(pathname) ? `/login?next=${encodeURIComponent(pathname)}` : "/login"} replace />;
};

const LoginPage = () => {
  const { token, user } = useContext(AuthContext);
  const next = safeNext(new URLSearchParams(useLocation().search).get("next"));
  if (!token) return <Login />;
  return <Navigate to={next || startOf(user)} replace />;
};

const App = () => {
  const { token, user } = useContext(AuthContext);
  return (
    <>
      <Tooltips />
      <Toaster position="top-center" toastOptions={{ style: { padding: "10px 14px", border: "1px solid var(--line)", borderRadius: 12, background: "var(--raised)", color: "var(--text)", boxShadow: "var(--shadow-3)", fontSize: "0.92rem" } }} />
      <BrowserRouter>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={token ? <Navigate to={startOf(user)} replace /> : <Landing />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/home" element={<LoggedIn><Home /></LoggedIn>} />
            <Route path="/editor/:roomId" element={<LoggedIn><Workspace /></LoggedIn>} />
            <Route path="/report/:roomId" element={<LoggedIn><Report /></LoggedIn>} />
            <Route path="/analytics" element={<LoggedIn>{user?.role === "admin" ? <Analytics /> : <Navigate to="/home" replace />}</LoggedIn>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </>
  );
};

export default App;
