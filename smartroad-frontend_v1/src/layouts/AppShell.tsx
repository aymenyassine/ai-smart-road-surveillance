import { useRef, useState } from "react";
import { NavLink, Outlet, useLocation, Navigate } from "react-router-dom";
import {
  Activity, BarChart3, ClipboardList, LogOut, Menu, X,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { SmartRoadRole } from "../auth/roles";
import { SmartRoadBrand } from "../components/SmartRoadBrand";

type NavItem = { path: string; label: string; icon: typeof Activity };

const NAV_ADMIN: NavItem[] = [
  { path: "/centre",       label: "Centre de contrôle", icon: Activity      },
  { path: "/signalements", label: "Signalements",        icon: ClipboardList },
  { path: "/analytique",   label: "Analytique",          icon: BarChart3     },
];

const NAV_OPERATOR: NavItem[] = [
  { path: "/centre",     label: "Centre de contrôle", icon: Activity  },
  { path: "/analytique", label: "Analytique",          icon: BarChart3 },
];

const NAV_MANAGER: NavItem[] = [
  { path: "/signalements", label: "Signalements", icon: ClipboardList },
];

const PAGE_TITLES: Record<string, string> = {
  "/centre":       "Centre de contrôle",
  "/signalements": "Signalements",
  "/analytique":   "Analytique",
};

export function AppShell() {
  const { user, logout, hasRole, authenticated, initialized } = useAuth();
  const { pathname } = useLocation();
  const drawerRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  if (!initialized) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100vh", color: "var(--text-muted)", fontSize: 13 }}>
      Chargement de la session…
    </div>
  );

  if (!authenticated) return <Navigate to="/login" replace />;

  const navItems = hasRole(SmartRoadRole.ADMIN)
    ? NAV_ADMIN
    : hasRole(SmartRoadRole.OPERATOR)
    ? NAV_OPERATOR
    : NAV_MANAGER;

  const currentLabel = PAGE_TITLES[pathname] ?? "";
  const roleLabel = hasRole(SmartRoadRole.ADMIN)
    ? "Administration"
    : hasRole(SmartRoadRole.OPERATOR)
    ? "Opérations"
    : "Gestion des signalements";

  function openDrawer() {
    drawerRef.current?.showModal();
    setOpen(true);
  }
  function closeDrawer() {
    drawerRef.current?.close();
    setOpen(false);
  }

  return (
    <div className="sr-app">
      {/* ── Header ───────────────────────────────────────── */}
      <header className="sr-app-header">
        <div className="sr-header-start">
          <button
            className="sr-menu-button"
            onClick={openDrawer}
            aria-label="Ouvrir le menu"
            aria-expanded={open}
            aria-controls="sr-nav-drawer"
          >
            <Menu size={20} strokeWidth={1.8} />
          </button>
          <SmartRoadBrand />
          <span className="sr-header-divider" />
          <span className="sr-current-page">{currentLabel}</span>
        </div>

        <div className="sr-header-account">
          {user?.username && (
            <span className="sr-account-name">{user.username}</span>
          )}
          <button
            className="sr-logout"
            onClick={() => void logout()}
            aria-label="Se déconnecter"
          >
            <LogOut size={17} strokeWidth={1.8} />
            <span>Déconnexion</span>
          </button>
        </div>
      </header>

      {/* ── Drawer nav ───────────────────────────────────── */}
      <dialog
        id="sr-nav-drawer"
        ref={drawerRef}
        className="sr-nav-dialog"
        aria-label="Navigation SmartRoad"
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            const box = e.currentTarget.getBoundingClientRect();
            if (
              e.clientX < box.left || e.clientX > box.right ||
              e.clientY < box.top  || e.clientY > box.bottom
            ) closeDrawer();
          }
        }}
      >
        <div className="sr-drawer-inner">
          <div className="sr-drawer-header">
            <SmartRoadBrand />
            <button className="sr-menu-button" onClick={closeDrawer} aria-label="Fermer le menu">
              <X size={20} strokeWidth={1.8} />
            </button>
          </div>

          <p className="sr-nav-label">{roleLabel}</p>

          <nav className="sr-drawer-nav" aria-label="Navigation principale">
            {navItems.map(({ path, label, icon: Icon }) => (
              <NavLink
                key={path}
                to={path}
                onClick={closeDrawer}
                className={({ isActive }) => `sr-nav-link${isActive ? " is-active" : ""}`}
              >
                <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>

          {/* Footer utilisateur */}
          <div style={{
            marginTop: "auto",
            padding: "16px 11px 0",
            borderTop: "1px solid var(--border)",
          }}>
            <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 8 }}>
              <strong style={{ display: "block", color: "var(--text)" }}>{user?.username}</strong>
              <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{roleLabel}</span>
            </div>
            <button
              className="sr-logout"
              style={{ width: "100%", justifyContent: "center" }}
              onClick={() => { closeDrawer(); void logout(); }}
            >
              <LogOut size={16} strokeWidth={1.8} />
              <span>Déconnexion</span>
            </button>
          </div>
        </div>
      </dialog>

      {/* ── Page content ─────────────────────────────────── */}
      <main className="sr-page-content">
        <Outlet />
      </main>
    </div>
  );
}
