import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Outlet, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth/AuthContext";
import { SmartRoadRole } from "./auth/roles";
import { AppShell } from "./layouts/AppShell";
import { LoginPage } from "./pages/LoginPage";

const CentrePage        = lazy(() => import("./pages/CentrePage").then(m => ({ default: m.CentrePage })));
const SignalementsPage  = lazy(() => import("./pages/SignalementsPage").then(m => ({ default: m.SignalementsPage })));
const AnalytiquePage    = lazy(() => import("./pages/AnalytiquePage").then(m => ({ default: m.AnalytiquePage })));

function Loading() {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "60vh", color: "var(--text-muted)", fontSize: 13 }}>
      Chargement…
    </div>
  );
}

function RequireAuth({ roles }: { roles: SmartRoadRole[] }) {
  const { initialized, authenticated, hasRole } = useAuth();
  if (!initialized) return <Loading />;
  if (!authenticated) return <Navigate to="/login" replace />;
  if (roles.length > 0 && !roles.some(r => hasRole(r))) return <Navigate to="/centre" replace />;
  return <Outlet />;
}

export default function App() {
  const { authenticated, user } = useAuth();

  function defaultRoute() {
    if (!authenticated) return "/login";
    if (user?.roles.includes(SmartRoadRole.ADMIN))          return "/centre";
    if (user?.roles.includes(SmartRoadRole.OPERATOR))       return "/centre";
    if (user?.roles.includes(SmartRoadRole.REPORT_MANAGER)) return "/signalements";
    return "/login";
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />

        {/* Shell avec navbar drawer */}
        <Route element={<AppShell />}>
          {/* Centre de contrôle — Admin + Opérateur */}
          <Route element={<RequireAuth roles={[SmartRoadRole.ADMIN, SmartRoadRole.OPERATOR]} />}>
            <Route path="/centre" element={<Suspense fallback={<Loading />}><CentrePage /></Suspense>} />
          </Route>

          {/* Signalements — Admin + Gestionnaire */}
          <Route element={<RequireAuth roles={[SmartRoadRole.ADMIN, SmartRoadRole.REPORT_MANAGER]} />}>
            <Route path="/signalements" element={<Suspense fallback={<Loading />}><SignalementsPage /></Suspense>} />
          </Route>

          {/* Analytique — Admin + Opérateur */}
          <Route element={<RequireAuth roles={[SmartRoadRole.ADMIN, SmartRoadRole.OPERATOR]} />}>
            <Route path="/analytique" element={<Suspense fallback={<Loading />}><AnalytiquePage /></Suspense>} />
          </Route>
        </Route>

        <Route path="*" element={<Navigate to={defaultRoute()} replace />} />
      </Routes>
    </BrowserRouter>
  );
}
