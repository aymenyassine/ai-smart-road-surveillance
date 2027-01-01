import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  Camera,
  FileWarning,
  LayoutDashboard,
  LogIn,
  LogOut,
  Moon,
  Radio,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  fetchAiWorkerHealth,
  fetchBackendHealth,
  type HealthResponse,
} from "./api/system";
import { useAuth } from "./auth/AuthContext";
import { SmartRoadRole } from "./auth/roles";
import { AlertsLivePanel } from "./components/AlertsLivePanel";
import { CameraMap } from "./components/CameraMap";
import { HistoryStatsPanel } from "./components/HistoryStatsPanel";
import { SignalementsPanel } from "./components/SignalementsPanel";
import { SimulationPanel } from "./components/SimulationPanel";

enum AppTab {
  SUPERVISION = "SUPERVISION",
  SIGNALEMENTS = "SIGNALEMENTS",
  HISTORY_STATS = "HISTORY_STATS",
  SIMULATION = "SIMULATION",
}

interface TabConfig {
  id: AppTab;
  label: string;
  allowedRoles: readonly SmartRoadRole[];
}

const APP_TABS: readonly TabConfig[] = [
  {
    id: AppTab.SUPERVISION,
    label: "Centre de contrôle",
    allowedRoles: [SmartRoadRole.OPERATOR, SmartRoadRole.ADMIN],
  },
  {
    id: AppTab.SIGNALEMENTS,
    label: "Véhicules recherchés",
    allowedRoles: [
      SmartRoadRole.REPORT_MANAGER,
      SmartRoadRole.ADMIN,
      SmartRoadRole.OPERATOR,
    ],
  },
  {
    id: AppTab.HISTORY_STATS,
    label: "Passages et statistiques",
    allowedRoles: [
      SmartRoadRole.OPERATOR,
      SmartRoadRole.REPORT_MANAGER,
      SmartRoadRole.ADMIN,
    ],
  },
  {
    id: AppTab.SIMULATION,
    label: "Simulation",
    allowedRoles: [SmartRoadRole.ADMIN],
  },
];

function tabIcon(tab: AppTab, size = 15) {
  const cls = `w-[${size}px] h-[${size}px]`;
  switch (tab) {
    case AppTab.SUPERVISION:
      return <LayoutDashboard size={size} className={cls} />;
    case AppTab.SIGNALEMENTS:
      return <FileWarning size={size} className={cls} />;
    case AppTab.HISTORY_STATS:
      return <BarChart3 size={size} className={cls} />;
    case AppTab.SIMULATION:
      return <Activity size={size} className={cls} />;
  }
}

function tabPageTitle(tab: AppTab): string {
  switch (tab) {
    case AppTab.SUPERVISION:
      return "Centre de contrôle";
    case AppTab.SIGNALEMENTS:
      return "Véhicules recherchés";
    case AppTab.HISTORY_STATS:
      return "Passages et statistiques";
    case AppTab.SIMULATION:
      return "Pilotage simulation";
  }
}

function tabDesc(tab: AppTab): string {
  switch (tab) {
    case AppTab.SUPERVISION:
      return "Vue opérationnelle des caméras et alertes en direct.";
    case AppTab.SIGNALEMENTS:
      return "Gestion des signalements de véhicules surveillés.";
    case AppTab.HISTORY_STATS:
      return "Historique des détections et indicateurs clés.";
    case AppTab.SIMULATION:
      return "Démarrage et suivi des runs de simulation SUMO.";
  }
}

function HealthDot({ query }: { query: { isLoading: boolean; isError: boolean; data?: HealthResponse } }) {
  if (query.isLoading) {
    return (
      <span className="topbar-status">
        <span className="dot" />
        Vérification...
      </span>
    );
  }
  if (query.isError || !query.data) {
    return (
      <span className="topbar-status offline">
        <span className="dot" />
        Hors ligne
      </span>
    );
  }
  return (
    <span className="topbar-status online">
      <span className="dot" />
      En ligne
    </span>
  );
}

