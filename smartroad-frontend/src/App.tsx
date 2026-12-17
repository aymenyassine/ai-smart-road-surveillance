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

  if (authenticated) {
    if (user?.roles.includes(SmartRoadRole.ADMIN)) return <Navigate to="/admin/dashboard" replace />;
    if (user?.roles.includes(SmartRoadRole.REPORT_MANAGER)) return <Navigate to="/manager/signalements" replace />;
    if (user?.roles.includes(SmartRoadRole.OPERATOR)) return <Navigate to="/operator/supervision" replace />;
  }

  return (
    <main className="login-split" style={{
      minHeight: "100vh",
      display: "grid",
      gridTemplateColumns: "1fr 480px",
      background: "#050a12",
      fontFamily: "Inter, 'Segoe UI', sans-serif",
    }}>
      {/* LEFT — hero */}
      <div className="login-hero" style={{
        position: "relative",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: "60px 64px",
        background: "linear-gradient(135deg, #030810 0%, #071428 50%, #030c1a 100%)",
      }}>
        {/* réseau de lignes SVG en arrière-plan */}
        <svg style={{ position:"absolute", inset:0, width:"100%", height:"100%", opacity:0.18 }} viewBox="0 0 800 600" preserveAspectRatio="xMidYMid slice">
          <defs><radialGradient id="glow" cx="50%" cy="50%" r="50%"><stop offset="0%" stopColor="#00d4ff" stopOpacity="0.6"/><stop offset="100%" stopColor="#00d4ff" stopOpacity="0"/></radialGradient></defs>
          {/* nodes */}
          {[[120,80],[300,40],[500,120],[680,60],[760,200],[600,280],[420,340],[200,300],[60,200],[340,200],[560,400],[150,440],[700,420]].map(([x,y],i) => (
            <circle key={i} cx={x} cy={y} r="4" fill="#00d4ff" opacity="0.8"/>
          ))}
          {/* edges */}
          {[[[120,80],[300,40]],[[300,40],[500,120]],[[500,120],[680,60]],[[680,60],[760,200]],[[760,200],[600,280]],[[600,280],[420,340]],[[420,340],[200,300]],[[200,300],[60,200]],[[60,200],[120,80]],[[300,40],[340,200]],[[340,200],[420,340]],[[340,200],[200,300]],[[500,120],[600,280]],[[560,400],[700,420]],[[150,440],[200,300]],[[560,400],[420,340]]].map(([[x1,y1],[x2,y2]],i) => (
            <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#00d4ff" strokeWidth="1" opacity="0.5"/>
          ))}
        </svg>

        {/* route gradient en bas */}
        <div style={{
          position: "absolute",
          bottom: 0, left: 0, right: 0,
          height: "45%",
          background: "linear-gradient(to top, rgba(0,30,60,0.95) 0%, transparent 100%)",
          pointerEvents: "none",
        }}/>
        {/* faux effet autoroute */}
        <div style={{
          position: "absolute",
          bottom: 0, left: 0, right: 0,
          height: "35%",
          background: "linear-gradient(135deg, rgba(0,100,200,0.08) 0%, rgba(0,212,255,0.04) 100%)",
          borderTop: "1px solid rgba(0,212,255,0.1)",
        }}/>

        {/* contenu hero */}
        <div style={{ position: "relative", zIndex: 1 }}>
          <h1 style={{
            margin: "0 0 16px",
            fontSize: "clamp(2.4rem, 4vw, 3.6rem)",
            fontWeight: 900,
            lineHeight: 1.1,
            letterSpacing: "-0.03em",
            color: "#e0f4ff",
          }}>
            La route,<br/>
            <span style={{
              background: "linear-gradient(90deg, #00d4ff, #00ff9f)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
              backgroundClip: "text",
            }}>plus intelligente.</span>
          </h1>
          <p style={{ margin: "0 0 40px", color: "#7a92a8", fontSize: "1.05rem", maxWidth: 420, lineHeight: 1.6 }}>
            Surveillez le réseau routier en temps réel grâce à l'intelligence artificielle.
          </p>

          {/* feature pills */}
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            {[
              { icon: "📷", label: "Détection en temps réel" },
              { icon: "⚠️", label: "Alertes prioritaires" },
              { icon: "🖥", label: "Vue centralisée" },
            ].map(({ icon, label }) => (
              <div key={label} style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "10px 16px",
                background: "rgba(0,212,255,0.08)",
                border: "1px solid rgba(0,212,255,0.25)",
                borderRadius: 10,
                color: "#e0f4ff",
                fontSize: "0.82rem",
                fontWeight: 600,
                backdropFilter: "blur(4px)",
              }}>
                <span>{icon}</span>
                <span>{label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* RIGHT — login card */}
      <div className="login-panel" style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "40px 36px",
        background: "#080f1a",
        borderLeft: "1px solid rgba(0,212,255,0.12)",
      }}>
        <section style={{
          width: "100%",
          maxWidth: 380,
          display: "grid",
          gap: 0,
        }}>
          {/* brand */}
          <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 36 }}>
            <div style={{
              width: 44, height: 44,
              display: "grid", placeItems: "center",
              background: "linear-gradient(135deg, #0066ff, #00d4ff)",
              borderRadius: 12,
              fontWeight: 900,
              fontSize: 18,
              color: "#050a12",
              boxShadow: "0 0 20px rgba(0,212,255,0.4)",
            }}>S</div>
            <div>
              <div style={{ color: "#00d4ff", fontSize: "0.7rem", fontWeight: 700, letterSpacing: "0.14em" }}>AI SMART ROAD</div>
              <div style={{ color: "#e0f4ff", fontSize: "0.7rem", fontWeight: 700, letterSpacing: "0.14em" }}>SURVEILLANCE</div>
            </div>
          </div>

          {/* heading */}
          <h2 style={{ margin: "0 0 8px", color: "#e0f4ff", fontSize: "1.9rem", fontWeight: 800, letterSpacing: "-0.03em" }}>
            {!initialized ? "Chargement…" : "Connexion"}
          </h2>
          <p style={{ margin: "0 0 32px", color: "#7a92a8", fontSize: "0.88rem", lineHeight: 1.5 }}>
            {!initialized
              ? "Vérification de la session Keycloak…"
              : "Accédez à votre espace de supervision routière."}
          </p>

          {/* errors */}
          {error && (
            <div style={{
              marginBottom: 16, padding: "10px 14px",
              background: "rgba(185,54,74,0.2)",
              border: "1px solid rgba(215,75,94,0.4)",
              borderRadius: 8, color: "#ffd1d5", fontSize: "0.82rem",
            }}>
              Keycloak ne répond pas : {error}
            </div>
          )}
          {authenticated && (
            <div style={{
              marginBottom: 16, padding: "10px 14px",
              background: "rgba(185,54,74,0.2)",
              border: "1px solid rgba(215,75,94,0.4)",
              borderRadius: 8, color: "#ffd1d5", fontSize: "0.82rem",
            }}>
              Le compte {user?.username} ne possède pas un rôle autorisé.
            </div>
          )}

          {/* CTA button */}
          <button
            onClick={() => void (authenticated ? logout() : login())}
            disabled={!initialized}
            style={{
              width: "100%",
              padding: "14px 20px",
              background: initialized
                ? "linear-gradient(90deg, #0066ff, #00d4ff)"
                : "rgba(0,212,255,0.2)",
              border: "none",
              borderRadius: 10,
              color: initialized ? "#050a12" : "#7a92a8",
              fontSize: "0.95rem",
              fontWeight: 800,
              cursor: initialized ? "pointer" : "default",
              boxShadow: initialized ? "0 0 24px rgba(0,212,255,0.4)" : "none",
              transition: "all 0.2s ease",
              letterSpacing: "0.01em",
            }}
          >
            {!initialized
              ? "Vérification en cours…"
              : authenticated
                ? "Se déconnecter"
                : "Se connecter avec Keycloak →"}
          </button>

          {/* footer note */}
          <p style={{ marginTop: 20, color: "#4a6070", fontSize: "0.78rem", textAlign: "center" }}>
            Accès sécurisé via le realm SmartRoad
          </p>

          {/* roles */}
          <p style={{ marginTop: 8, color: "#2a4055", fontSize: "0.72rem", textAlign: "center", letterSpacing: "0.1em", fontWeight: 600 }}>
            ADMIN · REPORT_MANAGER · OPERATOR
          </p>
        </section>
      </div>
    </main>
  );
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
