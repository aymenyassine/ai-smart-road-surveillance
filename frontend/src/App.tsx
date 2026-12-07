import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { LogIn, LogOut, ShieldCheck, ShieldAlert } from "lucide-react";
import { useAuth } from "./auth/AuthContext";
import { SmartRoadRole } from "./auth/roles";
import { AlertsLivePanel } from "./components/AlertsLivePanel";
import { CameraMap } from "./components/CameraMap";
import { apiClient } from "./lib/api";

type HealthResponse = {
  status: string;
  service: string;
  timestamp?: string;
  onnxruntime_version?: string;
};

type MeResponse = {
  username: string;
  sub?: string;
  email?: string;
  roles: SmartRoadRole[];
  issuer?: string;
  audience?: string[];
  clientId?: string;
};

export default function App() {
  const {
    initialized,
    authenticated,
    error: authError,
    user,
    login,
    logout,
    hasRole,
    keycloakUrl,
    realm,
    clientId,
  } = useAuth();

  const canViewCameras =
    authenticated &&
    (hasRole(SmartRoadRole.OPERATOR) ||
      hasRole(SmartRoadRole.REPORT_MANAGER) ||
      hasRole(SmartRoadRole.ADMIN));

  const canViewAlerts =
    authenticated &&
    (hasRole(SmartRoadRole.OPERATOR) || hasRole(SmartRoadRole.ADMIN));

  const backend = useQuery<HealthResponse>({
    queryKey: ["backend-health"],
    queryFn: async () => (await axios.get<HealthResponse>("/api/v1/health")).data,
    retry: false,
  });

  const aiWorker = useQuery<HealthResponse>({
    queryKey: ["ai-worker-health"],
    queryFn: async () => (await axios.get<HealthResponse>("/ai/health")).data,
    retry: false,
  });

  const me = useQuery<MeResponse>({
    queryKey: ["backend-me", user?.sub],
    queryFn: async () => (await apiClient.get<MeResponse>("/me")).data,
    enabled: authenticated,
    retry: false,
  });

  return (
    <div className="min-h-screen bg-slate-50 p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-rose-800">
              EMSI Casablanca — PFA
            </p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">
              AI Smart Road Surveillance
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Environnement React 19 + TypeScript + Tailwind CSS 4 + Keycloak PKCE.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {!initialized ? (
              <span className="text-xs text-slate-500">Initialisation SSO...</span>
            ) : authenticated ? (
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <LogOut className="h-4 w-4" />
                Déconnexion
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void login()}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800"
              >
                <LogIn className="h-4 w-4" />
                Connexion Keycloak
              </button>
            )}
          </div>
        </header>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-700">
              Identité Keycloak ({realm} / {clientId})
            </h2>
            <span className="text-xs text-slate-500">{keycloakUrl}</span>
          </div>

          {authError && (
            <p className="mt-2 flex items-center gap-2 text-sm font-medium text-amber-600">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              {authError}
            </p>
          )}

          {initialized && !authenticated && !authError && (
            <p className="mt-2 text-sm text-slate-600">
              Non connecté. Cliquez sur <strong>Connexion Keycloak</strong> pour ouvrir
              le flux OIDC + PKCE (<code>S256</code>).
            </p>
          )}

          {authenticated && user && (
            <div className="mt-3 space-y-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                <span className="font-semibold text-slate-900">{user.username}</span>
                {user.email && <span className="text-slate-500">({user.email})</span>}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {user.roles.length > 0 ? (
                  user.roles.map((role) => (
                    <span
                      key={role}
                      className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700"
                    >
                      {role}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-amber-600">
                    Aucun rôle Smart Road attribué dans Keycloak
                  </span>
                )}
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <p className="font-semibold text-slate-700">
                  Vérification JWT par le backend (<code>GET /api/v1/me</code>)
                </p>
                {me.isLoading && <p className="mt-1 text-slate-500">Vérification du jeton...</p>}
                {me.isError && (
                  <p className="mt-1 font-medium text-rose-700">
                    Échec de validation côté backend (vérifier que Spring Boot est démarré et que le jeton contient l&apos;audience <code>smartroad-api</code>).
                  </p>
                )}
                {me.data && (
                  <p className="mt-1 text-emerald-700">
                    Jeton validé — émetteur <code>{me.data.issuer}</code>, audience{" "}
                    <code>{me.data.audience?.join(", ")}</code>, rôles{" "}
                    <code>{me.data.roles.join(", ") || "aucun"}</code>.
                  </p>
                )}
              </div>
            </div>
          )}
        </section>

        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-700">
              Backend Spring Boot (:8080)
            </h2>
            <p className="mt-2 text-sm">
              {backend.isLoading && "Vérification..."}
              {backend.isError && (
                <span className="font-medium text-amber-600">
                  Hors ligne — lancer <code>mvn spring-boot:run</code> dans <code>backend/</code>
                </span>
              )}
              {backend.data && (
                <span className="font-semibold text-emerald-600">
                  EN LIGNE ({backend.data.status})
                </span>
              )}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-700">
              Worker IA FastAPI / ONNX (:8001)
            </h2>
            <p className="mt-2 text-sm">
              {aiWorker.isLoading && "Vérification..."}
              {aiWorker.isError && (
                <span className="font-medium text-amber-600">
                  Hors ligne — lancer <code>docker compose up -d</code>
                </span>
              )}
              {aiWorker.data && (
                <span className="font-semibold text-emerald-600">
                  EN LIGNE (ONNX Runtime {aiWorker.data.onnxruntime_version})
                </span>
              )}
            </p>
          </div>
        </section>

        {canViewCameras && <CameraMap />}

        {canViewAlerts && <AlertsLivePanel enabled={canViewAlerts} />}
      </div>
    </div>
  );
}