export default function App() {
  const {
    initialized,
    authenticated,
    user,
    login,
    logout,
    hasRole,
  } = useAuth();

  const [selectedTab, setSelectedTab] = useState<AppTab | null>(null);
  const [showAuthInfo, setShowAuthInfo] = useState(false);
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem("smartroad-theme") === "dark");

  useMemo(() => {
    document.documentElement.dataset.theme = darkMode ? "dark" : "light";
    localStorage.setItem("smartroad-theme", darkMode ? "dark" : "light");
  }, [darkMode]);

  const authorizedTabs = useMemo<TabConfig[]>(() => {
    if (!authenticated) return [];
    return APP_TABS.filter((tab) =>
      tab.allowedRoles.some((role) => hasRole(role))
    );
  }, [authenticated, hasRole]);

  const activeTab = useMemo<AppTab | null>(() => {
    if (authorizedTabs.length === 0) return null;
    if (selectedTab !== null && authorizedTabs.some((t) => t.id === selectedTab))
      return selectedTab;
    return authorizedTabs[0].id;
  }, [authorizedTabs, selectedTab]);

  const backend = useQuery<HealthResponse>({
    queryKey: ["backend-health"],
    queryFn: fetchBackendHealth,
    retry: false,
  });

  const aiWorker = useQuery<HealthResponse>({
    queryKey: ["ai-worker-health"],
    queryFn: fetchAiWorkerHealth,
    retry: false,
  });

  const initials = user
    ? user.username.slice(0, 2).toUpperCase()
    : "OP";

  return (
    <>
      {/* ── Sidebar ── */}
      <aside className="sidebar">
        {/* Logo */}
        <div className="sidebar-logo">
          <div className="sidebar-logo-icon">
            <Camera size={15} color="#fff" />
          </div>
          <div>
            <div className="sidebar-logo-text">SmartRoad</div>
            <div className="sidebar-logo-sub">Casablanca</div>
          </div>
        </div>

        {/* Nav section label */}
        <div className="sidebar-section">
          <div className="sidebar-section-label">Espace opérateur</div>
        </div>

        {/* Nav items */}
        <nav className="sidebar-nav">
          {!authenticated ? (
            <div style={{ padding: "12px 8px", color: "var(--color-text-muted)", fontSize: 12 }}>
              Connectez-vous pour accéder aux modules.
            </div>
          ) : authorizedTabs.length === 0 ? (
            <div style={{ padding: "12px 8px", color: "var(--color-text-muted)", fontSize: 12 }}>
              Aucun module autorisé pour ce rôle.
            </div>
          ) : (
            authorizedTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`sidebar-nav-item${activeTab === tab.id ? " active" : ""}`}
                onClick={() => setSelectedTab(tab.id)}
              >
                {tabIcon(tab.id)}
                {tab.label}
              </button>
            ))
          )}
        </nav>

        {/* Footer — health */}
        <div className="sidebar-footer" style={{ fontSize: 11, color: "var(--color-text-secondary)" }}>
          <div className="health-row" style={{ padding: "6px 0", marginBottom: 0 }}>
            <span className="health-service">
              Backend <small>:8080</small>
            </span>
            <HealthDot query={backend} />
          </div>
          <div className="health-row" style={{ padding: "6px 0", marginBottom: 0 }}>
            <span className="health-service">
              AI Worker <small>:8001</small>
            </span>
            <HealthDot query={aiWorker} />
          </div>
        </div>
      </aside>

      {/* ── Main area ── */}
      <main className="app-main">
        {/* Top bar */}
        <header className="app-topbar">
          <div className="topbar-breadcrumb">
            <span>Casablanca</span>
            <span className="sep">/</span>
            <span className="crumb-active">
              {activeTab ? tabPageTitle(activeTab) : "Accueil"}
            </span>
          </div>

          <div className="topbar-right">
            <button type="button" className="btn btn-default btn-sm" onClick={() => setDarkMode((value) => !value)} aria-label="Changer de thème">
              <Moon size={13} /> {darkMode ? "Clair" : "Sombre"}
            </button>
            {!initialized ? (
              <span style={{ fontSize: 12, color: "var(--color-text-muted)" }}>
                Initialisation SSO…
              </span>
            ) : authenticated && user ? (
              <>
                <button
                  type="button"
                  className="user-chip"
                  onClick={() => setShowAuthInfo((v) => !v)}
                  title="Informations du compte"
                >
                  <div className="user-avatar">{initials}</div>
                  <span>{user.username}</span>
                  <ShieldCheck size={13} style={{ color: "#10b981", marginLeft: 2 }} />
                </button>
                <button
                  type="button"
                  className="btn btn-default"
                  style={{ padding: "5px 11px" }}
                  onClick={() => void logout()}
                >
                  <LogOut size={13} />
                  Déconnexion
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void login()}
              >
                <LogIn size={13} />
                Connexion
              </button>
            )}
          </div>
        </header>

        {/* Auth info panel (toggled) */}
        {showAuthInfo && authenticated && user && (
          <div
            style={{
              background: "#fff",
              borderBottom: "1px solid var(--color-border)",
              padding: "14px 24px",
              display: "flex",
              alignItems: "flex-start",
              gap: 20,
              flexWrap: "wrap",
              position: "relative",
            }}
          >
            <button
              type="button"
              className="btn btn-default btn-sm"
              style={{ position: "absolute", top: 12, right: 16 }}
              onClick={() => setShowAuthInfo(false)}
              aria-label="Fermer"
            >
              <X size={12} />
            </button>
            <div>
              <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 4 }}>
                Utilisateur
              </div>
              <div style={{ fontWeight: 600, fontSize: 13 }}>{user.username}</div>
              {user.email && (
                <div style={{ fontSize: 11, color: "var(--color-text-secondary)" }}>
                  {user.email}
                </div>
              )}
            </div>
            <div>
              <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 4 }}>
                Rôles
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                {user.roles.length > 0 ? (
                  user.roles.map((r) => (
                    <span key={r} className="badge badge-actif">{r}</span>
                  ))
                ) : (
                  <span style={{ fontSize: 12, color: "#b45309" }}>Aucun rôle SmartRoad</span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Page content */}
        <div className="page-content">
          {!authenticated ? (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                height: "calc(100vh - 120px)",
                gap: 16,
                textAlign: "center",
              }}
            >
              <div
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: 14,
                  background: "var(--color-accent-light)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Radio size={26} style={{ color: "var(--color-accent)" }} />
              </div>
              <div>
                <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 6 }}>
                  Centre de mobilité SmartRoad
                </div>
                <div style={{ fontSize: 13, color: "var(--color-text-secondary)", maxWidth: 320 }}>
                  Supervisez le trafic, gérez les signalements et pilotez la simulation depuis un seul espace.
                </div>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                style={{ padding: "8px 20px", fontSize: 13 }}
                onClick={() => void login()}
              >
                <LogIn size={14} />
                Connexion avec Keycloak
              </button>
            </div>
          ) : activeTab !== null ? (
            <>
              <div className="page-header">
                <div className="page-eyebrow">Centre de mobilité</div>
                <div className="page-title">{tabPageTitle(activeTab)}</div>
                <div className="page-desc">{tabDesc(activeTab)}</div>
              </div>

              {activeTab === AppTab.SUPERVISION && (
                <div className="space-y">
                  <CameraMap />
                  <AlertsLivePanel enabled />
                </div>
              )}

              {activeTab === AppTab.SIGNALEMENTS && <SignalementsPanel />}

              {activeTab === AppTab.HISTORY_STATS && <HistoryStatsPanel />}

              {activeTab === AppTab.SIMULATION && <SimulationPanel />}
            </>
          ) : null}
        </div>
      </main>
    </>
  );
}
