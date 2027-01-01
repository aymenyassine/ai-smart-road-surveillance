import { ArrowRight, Camera, LogOut, Moon, Radio, ShieldAlert, Sun } from "lucide-react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { SmartRoadRole } from "../auth/roles";
import { Button } from "../components/ui/Button";
import { ErrorAlert } from "../components/ui/FeedbackStates";
import { Panel, PanelBody, PanelFooter, PanelHeader } from "../components/ui/Panel";
import { useTheme } from "../theme/ThemeContext";

interface CapabilityRow {
  readonly index: string;
  readonly title: string;
  readonly description: string;
  readonly icon: typeof Camera;
}

const CAPABILITIES: readonly CapabilityRow[] = [
  {
    index: "01",
    title: "Capture virtuelle",
    description:
      "Ingestion continue des clichés simulés et extraction OCR des plaques minéralogiques.",
    icon: Camera,
  },
  {
    index: "02",
    title: "Rapprochement signalements",
    description:
      "Comparaison déterministe des véhicules détectés avec les avis de recherche actifs.",
    icon: ShieldAlert,
  },
  {
    index: "03",
    title: "Flux temps réel STOMP",
    description:
      "Diffusion instantanée des alertes prioritaires vers les postes d'arbitrage opérateur.",
    icon: Radio,
  },
];

export function LoginPage() {
  const { initialized, authenticated, error, login, logout, user } = useAuth();
  const { theme, toggleTheme } = useTheme();

  if (authenticated) {
    if (user?.roles.includes(SmartRoadRole.ADMIN)) {
      return <Navigate to="/admin/dashboard" replace />;
    }
    if (user?.roles.includes(SmartRoadRole.REPORT_MANAGER)) {
      return <Navigate to="/manager/signalements" replace />;
    }
    if (user?.roles.includes(SmartRoadRole.OPERATOR)) {
      return <Navigate to="/operator/supervision" replace />;
    }
  }

  const nextThemeLabel =
    theme === "dark" ? "Activer le thème clair" : "Activer le thème sombre";

  return (
    <main className="grid min-h-dvh grid-cols-1 bg-background text-foreground lg:grid-cols-12">
      {/* Colonne éditoriale et télémétrie (7/12 sur desktop, en-tête compact sur mobile) */}
      <section
        aria-label="Présentation de la plateforme"
        className="login-introduction relative flex flex-col justify-between border-b border-border bg-muted/30 px-6 py-8 sm:px-10 sm:py-10 lg:col-span-7 lg:border-e lg:border-b-0 lg:px-14 lg:py-14"
      >
        <div className="flex items-center justify-between gap-4 border-b border-border pb-5">
          <span className="type-eyebrow text-muted-foreground">
            CASABLANCA · MAÂRIF — SURVEILLANCE ROUTIÈRE
          </span>
          <span className="hidden font-mono text-[11px] text-muted-foreground tabular-nums sm:inline">
            SMARTROAD OPS
          </span>
        </div>

        <div className="my-8 space-y-5 lg:my-auto lg:py-12">
          <p className="type-display max-w-[18ch] text-foreground">
            Supervision routière assistée par IA
          </p>
          <p className="max-w-[58ch] text-sm leading-relaxed text-muted-foreground text-pretty sm:text-base">
            Plateforme de lecture automatisée de plaques, de rapprochement avec les
            signalements actifs et d&apos;arbitrage opérateur en temps réel.
          </p>

          <ul className="mt-8 grid grid-cols-1 gap-px border border-border bg-border">
            {CAPABILITIES.map(({ index, title, description, icon: Icon }) => (
              <li
                key={index}
                className="grid grid-cols-[auto_1fr] items-start gap-4 bg-background px-4 py-3.5 sm:px-5 sm:py-4"
              >
                <div className="flex items-center gap-3 pt-0.5">
                  <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
                    {index}
                  </span>
                  <span
                    className="flex size-8 items-center justify-center rounded-md border border-border bg-card text-foreground"
                    aria-hidden="true"
                  >
                    <Icon className="size-4" />
                  </span>
                </div>
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-semibold text-foreground">{title}</p>
                  <p className="text-xs leading-relaxed text-muted-foreground text-pretty">
                    {description}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="hidden border-t border-border pt-5 lg:flex lg:items-center lg:justify-between">
          <span className="font-mono text-xs text-muted-foreground">
            PIPELINE VIDÉO · OCR · AUDIT MÉTIER
          </span>
          <span className="font-mono text-xs text-muted-foreground">
            ACCÈS RESTREINT PAR RÔLE
          </span>
        </div>
      </section>

      {/* Colonne d'authentification (5/12 sur desktop) */}
      <section
        aria-label="Authentification"
        className="login-authentication relative flex flex-col justify-between px-6 py-8 sm:px-10 lg:col-span-5 lg:px-12 lg:py-10"
      >
        <div className="flex items-center justify-end">
          <Button
            type="button"
            variant="secondary"
            size="icon"
            onClick={toggleTheme}
            aria-label={nextThemeLabel}
            title={nextThemeLabel}
          >
            {theme === "dark" ? (
              <Sun className="size-4" aria-hidden="true" />
            ) : (
              <Moon className="size-4" aria-hidden="true" />
            )}
          </Button>
        </div>

        <div className="mx-auto my-8 w-full max-w-md lg:my-auto">
          <Panel density="comfortable">
            <PanelHeader>
              <div className="flex items-center gap-3">
                <div
                  className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border-strong bg-primary text-sm font-bold text-primary-foreground"
                  aria-hidden="true"
                >
                  SR
                </div>
                <div className="min-w-0">
                  <p className="type-eyebrow text-primary">AI SMART ROAD</p>
                  <p className="type-eyebrow text-muted-foreground">SURVEILLANCE</p>
                </div>
              </div>
            </PanelHeader>

            <PanelBody className="space-y-6">
              <div className="space-y-1.5">
                <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground text-balance">
                  {!initialized ? "Chargement…" : "Connexion"}
                </h1>
                <p className="text-sm leading-relaxed text-muted-foreground text-pretty">
                  {!initialized
                    ? "Vérification de la session Keycloak en cours…"
                    : "Authentifiez-vous pour accéder à votre console de supervision."}
                </p>
              </div>

              {error && (
                <ErrorAlert
                  title="Erreur d'authentification"
                  message={`Keycloak ne répond pas : ${error}`}
                />
              )}

              {authenticated && (
                <ErrorAlert
                  title="Rôle non autorisé"
                  message={`Le compte ${user?.username ?? "utilisateur"} ne possède pas un rôle autorisé.`}
                />
              )}

              <Button
                type="button"
                variant="primary"
                loading={!initialized}
                onClick={() => void (authenticated ? logout() : login())}
                className="min-h-11 w-full text-sm"
              >
                {!initialized ? (
                  "Vérification en cours…"
                ) : authenticated ? (
                  <>
                    <LogOut className="size-4 shrink-0" aria-hidden="true" />
                    <span>Se déconnecter</span>
                  </>
                ) : (
                  <>
                    <span>Se connecter avec Keycloak</span>
                    <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                  </>
                )}
              </Button>
            </PanelBody>

            <PanelFooter className="justify-center">
              <p className="text-center font-mono text-[11px] text-muted-foreground">
                Keycloak PKCE S256 · ADMIN · REPORT_MANAGER · OPERATOR
              </p>
            </PanelFooter>
          </Panel>
        </div>

        <div className="text-center lg:text-end">
          <span className="font-mono text-[11px] text-muted-foreground">
            Realm SmartRoad
          </span>
        </div>
      </section>
    </main>
  );
}
