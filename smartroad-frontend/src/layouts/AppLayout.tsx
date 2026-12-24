import {
  Cpu,
  FileWarning,
  History,
  LayoutGrid,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plus,
  Radar,
  ShieldAlert,
  Sun,
  UserPlus,
  Video,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { SmartRoadRole } from "../auth/roles";
import { Button } from "../components/ui/Button";
import {
  Panel,
  PanelBody,
  PanelHeader,
  PanelTitle,
} from "../components/ui/Panel";
import { StatusBadge } from "../components/ui/StatusBadge";
import { cn } from "../lib/cn";
import { useTheme } from "../theme/ThemeContext";

interface WorkspaceNavItem {
  readonly path: string;
  readonly label: string;
  readonly icon: LucideIcon;
}

interface RoleWorkspaceShellProps {
  readonly requiredRole: SmartRoadRole;
  readonly roleLabel: string;
  readonly fallbackAccountLabel: string;
  readonly accessDeniedTitle: string;
  readonly accessDeniedDescription: string;
  readonly navAriaLabel: string;
  readonly navigationItems: readonly WorkspaceNavItem[];
}

function RoleWorkspaceShell({
  requiredRole,
  roleLabel,
  fallbackAccountLabel,
  accessDeniedTitle,
  accessDeniedDescription,
  navAriaLabel,
  navigationItems,
}: RoleWorkspaceShellProps) {
  const { user, logout, hasRole } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const sidebarId = useId();
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!mobileNavOpen) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        setMobileNavOpen(false);
        mobileMenuButtonRef.current?.focus();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileNavOpen]);

  if (!hasRole(requiredRole)) {
    return (
      <main
        id="main-content"
        tabIndex={-1}
        data-theme={theme}
        className="flex min-h-dvh items-center justify-center bg-background p-4 text-foreground focus:outline-hidden sm:p-6"
      >
        <Panel className="w-full max-w-lg" tone="default">
          <PanelHeader>
            <div className="flex items-center gap-2">
              <StatusBadge tone="danger" dot>
                ACCÈS REFUSÉ
              </StatusBadge>
            </div>
            <PanelTitle className="mt-1">{accessDeniedTitle}</PanelTitle>
          </PanelHeader>
          <PanelBody className="space-y-5">
            <div className="flex items-start gap-3">
              <ShieldAlert
                className="mt-0.5 size-5 shrink-0 text-destructive"
                aria-hidden="true"
              />
              <p className="text-sm leading-relaxed text-muted-foreground text-pretty">
                {accessDeniedDescription}
              </p>
            </div>
            <div className="flex justify-end">
              <Button variant="secondary" onClick={() => void logout()}>
                <LogOut className="size-3.5 shrink-0" aria-hidden="true" />
                Changer de compte
              </Button>
            </div>
          </PanelBody>
        </Panel>
      </main>
    );
  }

  const displayName = user?.username ?? fallbackAccountLabel;

  return (
    <div
      data-theme={theme}
      className="flex h-dvh w-full overflow-hidden bg-background text-foreground"
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-2 focus:z-50 focus:inline-flex focus:min-h-10 focus:items-center focus:rounded-md focus:border focus:border-border focus:bg-card focus:px-3 focus:text-sm focus:font-medium focus:text-foreground focus:outline-hidden focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background"
      >
        Aller au contenu
      </a>

      {mobileNavOpen && (
        <div
          aria-hidden="true"
          onClick={() => setMobileNavOpen(false)}
          className="fixed inset-0 z-30 bg-background/80 backdrop-blur-xs lg:hidden"
        />
      )}

      <aside
        id={sidebarId}
        aria-label="Barre latérale"
        className={cn(
          "fixed inset-y-0 start-0 z-40 flex h-full w-[244px] shrink-0 flex-col justify-between border-e border-border bg-card transition-[transform,width] duration-200 motion-reduce:transition-none lg:static lg:z-auto lg:translate-x-0",
          mobileNavOpen ? "translate-x-0" : "-translate-x-full",
          isCollapsed ? "lg:w-[68px]" : "lg:w-[244px]",
        )}
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
          <div
            className={cn(
              "flex h-14 shrink-0 items-center justify-between border-b border-border px-4",
              isCollapsed && "lg:justify-center lg:px-2",
            )}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                aria-hidden="true"
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-primary/10 font-mono text-sm font-bold text-primary"
              >
                S
              </span>
              <div className={cn("min-w-0", isCollapsed && "lg:sr-only")}>
                <div className="truncate text-sm font-semibold tracking-tight text-foreground">
                  SmartRoad
                </div>
                <div className="truncate font-mono text-[10px] tracking-widest text-muted-foreground uppercase">
                  CASABLANCA
                </div>
              </div>
            </div>

            <Button
              variant="ghost"
              size="icon"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Fermer le menu de navigation"
              className="lg:hidden"
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>

          <div className="flex-1 space-y-2 p-2.5">
            <div
              className={cn(
                "px-2.5 pt-1 pb-1 font-mono text-[10px] font-semibold tracking-widest text-muted-foreground uppercase",
                isCollapsed && "lg:sr-only",
              )}
            >
              {roleLabel}
            </div>

            <nav aria-label={navAriaLabel}>
              <ul className="space-y-1" role="list">
                {navigationItems.map(({ path, label, icon: Icon }) => (
                  <li key={path}>
                    <NavLink
                      to={path}
                      title={isCollapsed ? label : undefined}
                      onClick={() => setMobileNavOpen(false)}
                      className={({ isActive }) =>
                        cn(
                          "group flex min-h-10 w-full items-center gap-3 rounded-md border px-2.5 py-2 text-start text-sm font-medium transition-colors duration-150 outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card pointer-coarse:min-h-11 motion-reduce:transition-none",
                          isCollapsed && "lg:justify-center lg:px-0",
                          isActive
                            ? "border-primary/25 bg-primary/10 text-primary"
                            : "border-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                        )
                      }
                    >
                      <Icon className="size-4 shrink-0" aria-hidden="true" />
                      <span
                        className={cn(
                          "min-w-0 flex-1 truncate",
                          isCollapsed && "lg:sr-only",
                        )}
                      >
                        {label}
                      </span>
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
        </div>

        <div
          className={cn(
            "shrink-0 border-t border-border bg-surface-subtle p-3",
            isCollapsed && "lg:flex lg:justify-center lg:px-2",
          )}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden="true"
              className="size-2 shrink-0 rounded-full bg-success"
            />
            <div className={cn("min-w-0", isCollapsed && "lg:sr-only")}>
              <div className="truncate text-xs font-medium text-foreground">
                Session Keycloak
              </div>
              <div className="truncate font-mono text-[11px] text-muted-foreground">
                {displayName}
              </div>
            </div>
          </div>
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <Button
              ref={mobileMenuButtonRef}
              variant="ghost"
              size="icon"
              onClick={() => setMobileNavOpen((open) => !open)}
              aria-expanded={mobileNavOpen}
              aria-controls={sidebarId}
              aria-label={
                mobileNavOpen
                  ? "Fermer le menu de navigation"
                  : "Ouvrir le menu de navigation"
              }
              className="lg:hidden"
            >
              {mobileNavOpen ? (
                <X className="size-4" aria-hidden="true" />
              ) : (
                <Menu className="size-4" aria-hidden="true" />
              )}
            </Button>

            <Button
              variant="ghost"
              size="icon"
              onClick={() => setIsCollapsed((collapsed) => !collapsed)}
              aria-expanded={!isCollapsed}
              aria-controls={sidebarId}
              aria-label={
                isCollapsed
                  ? "Déplier la barre latérale"
                  : "Replier la barre latérale"
              }
              title={
                isCollapsed
                  ? "Déplier la barre latérale"
                  : "Replier la barre latérale"
              }
              className="hidden lg:inline-flex"
            >
              {isCollapsed ? (
                <PanelLeftOpen className="size-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="size-4" aria-hidden="true" />
              )}
            </Button>

            <div className="min-w-0">
              <div className="truncate font-mono text-[10px] font-semibold tracking-widest text-muted-foreground uppercase">
                AI SMART ROAD SURVEILLANCE
              </div>
              <div className="truncate text-sm font-medium text-foreground">
                Surveillance multi-zones
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {user?.username && (
              <span className="hidden truncate font-mono text-xs text-muted-foreground sm:inline">
                {user.username}
              </span>
            )}

            <Button
              variant="secondary"
              size="sm"
              onClick={toggleTheme}
              aria-label={
                theme === "dark"
                  ? "Passer au thème clair"
                  : "Passer au thème sombre"
              }
              title={
                theme === "dark"
                  ? "Passer au thème clair"
                  : "Passer au thème sombre"
              }
            >
              {theme === "dark" ? (
                <Sun className="size-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Moon className="size-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="hidden md:inline">
                {theme === "dark" ? "Clair" : "Sombre"}
              </span>
            </Button>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => void logout()}
              aria-label="Déconnexion"
            >
              <LogOut className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Déconnexion</span>
            </Button>
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="min-w-0 flex-1 overflow-y-auto overscroll-contain scroll-pt-16 bg-background focus:outline-hidden"
        >
          <div className="mx-auto max-w-[1440px] p-4 sm:p-6 lg:p-8">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}

const managerNavigation: readonly WorkspaceNavItem[] = [
  { path: "/manager/signalements", label: "Signalements", icon: FileWarning },
  { path: "/manager/nouveau", label: "Nouveau signalement", icon: Plus },
];

export function ManagerLayout() {
  return (
    <RoleWorkspaceShell
      requiredRole={SmartRoadRole.REPORT_MANAGER}
      roleLabel="GESTION SIGNALEMENTS"
      fallbackAccountLabel="Gestionnaire"
      accessDeniedTitle="Cette console est réservée au gestionnaire des signalements."
      accessDeniedDescription="Le compte connecté ne possède pas le rôle REPORT_MANAGER dans Keycloak."
      navAriaLabel="Navigation gestionnaire"
      navigationItems={managerNavigation}
    />
  );
}

const operatorNavigation: readonly WorkspaceNavItem[] = [
  { path: "/operator/supervision", label: "Supervision & alertes", icon: Radar },
  {
    path: "/operator/historique",
    label: "Historique & statistiques",
    icon: History,
  },
];

export function OperatorLayout() {
  return (
    <RoleWorkspaceShell
      requiredRole={SmartRoadRole.OPERATOR}
      roleLabel="CONSOLE OPÉRATEUR"
      fallbackAccountLabel="Opérateur"
      accessDeniedTitle="Cette console est réservée à l'opérateur de surveillance."
      accessDeniedDescription="Le compte connecté ne possède pas le rôle OPERATOR dans Keycloak."
      navAriaLabel="Navigation opérateur"
      navigationItems={operatorNavigation}
    />
  );
}

const adminNavigation: readonly WorkspaceNavItem[] = [
  { path: "/admin/dashboard", label: "Vue générale", icon: LayoutGrid },
  { path: "/admin/supervision", label: "Supervision & alertes", icon: Radar },
  { path: "/admin/signalements", label: "Signalements", icon: FileWarning },
  {
    path: "/admin/history",
    label: "Historique & statistiques",
    icon: History,
  },
  { path: "/admin/simulation", label: "Simulation", icon: Play },
  { path: "/admin/cameras", label: "Caméras", icon: Video },
  { path: "/admin/users", label: "Utilisateurs", icon: UserPlus },
  { path: "/admin/ai-worker", label: "Worker IA", icon: Cpu },
];

export function AdminLayout() {
  return (
    <RoleWorkspaceShell
      requiredRole={SmartRoadRole.ADMIN}
      roleLabel="CONSOLE ADMIN"
      fallbackAccountLabel="Administrateur"
      accessDeniedTitle="Cette console est réservée à l’administrateur."
      accessDeniedDescription="Le compte connecté ne possède pas le rôle ADMIN dans Keycloak."
      navAriaLabel="Navigation administrateur"
      navigationItems={adminNavigation}
    />
  );
}
