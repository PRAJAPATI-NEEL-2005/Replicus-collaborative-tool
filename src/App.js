import { lazy, Suspense, useContext } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import { AuthContext } from "./context/AuthContext";
import { safeNext } from "./lib/links";
import Loading from "./Components/Loading";
import Login from "./Components/Login";
import Home from "./Components/Home";

const Workspace = lazy(() => import("./Components/workspace/Workspace"));
const Report = lazy(() => import("./Components/Report"));
const AnalyticsDashboard = lazy(() => import("./Components/AnalyticsDashboard"));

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
  return <Navigate to={next || (user.role === "admin" ? "/analytics" : "/home")} replace />;
};

const App = () => {
  const { user } = useContext(AuthContext);
  return (
    <>
      <Toaster position="top-center" toastOptions={{ style: { background: "var(--panel)", color: "var(--text)", border: "1px solid var(--line)" } }} />
      <BrowserRouter>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/home" element={<LoggedIn><Home /></LoggedIn>} />
            <Route path="/editor/:roomId" element={<LoggedIn><Workspace /></LoggedIn>} />
            <Route path="/report/:roomId" element={<LoggedIn><Report /></LoggedIn>} />
            <Route path="/analytics" element={<LoggedIn>{user?.role === "admin" ? <AnalyticsDashboard /> : <Navigate to="/home" replace />}</LoggedIn>} />
            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </>
  );
};

export default App;
