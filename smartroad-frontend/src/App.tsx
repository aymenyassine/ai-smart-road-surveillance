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

const G = {
  canvas:  "#f5f5f1",
  surface: "#ffffff",
  border:  "#e0e4de",
  text:    "#202c29",
  muted:   "#697570",
  accent:  "#176c5a",
  accentBg:"#e8f2ec",
  accentBd:"#d5e6d9",
  red:     "#b94d45",
  redBg:   "#f9eae6",
};

function LoginPage() {
  const { initialized, authenticated, error, login, logout, user } = useAuth();

  if (authenticated) {
    if (user?.roles.includes(SmartRoadRole.ADMIN))          return <Navigate to="/admin/dashboard"         replace />;
    if (user?.roles.includes(SmartRoadRole.REPORT_MANAGER)) return <Navigate to="/manager/signalements"    replace />;
    if (user?.roles.includes(SmartRoadRole.OPERATOR))       return <Navigate to="/operator/supervision"    replace />;
  }

  return (
    <main className="login-split" style={{ minHeight:"100vh", display:"grid", gridTemplateColumns:"1fr 460px", fontFamily:"Inter,'Segoe UI',sans-serif" }}>

      {/* ── Gauche — hero vert sombre ───────────────────────── */}
      <div className="login-hero" style={{ position:"relative", overflow:"hidden", display:"flex", flexDirection:"column", justifyContent:"center", padding:"60px 72px", background:"linear-gradient(145deg,#0f2318 0%,#1a3d28 50%,#0d1f14 100%)" }}>
        <svg style={{ position:"absolute", inset:0, width:"100%", height:"100%", opacity:0.12 }} viewBox="0 0 800 600" preserveAspectRatio="xMidYMid slice">
          {([[120,80],[300,40],[500,120],[680,60],[760,200],[600,280],[420,340],[200,300],[60,200],[340,200],[560,400],[150,440],[700,420]] as [number,number][]).map(([x,y],i) => <circle key={i} cx={x} cy={y} r="4" fill="#43e3a4"/>)}
          {([[[120,80],[300,40]],[[300,40],[500,120]],[[500,120],[680,60]],[[680,60],[760,200]],[[760,200],[600,280]],[[600,280],[420,340]],[[420,340],[200,300]],[[200,300],[60,200]],[[60,200],[120,80]],[[300,40],[340,200]],[[340,200],[420,340]],[[340,200],[200,300]],[[500,120],[600,280]],[[560,400],[700,420]],[[150,440],[200,300]],[[560,400],[420,340]]] as [number,number][][]).map(([[x1,y1],[x2,y2]],i) => <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#43e3a4" strokeWidth="1"/>)}
        </svg>
        <div style={{ position:"absolute", bottom:0, left:0, right:0, height:"40%", background:"linear-gradient(to top,rgba(10,30,18,.9),transparent)", pointerEvents:"none" }}/>

        <div style={{ position:"relative", zIndex:1 }}>
          <div style={{ marginBottom:36 }}>
            <img src="/logo.png" alt="SmartRoad" style={{ height:48, width:"auto", filter:"brightness(0) invert(1)", opacity:0.9 }} />
          </div>
          <h1 style={{ margin:"0 0 16px", fontSize:"clamp(2.4rem,4vw,3.4rem)", fontWeight:800, lineHeight:1.1, letterSpacing:"-0.03em", color:"#e8f4ee" }}>
            La route,<br/><span style={{ color:"#43e3a4" }}>plus intelligente.</span>
          </h1>
          <p style={{ margin:"0 0 36px", color:"#7aaa90", fontSize:"1rem", maxWidth:400, lineHeight:1.65 }}>
            Surveillez le réseau routier en temps réel grâce à l'intelligence artificielle.
          </p>
          <div style={{ display:"flex", gap:10, flexWrap:"wrap" }}>
            {[{ icon:"📷", label:"Détection en temps réel" },{ icon:"⚠️", label:"Alertes prioritaires" },{ icon:"🖥", label:"Vue centralisée" }].map(({ icon, label }) => (
              <div key={label} style={{ display:"flex", alignItems:"center", gap:8, padding:"9px 14px", background:"rgba(67,227,164,.1)", border:"1px solid rgba(67,227,164,.25)", borderRadius:9, color:"#c5edd8", fontSize:"0.82rem", fontWeight:600 }}>
                <span>{icon}</span><span>{label}</span>
              </div>
            ))}
          </div>
          <div style={{ marginTop:40, color:"#4a7a62", fontSize:"0.75rem", letterSpacing:"0.1em", fontWeight:600 }}>ADMIN · REPORT_MANAGER · OPERATOR</div>
        </div>
      </div>

      {/* ── Droite — carte connexion ────────────────────────── */}
      <div className="login-panel" style={{ display:"flex", alignItems:"center", justifyContent:"center", padding:"40px", background:G.canvas, borderLeft:`1px solid ${G.border}` }}>
        <section style={{ width:"100%", maxWidth:360 }}>
          <div style={{ marginBottom:36 }}>
            <img src="/logo.png" alt="SmartRoad" style={{ height:40, width:"auto" }} />
          </div>

          <h2 style={{ margin:"0 0 6px", color:G.text, fontSize:"1.75rem", fontWeight:730, letterSpacing:"-0.04em" }}>
            {!initialized ? "Chargement…" : "Connexion"}
          </h2>
          <p style={{ margin:"0 0 28px", color:G.muted, fontSize:"0.88rem", lineHeight:1.55 }}>
            {!initialized ? "Vérification de la session Keycloak…" : "Accédez à votre espace de supervision routière."}
          </p>

          {error && <div style={{ marginBottom:16, padding:"10px 13px", background:G.redBg, border:"1px solid #e8c0bc", borderRadius:8, color:G.red, fontSize:"0.82rem" }}>Keycloak ne répond pas : {error}</div>}
          {authenticated && <div style={{ marginBottom:16, padding:"10px 13px", background:G.redBg, border:"1px solid #e8c0bc", borderRadius:8, color:G.red, fontSize:"0.82rem" }}>Le compte {user?.username} ne possède pas un rôle autorisé.</div>}

          <button onClick={() => void (authenticated ? logout() : login())} disabled={!initialized} style={{ width:"100%", padding:"13px 20px", background:initialized ? G.accent : G.accentBg, border:"none", borderRadius:10, color:initialized ? "#fff" : G.muted, fontSize:"0.95rem", fontWeight:700, cursor:initialized ? "pointer" : "default", boxShadow:initialized ? "0 2px 12px #176c5a28" : "none", display:"flex", alignItems:"center", justifyContent:"center", gap:8 }}>
            {!initialized ? "Vérification…" : authenticated ? "Se déconnecter" : "Se connecter avec Keycloak →"}
          </button>

          <p style={{ marginTop:18, color:G.muted, fontSize:"0.78rem", textAlign:"center" }}>Accès sécurisé via le realm SmartRoad</p>
          <p style={{ marginTop:6, color:"#b0bab7", fontSize:"0.7rem", textAlign:"center", letterSpacing:"0.1em", fontWeight:600 }}>ADMIN · REPORT_MANAGER · OPERATOR</p>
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
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />

        <Route element={<RequireAdmin />}>
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard"    element={<AdminDashboardPage />} />
            <Route path="supervision"  element={<AdminSupervisionPage />} />
            <Route path="signalements" element={<AdminSignalementsPage />} />
            <Route path="history"      element={<AdminHistoryPage />} />
            <Route path="simulation"   element={<AdminSimulationPage />} />
            <Route path="cameras"      element={<AdminCamerasPage />} />
            <Route path="ai-worker"    element={<AiWorkerPage />} />
          </Route>
        </Route>

        <Route element={<RequireManager />}>
          <Route path="/manager" element={<ManagerLayout />}>
            <Route index element={<Navigate to="signalements" replace />} />
            <Route path="signalements" element={<ManagerSignalementsPage />} />
            <Route path="nouveau"      element={<ManagerNouveauSignalementPage />} />
          </Route>
        </Route>

        <Route element={<RequireOperator />}>
          <Route path="/operator" element={<OperatorLayout />}>
            <Route index element={<Navigate to="supervision" replace />} />
            <Route path="supervision" element={<OperatorSupervisionPage />} />
            <Route path="historique"  element={<OperatorHistoriquePage />} />
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
