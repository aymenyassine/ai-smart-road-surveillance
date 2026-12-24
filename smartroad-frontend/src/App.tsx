import { Loader2 } from "lucide-react";
import { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Outlet, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth/AuthContext";
import { SmartRoadRole } from "./auth/roles";
import { Skeleton } from "./components/ui/FeedbackStates";
import { Panel, PanelBody } from "./components/ui/Panel";
import { AdminLayout, ManagerLayout, OperatorLayout } from "./layouts/AppLayout";

const LoginPage = lazy(() => import("./pages/LoginPage").then((m) => ({ default: m.LoginPage })));
const AdminDashboardPage = lazy(() =>
  import("./pages/admin/AdminDashboardPage").then((m) => ({ default: m.AdminDashboardPage })),
);
const AdminHistoryPage = lazy(() =>
  import("./pages/admin/AdminHistoryPage").then((m) => ({ default: m.AdminHistoryPage })),
);
const AdminSignalementsPage = lazy(() =>
  import("./pages/admin/AdminSignalementsPage").then((m) => ({ default: m.AdminSignalementsPage })),
);
const AdminSimulationPage = lazy(() =>
  import("./pages/admin/AdminSimulationPage").then((m) => ({ default: m.AdminSimulationPage })),
);
const AdminSupervisionPage = lazy(() =>
  import("./pages/admin/AdminSupervisionPage").then((m) => ({ default: m.AdminSupervisionPage })),
);
const AdminCamerasPage = lazy(() =>
  import("./pages/admin/AdminCamerasPage").then((m) => ({ default: m.AdminCamerasPage })),
);
const AdminUsersPage = lazy(() =>
  import("./pages/admin/AdminUsersPage").then((m) => ({ default: m.AdminUsersPage })),
);
const AiWorkerPage = lazy(() =>
  import("./pages/admin/AiWorkerPage").then((m) => ({ default: m.AiWorkerPage })),
);
const ManagerSignalementsPage = lazy(() =>
  import("./pages/manager/ManagerSignalementsPage").then((m) => ({ default: m.ManagerSignalementsPage })),
);
const ManagerNouveauSignalementPage = lazy(() =>
  import("./pages/manager/ManagerNouveauSignalementPage").then((m) => ({
    default: m.ManagerNouveauSignalementPage,
  })),
);
const OperatorSupervisionPage = lazy(() =>
  import("./pages/operator/OperatorSupervisionPage").then((m) => ({ default: m.OperatorSupervisionPage })),
);
const OperatorHistoriquePage = lazy(() =>
  import("./pages/operator/OperatorHistoriquePage").then((m) => ({ default: m.OperatorHistoriquePage })),
);

function SessionLoadingScreen() {
  return (
    <main className="grid min-h-dvh place-items-center bg-background p-6 text-foreground">
      <Panel className="w-full max-w-sm">
        <PanelBody className="flex items-center justify-center gap-3 py-6" role="status" aria-live="polite">
          <Loader2 className="size-4 shrink-0 animate-spin text-primary motion-reduce:animate-none" aria-hidden="true" />
          <span className="text-sm font-medium text-foreground">Chargement de la session…</span>
        </PanelBody>
      </Panel>
    </main>
  );
}

function RequireAdmin() {
  const { initialized, authenticated, hasRole } = useAuth();
  if (!initialized) return <SessionLoadingScreen />;
  if (!authenticated || !hasRole(SmartRoadRole.ADMIN)) return <Navigate to="/login" replace />;
  return <Outlet />;
}

function RequireManager() {
  const { initialized, authenticated, hasRole } = useAuth();
  if (!initialized) return <SessionLoadingScreen />;
  if (!authenticated || !hasRole(SmartRoadRole.REPORT_MANAGER)) return <Navigate to="/login" replace />;
  return <Outlet />;
}

function RequireOperator() {
  const { initialized, authenticated, hasRole } = useAuth();
  if (!initialized) return <SessionLoadingScreen />;
  if (!authenticated || !hasRole(SmartRoadRole.OPERATOR)) return <Navigate to="/login" replace />;
  return <Outlet />;
}

function PageLoadingFallback() {
  return (
    <div
      className="mx-auto w-full max-w-[1380px] space-y-4 p-4 sm:p-6"
      role="status"
      aria-live="polite"
      aria-label="Chargement de la page"
    >
      <Panel>
        <PanelBody className="space-y-4 py-6">
          <div className="flex items-center gap-3">
            <Loader2
              className="size-4 shrink-0 animate-spin text-primary motion-reduce:animate-none"
              aria-hidden="true"
            />
            <span className="text-sm font-medium text-foreground">
              Chargement de la vue…
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
          <Skeleton className="h-48 w-full" />
        </PanelBody>
      </Panel>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<PageLoadingFallback />}>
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
              <Route path="users" element={<AdminUsersPage />} />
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
      </Suspense>
    </BrowserRouter>
  );
}
