import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { SmartRoadRole } from "../auth/roles";

const managerNavigation = [
  ["/manager/signalements", "Signalements", "▤"],
  ["/manager/nouveau", "Nouveau signalement", "＋"],
] as const;

export function ManagerLayout() {
  const { user, logout, hasRole } = useAuth();
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  if (!hasRole(SmartRoadRole.REPORT_MANAGER)) {
    return <main className="access-denied"><section className="panel">
      <span className="eyebrow">ACCÈS REFUSÉ</span><h1>Cette console est réservée au gestionnaire des signalements.</h1>
      <p>Le compte connecté ne possède pas le rôle REPORT_MANAGER dans Keycloak.</p>
      <button className="button secondary" onClick={() => void logout()}>Changer de compte</button>
    </section></main>;
  }

  return <div className="app-shell" data-theme={theme}>
    <aside className="sidebar">
      <div>
        <div className="brand"><span className="brand-mark">S</span><span>SmartRoad<small>CASABLANCA</small></span></div>
        <div className="sidebar-section"><span className="eyebrow">GESTION SIGNALEMENTS</span>
          <nav aria-label="Navigation gestionnaire">
            {managerNavigation.map(([path, label, icon]) => <NavLink className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`} key={path} to={path}>
              <span className="nav-symbol" aria-hidden="true">{icon}</span>{label}
            </NavLink>)}
          </nav>
        </div>
      </div>
      <div className="sidebar-note"><span className="status-dot" />Session Keycloak<small>{user?.username ?? "Gestionnaire"}</small></div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <div><span className="eyebrow">AI SMART ROAD SURVEILLANCE</span><span className="topbar-location">Surveillance multi-zones</span></div>
        <div className="topbar-actions"><span className="account-name">{user?.username}</span><button className="button secondary" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>Thème {theme === "dark" ? "clair" : "sombre"}</button><button className="button secondary" onClick={() => void logout()}>Déconnexion</button></div>
      </header>
      <main className="page-content"><Outlet /></main>
    </div>
  </div>;
}

const operatorNavigation = [
  ["/operator/supervision", "Supervision & alertes", "◉"],
  ["/operator/historique", "Historique & statistiques", "▥"],
] as const;

export function OperatorLayout() {
  const { user, logout, hasRole } = useAuth();
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  if (!hasRole(SmartRoadRole.OPERATOR)) {
    return <main className="access-denied"><section className="panel">
      <span className="eyebrow">ACCÈS REFUSÉ</span><h1>Cette console est réservée à l'opérateur de surveillance.</h1>
      <p>Le compte connecté ne possède pas le rôle OPERATOR dans Keycloak.</p>
      <button className="button secondary" onClick={() => void logout()}>Changer de compte</button>
    </section></main>;
  }

  return <div className="app-shell" data-theme={theme}>
    <aside className="sidebar">
      <div>
        <div className="brand"><span className="brand-mark">S</span><span>SmartRoad<small>CASABLANCA</small></span></div>
        <div className="sidebar-section"><span className="eyebrow">CONSOLE OPÉRATEUR</span>
          <nav aria-label="Navigation opérateur">
            {operatorNavigation.map(([path, label, icon]) => <NavLink className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`} key={path} to={path}>
              <span className="nav-symbol" aria-hidden="true">{icon}</span>{label}
            </NavLink>)}
          </nav>
        </div>
      </div>
      <div className="sidebar-note"><span className="status-dot" />Session Keycloak<small>{user?.username ?? "Opérateur"}</small></div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <div><span className="eyebrow">AI SMART ROAD SURVEILLANCE</span><span className="topbar-location">Surveillance multi-zones</span></div>
        <div className="topbar-actions"><span className="account-name">{user?.username}</span><button className="button secondary" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>Thème {theme === "dark" ? "clair" : "sombre"}</button><button className="button secondary" onClick={() => void logout()}>Déconnexion</button></div>
      </header>
      <main className="page-content"><Outlet /></main>
    </div>
  </div>;
}

const adminNavigation = [
  ["/admin/dashboard", "Vue générale", "◫"],
  ["/admin/supervision", "Supervision & alertes", "◉"],
  ["/admin/signalements", "Signalements", "▤"],
  ["/admin/history", "Historique & statistiques", "▥"],
  ["/admin/simulation", "Simulation", "▷"],
  ["/admin/cameras", "Caméras", "⌖"],
  ["/admin/ai-worker", "Worker IA", "⌘"],
] as const;

export function AdminLayout() {
  const { user, logout, hasRole } = useAuth();
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  if (!hasRole(SmartRoadRole.ADMIN)) {
    return <main className="access-denied"><section className="panel">
      <span className="eyebrow">ACCÈS REFUSÉ</span><h1>Cette console est réservée à l’administrateur.</h1>
      <p>Le compte connecté ne possède pas le rôle ADMIN dans Keycloak.</p>
      <button className="button secondary" onClick={() => void logout()}>Changer de compte</button>
    </section></main>;
  }

  return <div className="app-shell" data-theme={theme}>
    <aside className="sidebar">
      <div>
        <div className="brand"><span className="brand-mark">S</span><span>SmartRoad<small>CASABLANCA</small></span></div>
        <div className="sidebar-section"><span className="eyebrow">CONSOLE ADMIN</span>
          <nav aria-label="Navigation administrateur">
            {adminNavigation.map(([path, label, icon]) => <NavLink className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`} key={path} to={path}>
              <span className="nav-symbol" aria-hidden="true">{icon}</span>{label}
            </NavLink>)}
          </nav>
        </div>
      </div>
      <div className="sidebar-note"><span className="status-dot" />Session Keycloak<small>{user?.username ?? "Administrateur"}</small></div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <div><span className="eyebrow">AI SMART ROAD SURVEILLANCE</span><span className="topbar-location">Surveillance multi-zones</span></div>
        <div className="topbar-actions"><span className="account-name">{user?.username}</span><button className="button secondary" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>Thème {theme === "dark" ? "clair" : "sombre"}</button><button className="button secondary" onClick={() => void logout()}>Déconnexion</button></div>
      </header>
      <main className="page-content"><Outlet /></main>
    </div>
  </div>;
}
