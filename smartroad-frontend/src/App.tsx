import { BrowserRouter, Navigate, Outlet, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth/AuthContext";
import { SmartRoadRole } from "./auth/roles";
import { AdminLayout, ManagerLayout, OperatorLayout } from "./layouts/AppLayout";
import { AdminDashboardPage } from "./pages/admin/AdminDashboardPage";
import { AdminHistoryPage } from "./pages/admin/AdminHistoryPage";
import { AdminSignalementsPage } from "./pages/admin/AdminSignalementsPage";
import { AdminSimulationPage } from "./pages/admin/AdminSimulationPage";
import { AdminSupervisionPage } from "./pages/admin/AdminSupervisionPage";
import { AdminCamerasPage } from "./pages/admin/AdminCamerasPage";
import { AiWorkerPage } from "./pages/admin/AiWorkerPage";
import { ManagerSignalementsPage } from "./pages/manager/ManagerSignalementsPage";
import { ManagerNouveauSignalementPage } from "./pages/manager/ManagerNouveauSignalementPage";
import { OperatorSupervisionPage } from "./pages/operator/OperatorSupervisionPage";
import { OperatorHistoriquePage } from "./pages/operator/OperatorHistoriquePage";

function LoginPage() {
  const { initialized, authenticated, error, login, logout, user } = useAuth();
  if (!initialized) return <main className="auth-screen"><section className="auth-card"><span className="brand-mark">S</span><h1>Connexion à SmartRoad</h1><p>Vérification de la session Keycloak…</p></section></main>;

  if (authenticated) {
    if (user?.roles.includes(SmartRoadRole.ADMIN)) return <Navigate to="/admin/dashboard" replace />;
    if (user?.roles.includes(SmartRoadRole.REPORT_MANAGER)) return <Navigate to="/manager/signalements" replace />;
    if (user?.roles.includes(SmartRoadRole.OPERATOR)) return <Navigate to="/operator/supervision" replace />;
  }

  return <main className="auth-screen"><section className="auth-card">
    <span className="brand-mark">S</span><span className="eyebrow">AI SMART ROAD SURVEILLANCE</span><h1>Connexion</h1>
    <p>Connecte-toi avec Keycloak avec un compte ayant le rôle <code>ADMIN</code>, <code>REPORT_MANAGER</code> ou <code>OPERATOR</code>.</p>
    {error && <p className="inline-error">Keycloak ne répond pas : {error}</p>}
    {authenticated && <p className="inline-error">Le compte {user?.username} ne possède pas un rôle autorisé.</p>}
    {authenticated
      ? <button className="button primary auth-button" onClick={() => void logout()}>Se déconnecter</button>
      : <button className="button primary auth-button" onClick={() => void login()}>Connexion Keycloak</button>}
    <small>Authentification via le realm SmartRoad.</small>
  </section></main>;
}

function RequireAdmin() {
  const { initialized, authenticated, hasRole } = useAuth();
  if (!initialized) return <main className="auth-screen"><section className="auth-card">Chargement de la session…</section></main>;
  if (!authenticated || !hasRole(SmartRoadRole.ADMIN)) return <Navigate to="/login" replace />;
  return <Outlet />;
}

function RequireManager() {
  const { initialized, authenticated, hasRole } = useAuth();
  if (!initialized) return <main className="auth-screen"><section className="auth-card">Chargement de la session…</section></main>;
  if (!authenticated || !hasRole(SmartRoadRole.REPORT_MANAGER)) return <Navigate to="/login" replace />;
  return <Outlet />;
}

function RequireOperator() {
  const { initialized, authenticated, hasRole } = useAuth();
  if (!initialized) return <main className="auth-screen"><section className="auth-card">Chargement de la session…</section></main>;
  if (!authenticated || !hasRole(SmartRoadRole.OPERATOR)) return <Navigate to="/login" replace />;
  return <Outlet />;
}

export default function App() {
  return <BrowserRouter>
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      {/* Routes ADMIN */}
      <Route element={<RequireAdmin />}>
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<AdminDashboardPage />} />
          <Route path="supervision" element={<AdminSupervisionPage />} />
          <Route path="signalements" element={<AdminSignalementsPage />} />
          <Route path="history" element={<AdminHistoryPage />} />
          <Route path="simulation" element={<AdminSimulationPage />} />
          <Route path="cameras" element={<AdminCamerasPage />} />
          <Route path="ai-worker" element={<AiWorkerPage />} />
        </Route>
      </Route>

      {/* Routes REPORT_MANAGER */}
      <Route element={<RequireManager />}>
        <Route path="/manager" element={<ManagerLayout />}>
          <Route index element={<Navigate to="signalements" replace />} />
          <Route path="signalements" element={<ManagerSignalementsPage />} />
          <Route path="nouveau" element={<ManagerNouveauSignalementPage />} />
        </Route>
      </Route>

      {/* Routes OPERATOR */}
      <Route element={<RequireOperator />}>
        <Route path="/operator" element={<OperatorLayout />}>
          <Route index element={<Navigate to="supervision" replace />} />
          <Route path="supervision" element={<OperatorSupervisionPage />} />
          <Route path="historique" element={<OperatorHistoriquePage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  </BrowserRouter>;
}
