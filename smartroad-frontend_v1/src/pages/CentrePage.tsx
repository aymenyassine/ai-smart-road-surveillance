/**
 * Centre de contrôle — page principale SmartRoad.
 * Supervision, simulation, caméras et analyse vidéo sur une seule page.
 * Les panneaux secondaires (simulation, caméras, analyse) s'ouvrent en slide-over.
 */
import { lazy, Suspense, useCallback, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity, Camera,
  ChevronLeft, ChevronRight,
  Pause, Play, RotateCcw, Square, Video, X, Wifi, WifiOff,
} from "lucide-react";
import { CameraMap } from "../components/CameraMap";
import { AlertsLivePanel } from "../components/AlertsLivePanel";
import { StatusBadge } from "../components/ui/StatusBadge";
import { useAuth } from "../auth/AuthContext";
import { SmartRoadRole } from "../auth/roles";
import { useAlertStream } from "../hooks/useAlertStream";
import {
  fetchSimulationRuns, fetchSimulationStatus,
  pauseSimulation, resumeSimulation, startSimulation, stopSimulation,
} from "../api/simulation";
import { fetchCameras, createCamera, updateCamera, type CameraWriteRequest } from "../api/cameras";
import { fetchAiWorkerHealth } from "../api/system";
import { fetchDashboardStats } from "../api/stats";
import { analyzeCapture } from "../api/aiWorker";
import { extractApiErrorMessage, formatDateTime } from "../lib/formatters";
import { SIMULATION_STATE_LABELS, SIMULATION_STATE_STYLES } from "../lib/labels";
import { SimulationState, AlertType, type AlertListItemResponse, type AlertDetailResponse, type SimulationRunResponse, type PageResponse, type CameraResponse } from "../types/domain";
import { AlertDecisionModal } from "../components/AlertDecisionModal";

const UrgentAlertPopup = lazy(() =>
  import("../components/UrgentAlertPopup").then(m => ({ default: m.UrgentAlertPopup }))
);

const AI_BASE_URL = import.meta.env.VITE_AI_WORKER_BASE_URL ?? "/ai";

// ── Types panneau latéral ────────────────────────────────────
type Panel = "simulation" | "cameras" | "ai-worker" | null;

// ── Slide-over container ─────────────────────────────────────
function SlideOver({
  title, open, onClose, children,
}: {
  title: string; open: boolean; onClose: () => void; children: React.ReactNode;
}) {
  return (
    <>
      {/* Backdrop */}
      {open && (
        <div
          onClick={onClose}
          style={{
            position: "fixed", inset: 0, zIndex: 50,
            background: "rgba(21,37,26,.35)",
            backdropFilter: "blur(2px)",
          }}
        />
      )}
      {/* Panel */}
      <aside
        aria-hidden={!open}
        style={{
          position: "fixed", top: 0, right: 0, bottom: 0,
          width: "min(480px, 95vw)",
          zIndex: 60,
          background: "var(--surface)",
          borderLeft: "1px solid var(--border)",
          boxShadow: "-8px 0 32px rgba(0,0,0,.12)",
          transform: open ? "translateX(0)" : "translateX(100%)",
          transition: "transform .22s ease",
          display: "flex", flexDirection: "column",
          overflowY: "auto",
        }}
      >
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "14px 18px", borderBottom: "1px solid var(--border)",
          position: "sticky", top: 0, background: "var(--surface)", zIndex: 1,
        }}>
          <span style={{ fontSize: 14, fontWeight: 650, color: "var(--text)" }}>{title}</span>
          <button
            onClick={onClose}
            className="sr-menu-button"
            aria-label="Fermer le panneau"
          >
            <X size={18} strokeWidth={1.8} />
          </button>
        </div>
        <div style={{ padding: "18px", flex: 1 }}>{children}</div>
      </aside>
    </>
  );
}

// ── Panneau Simulation ───────────────────────────────────────
function SimulationPanelContent() {
  const queryClient = useQueryClient();
  const [scenario, setScenario] = useState("maarif-casablanca");
  const [page, setPage] = useState(0);
  const [actionError, setActionError] = useState<string | null>(null);

  const statusQuery = useQuery<SimulationRunResponse>({
    queryKey: ["simulation-status"],
    queryFn: fetchSimulationStatus,
    refetchInterval: 5000,
  });
  const runsQuery = useQuery<PageResponse<SimulationRunResponse>>({
    queryKey: ["simulation-runs", page],
    queryFn: () => fetchSimulationRuns({ page, size: 8 }),
  });

  const inv = () => {
    setActionError(null);
    void queryClient.invalidateQueries({ queryKey: ["simulation-status"] });
    void queryClient.invalidateQueries({ queryKey: ["simulation-runs"] });
  };
  const err = (e: unknown, msg: string) => setActionError(extractApiErrorMessage(e, msg));

  const startM  = useMutation({ mutationFn: () => startSimulation({ scenario: scenario.trim() }), onSuccess: inv, onError: e => err(e, "Impossible de démarrer.") });
  const pauseM  = useMutation({ mutationFn: pauseSimulation,  onSuccess: inv, onError: e => err(e, "Impossible de mettre en pause.") });
  const resumeM = useMutation({ mutationFn: resumeSimulation, onSuccess: inv, onError: e => err(e, "Impossible de reprendre.") });
  const stopM   = useMutation({ mutationFn: stopSimulation,   onSuccess: inv, onError: e => err(e, "Impossible d'arrêter.") });

  const run   = statusQuery.data;
  const state = run?.etat ?? SimulationState.STOPPED;
  const busy  = startM.isPending || pauseM.isPending || resumeM.isPending || stopM.isPending;

  const canStart  = state === SimulationState.STOPPED && scenario.trim().length > 0;
  const canPause  = state === SimulationState.RUNNING;
  const canResume = state === SimulationState.PAUSED;
  const canStop   = state === SimulationState.RUNNING || state === SimulationState.PAUSED;

  const runsPage = runsQuery.data;
  const runs = runsPage?.content ?? [];

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {/* Statut actuel */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
        {[
          { label: "Scénario", value: run?.scenario ?? "—" },
          { label: "Démarré",  value: formatDateTime(run?.startedAt ?? null) },
          { label: "Arrêté",   value: formatDateTime(run?.stoppedAt ?? null) },
        ].map(({ label, value }) => (
          <div key={label} style={{ padding: "10px 12px", background: "var(--canvas)", border: "1px solid var(--border)", borderRadius: "var(--radius)", fontSize: 12 }}>
            <div style={{ color: "var(--text-muted)", marginBottom: 3, fontSize: 11 }}>{label}</div>
            <div style={{ fontWeight: 600, color: "var(--text)", wordBreak: "break-all" }}>{value}</div>
          </div>
        ))}
      </div>

      {/* État + erreur */}
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>État :</span>
        <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${SIMULATION_STATE_STYLES[state]}`}>
          {SIMULATION_STATE_LABELS[state]}
        </span>
      </div>
      {actionError && <p className="inline-error">{actionError}</p>}

      {/* Scénario */}
      <label style={{ display: "grid", gap: 5, fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>
        Nom du scénario
        <input
          type="text"
          maxLength={100}
          disabled={state !== SimulationState.STOPPED || busy}
          value={scenario}
          onChange={e => setScenario(e.target.value)}
          placeholder="Ex. maarif-casablanca"
          style={{ padding: "8px 10px", border: "1px solid var(--border)", borderRadius: "var(--radius)", fontSize: 13, background: state !== SimulationState.STOPPED ? "var(--canvas)" : "var(--surface)", color: "var(--text)" }}
        />
      </label>

      {/* Boutons */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className="button primary" disabled={!canStart || busy} onClick={() => startM.mutate()}>
          <Play size={14} /> Démarrer
        </button>
        <button className="button" style={{ borderColor: "#fde68a", background: "#fffbeb", color: "#92400e" }} disabled={!canPause || busy} onClick={() => pauseM.mutate()}>
          <Pause size={14} /> Pause
        </button>
        <button className="button secondary" disabled={!canResume || busy} onClick={() => resumeM.mutate()}>
          <RotateCcw size={14} /> Reprendre
        </button>
        <button className="button" style={{ borderColor: "#fecaca", background: "#fef2f2", color: "#991b1b" }} disabled={!canStop || busy} onClick={() => stopM.mutate()}>
          <Square size={14} /> Arrêter
        </button>
      </div>

      {/* Historique runs */}
      {runs.length > 0 && (
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".08em", textTransform: "uppercase", color: "var(--text-muted)", marginBottom: 8 }}>
            Historique des runs
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>ID</th><th>Scénario</th><th>État</th><th>Démarré</th>
                </tr>
              </thead>
              <tbody>
                {runs.map(r => (
                  <tr key={r.id ?? r.scenario}>
                    <td style={{ fontFamily: "monospace" }}>#{r.id ?? "—"}</td>
                    <td>{r.scenario ?? "—"}</td>
                    <td>
                      <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${SIMULATION_STATE_STYLES[r.etat]}`}>
                        {SIMULATION_STATE_LABELS[r.etat]}
                      </span>
                    </td>
                    <td>{formatDateTime(r.startedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {runsPage && runsPage.totalPages > 1 && (
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 6, marginTop: 8 }}>
              <button className="button secondary" style={{ padding: "4px 10px", fontSize: 11 }} disabled={runsPage.first} onClick={() => setPage(p => Math.max(0, p - 1))}>
                <ChevronLeft size={12} /> Précédent
              </button>
              <button className="button secondary" style={{ padding: "4px 10px", fontSize: 11 }} disabled={runsPage.last} onClick={() => setPage(p => p + 1)}>
                Suivant <ChevronRight size={12} />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Panneau Caméras ──────────────────────────────────────────
interface CameraFormState {
  id: string; nom: string; latitude: string; longitude: string;
  hauteur: string; yaw: string; pitch: string; fov: string; active: boolean;
}
const emptyCamForm: CameraFormState = {
  id: "", nom: "", latitude: "33.5861", longitude: "-7.6328",
  hauteur: "6", yaw: "0", pitch: "-10", fov: "70", active: true,
};
function formFromCamera(c: CameraResponse): CameraFormState {
  return { id: c.id, nom: c.nom, latitude: String(c.latitude), longitude: String(c.longitude), hauteur: String(c.hauteur), yaw: String(c.yaw), pitch: String(c.pitch), fov: String(c.fov), active: c.active };
}
function toCameraRequest(f: CameraFormState): CameraWriteRequest {
  return { nom: f.nom.trim(), latitude: +f.latitude, longitude: +f.longitude, hauteur: +f.hauteur, yaw: +f.yaw, pitch: +f.pitch, fov: +f.fov, active: f.active };
}

function CamerasPanelContent() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<CameraFormState | null>(null);
  const [formError, setFormError] = useState("");

  const cameras = useQuery({ queryKey: ["admin-cameras", false], queryFn: () => fetchCameras(false) });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["admin-cameras"] });
    void qc.invalidateQueries({ queryKey: ["cameras"] });
  };
  const createM = useMutation({ mutationFn: (f: CameraFormState) => createCamera({ ...toCameraRequest(f), id: f.id.trim() }), onSuccess: () => { refresh(); setEditing(null); setFormError(""); } });
  const updateM = useMutation({ mutationFn: (f: CameraFormState) => updateCamera(f.id, toCameraRequest(f)), onSuccess: () => { refresh(); setEditing(null); setFormError(""); } });
  const pending = createM.isPending || updateM.isPending;
  const isExisting = (f: CameraFormState) => cameras.data?.some(c => c.id === f.id) ?? false;

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editing) return;
    const mutation = isExisting(editing) ? updateM : createM;
    mutation.mutate(editing, { onError: err => setFormError(err instanceof Error ? err.message : "Erreur.") });
  }

  if (editing) {
    return (
      <form onSubmit={submit} style={{ display: "grid", gap: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 13, fontWeight: 650, color: "var(--text)" }}>
            {isExisting(editing) ? `Modifier ${editing.id}` : "Nouvelle caméra"}
          </span>
          <button type="button" className="button secondary" style={{ padding: "4px 10px", fontSize: 12 }} onClick={() => setEditing(null)}>Annuler</button>
        </div>
        <label style={{ display: "grid", gap: 4, fontSize: 11, fontWeight: 600, color: "var(--text-secondary)" }}>
          ID
          <input required maxLength={64} disabled={isExisting(editing)} value={editing.id}
            onChange={e => setEditing({ ...editing, id: e.target.value })}
            style={{ padding: "7px 9px", border: "1px solid var(--border)", borderRadius: "var(--radius)", fontSize: 13, background: isExisting(editing) ? "var(--canvas)" : "var(--surface)", color: "var(--text)" }} />
        </label>
        <label style={{ display: "grid", gap: 4, fontSize: 11, fontWeight: 600, color: "var(--text-secondary)" }}>
          Nom
          <input required maxLength={100} value={editing.nom} onChange={e => setEditing({ ...editing, nom: e.target.value })}
            style={{ padding: "7px 9px", border: "1px solid var(--border)", borderRadius: "var(--radius)", fontSize: 13, color: "var(--text)", background: "var(--surface)" }} />
        </label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          {([
            ["Latitude", "latitude", -90, 90],
            ["Longitude", "longitude", -180, 180],
            ["Hauteur (m)", "hauteur", 0.1, 100],
            ["Orientation (°)", "yaw", -360, 360],
            ["Inclinaison (°)", "pitch", -90, 90],
            ["Champ de vision (°)", "fov", 10, 179],
          ] as [string, keyof CameraFormState, number, number][]).map(([label, field, min, max]) => (
            <label key={field} style={{ display: "grid", gap: 4, fontSize: 11, fontWeight: 600, color: "var(--text-secondary)" }}>
              {label}
              <input type="number" min={min} max={max} step="any" value={editing[field] as string}
                onChange={e => setEditing({ ...editing, [field]: e.target.value })}
                style={{ padding: "7px 9px", border: "1px solid var(--border)", borderRadius: "var(--radius)", fontSize: 13, color: "var(--text)", background: "var(--surface)" }} />
            </label>
          ))}
        </div>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
          <input type="checkbox" checked={editing.active} onChange={e => setEditing({ ...editing, active: e.target.checked })} style={{ accentColor: "var(--accent)" }} />
          Caméra active
        </label>
        {formError && <p className="inline-error">{formError}</p>}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button type="button" className="button secondary" onClick={() => setEditing(null)}>Annuler</button>
          <button type="submit" className="button primary" disabled={pending}>{pending ? "Enregistrement…" : "Enregistrer"}</button>
        </div>
      </form>
    );
  }

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button className="button primary" onClick={() => { setEditing({ ...emptyCamForm }); setFormError(""); }}>
          + Ajouter
        </button>
      </div>
      {cameras.isLoading && <p style={{ color: "var(--text-muted)", fontSize: 13 }}>Chargement…</p>}
      {cameras.isError  && <p className="inline-error">Impossible de charger les caméras.</p>}
      {cameras.data && (
        <div className="table-scroll">
          <table>
            <thead><tr><th>ID</th><th>Nom</th><th>État</th><th></th></tr></thead>
            <tbody>
              {cameras.data.map(c => (
                <tr key={c.id}>
                  <td style={{ fontFamily: "monospace", fontSize: 11 }}>{c.id}</td>
                  <td>{c.nom}</td>
                  <td><StatusBadge tone={c.active ? "success" : "neutral"}>{c.active ? "Active" : "Inactive"}</StatusBadge></td>
                  <td><button className="table-action" onClick={() => setEditing(formFromCamera(c))}>Modifier</button></td>
                </tr>
              ))}
              {cameras.data.length === 0 && <tr><td colSpan={4} style={{ color: "var(--text-muted)", textAlign: "center", padding: 20 }}>Aucune caméra</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Panneau Analyse vidéo ────────────────────────────────────
function AiWorkerPanelContent() {
  const worker  = useQuery({ queryKey: ["ai-worker-health"], queryFn: fetchAiWorkerHealth, refetchInterval: 10000, retry: false });
  const cameras = useQuery({ queryKey: ["ai-worker-cameras"], queryFn: () => fetchCameras(true), retry: false });
  const [cameraId, setCameraId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [sendToBackend, setSendToBackend] = useState(true);
  const analyze = useMutation({
    mutationFn: () => {
      const cam = cameraId || cameras.data?.[0]?.id;
      if (!file) throw new Error("Choisis une image JPEG.");
      if (!cam)  throw new Error("Aucune caméra active disponible.");
      return analyzeCapture(file, cam, sendToBackend);
    },
  });
  const selectedCam = cameraId || cameras.data?.[0]?.id || "";
  const result = analyze.data;

  const models: [string, boolean | undefined][] = [
    ["Véhicules",         worker.data?.vehicle_model_loaded],
    ["Plaques",           worker.data?.plate_model_loaded],
    ["Classification",    worker.data?.classifier_model_loaded],
    ["Caractères arabes", worker.data?.arabic_letter_model_loaded],
    ["Pont MQTT",         worker.data?.mqtt_bridge_enabled],
    ["Consommateur",      worker.data?.ingestion_worker_enabled],
  ];

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {/* Statut global */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ fontSize: 13, fontWeight: 650 }}>Service d'analyse</span>
        <StatusBadge tone={worker.data?.status === "ok" ? "success" : "warning"}>
          {worker.isLoading ? "Vérification…" : worker.data?.status === "ok" ? "En ligne" : "Indisponible"}
        </StatusBadge>
      </div>

      {/* Modèles */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        {models.map(([label, loaded]) => (
          <div key={label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 10px", background: "var(--canvas)", border: "1px solid var(--border)", borderRadius: "var(--radius)", fontSize: 12 }}>
            <span style={{ color: "var(--text-secondary)" }}>{label}</span>
            <StatusBadge tone={loaded ? "success" : "warning"}>{loaded ? "OK" : "—"}</StatusBadge>
          </div>
        ))}
      </div>

      {/* Flux MJPEG */}
      {selectedCam && (
        <div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".08em", textTransform: "uppercase", color: "var(--text-muted)" }}>Flux caméra</span>
            <select
              value={selectedCam}
              onChange={e => setCameraId(e.target.value)}
              style={{ padding: "5px 8px", border: "1px solid var(--border)", borderRadius: "var(--radius)", fontSize: 12, background: "var(--surface)", color: "var(--text)" }}
            >
              {(cameras.data ?? []).map(c => <option key={c.id} value={c.id}>{c.nom}</option>)}
            </select>
          </div>
          <img
            key={selectedCam}
            src={`${AI_BASE_URL}/api/v1/stream/${encodeURIComponent(selectedCam)}`}
            alt={`Flux caméra ${selectedCam}`}
            style={{ display: "block", width: "100%", maxHeight: 220, objectFit: "contain", background: "#0d1a1f", borderRadius: "var(--radius)", border: "1px solid var(--border)" }}
          />
        </div>
      )}

      {/* Analyser une capture */}
      <form onSubmit={e => { e.preventDefault(); analyze.mutate(); }} style={{ display: "grid", gap: 10 }}>
        <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".08em", textTransform: "uppercase", color: "var(--text-muted)" }}>Analyser une image</div>
        <label style={{ display: "grid", gap: 4, fontSize: 11, fontWeight: 600, color: "var(--text-secondary)" }}>
          Image JPEG
          <input type="file" accept="image/jpeg,.jpg,.jpeg" onChange={e => { setFile(e.target.files?.[0] ?? null); analyze.reset(); }} style={{ fontSize: 12 }} />
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
          <input type="checkbox" checked={sendToBackend} onChange={e => setSendToBackend(e.target.checked)} style={{ accentColor: "var(--accent)" }} />
          Transmettre au backend
        </label>
        <button type="submit" className="button primary" disabled={analyze.isPending || !file || !selectedCam}>
          {analyze.isPending ? "Analyse…" : "Analyser"}
        </button>
        {analyze.isError && <p className="inline-error">{analyze.error instanceof Error ? analyze.error.message : "Erreur."}</p>}
        {result && (
          <div style={{ padding: "12px", background: "var(--canvas)", border: "1px solid var(--border)", borderRadius: "var(--radius)", fontSize: 12 }}>
            <strong style={{ display: "block", marginBottom: 4 }}>{result.analysis.matricule_lu || "Plaque non lue"}</strong>
            <span style={{ color: "var(--text-secondary)" }}>{result.analysis.categorie_ia} · {result.analysis.couleur_ia}</span>
            <StatusBadge tone={result.backend?.alert ? "warning" : "success"} >
              {result.backend?.alert ? `Alerte ${result.backend.alert.type_alerte}` : "Transmis"}
            </StatusBadge>
          </div>
        )}
      </form>
    </div>
  );
}

// ── KPI strip ────────────────────────────────────────────────
function KpiStrip() {
  const stats = useQuery({ queryKey: ["dashboard-stats"], queryFn: fetchDashboardStats, refetchInterval: 30000 });
  const { status: wsStatus } = useAlertStream({ enabled: true, onAlert: () => {} });
  const d = stats.data;

  const items = [
    { label: "Détections",          value: d?.totalDetections ?? "—", color: "var(--accent)" },
    { label: "Alertes actives",      value: d?.alertesByStatus.newAlerts ?? "—", color: "#d97706" },
    { label: "Alertes en examen",    value: d?.alertesByStatus.underReview ?? "—", color: "#7c3aed" },
    { label: "Signalements actifs",  value: d?.activeSignalements ?? "—", color: "#dc2626" },
  ];

  return (
    <div style={{
      display: "grid",
      gridTemplateColumns: "repeat(4,minmax(0,1fr)) auto",
      gap: 10,
      marginBottom: 16,
    }}>
      {items.map(({ label, value, color }) => (
        <div key={label} style={{
          background: "var(--surface)",
          border: "1px solid var(--border)",
          borderRadius: "var(--radius-lg)",
          padding: "12px 15px",
          boxShadow: "var(--shadow-sm)",
        }}>
          <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: ".08em", textTransform: "uppercase", color: "var(--text-muted)", marginBottom: 4 }}>{label}</div>
          <div style={{ fontSize: 24, fontWeight: 750, letterSpacing: "-.05em", color, lineHeight: 1 }}>{value}</div>
        </div>
      ))}

      {/* WebSocket status */}
      <div style={{
        background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "var(--radius-lg)",
        padding: "12px 15px", display: "flex", flexDirection: "column", gap: 4, justifyContent: "center",
        boxShadow: "var(--shadow-sm)",
      }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: ".08em", textTransform: "uppercase", color: "var(--text-muted)" }}>WebSocket</div>
        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
          {wsStatus === "connected"
            ? <><Wifi size={14} style={{ color: "#059669" }} /><span style={{ fontSize: 11, fontWeight: 600, color: "#059669" }}>En direct</span></>
            : <><WifiOff size={14} style={{ color: "#9ca3af" }} /><span style={{ fontSize: 11, color: "#9ca3af" }}>Déconnecté</span></>
          }
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════
export function CentrePage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole(SmartRoadRole.ADMIN);

  const [panel, setPanel] = useState<Panel>(null);
  const [urgentAlert, setUrgentAlert] = useState<AlertListItemResponse | null>(null);
  const [examineAlertId, setExamineAlertId] = useState<number | null>(null);

  const handleIncomingAlert = useCallback((alert: AlertListItemResponse) => {
    if (alert.typeAlerte === AlertType.VEHICLE_MATCH || alert.typeAlerte === AlertType.ATTRIBUTE_MISMATCH) {
      setUrgentAlert(alert);
    }
  }, []);
  useAlertStream({ enabled: true, onAlert: handleIncomingAlert });

  const handleAlertUpdated = useCallback((_updated: AlertDetailResponse) => {
    setExamineAlertId(null);
  }, []);

  function togglePanel(p: Panel) {
    setPanel(prev => prev === p ? null : p);
  }

  return (
    <>
      {/* ── En-tête ─────────────────────────────────────── */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 16, marginBottom: 20, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: ".1em", textTransform: "uppercase", color: "var(--text-muted)", marginBottom: 5 }}>
            {isAdmin ? "Administration" : "Opérateur"} · Casablanca
          </div>
          <h1 style={{ margin: 0, fontSize: "clamp(22px,2.5vw,32px)", fontWeight: 750, letterSpacing: "-.045em", color: "var(--text)", lineHeight: 1.1 }}>
            Centre de contrôle
          </h1>
        </div>

        {/* Boutons d'ouverture des panneaux */}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {isAdmin && (
            <>
              <button
                className={`button${panel === "simulation" ? " primary" : " secondary"}`}
                onClick={() => togglePanel("simulation")}
              >
                <Activity size={15} /> Simulation
              </button>
              <button
                className={`button${panel === "cameras" ? " primary" : " secondary"}`}
                onClick={() => togglePanel("cameras")}
              >
                <Camera size={15} /> Caméras
              </button>
              <button
                className={`button${panel === "ai-worker" ? " primary" : " secondary"}`}
                onClick={() => togglePanel("ai-worker")}
              >
                <Video size={15} /> Analyse vidéo
              </button>
            </>
          )}
        </div>
      </div>

      {/* ── KPI strip ────────────────────────────────────── */}
      <KpiStrip />

      {/* ── Layout : carte + alertes ─────────────────────── */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 400px", gap: 14, alignItems: "start" }}>
        <CameraMap />

        {/* Alertes en direct */}
        <AlertsLivePanel enabled />
      </div>

      {/* ── Slide-over panneaux ───────────────────────────── */}
      <SlideOver title="Simulation" open={panel === "simulation"} onClose={() => setPanel(null)}>
        <SimulationPanelContent />
      </SlideOver>

      <SlideOver title="Configuration des caméras" open={panel === "cameras"} onClose={() => setPanel(null)}>
        <CamerasPanelContent />
      </SlideOver>

      <SlideOver title="Analyse vidéo — Worker IA" open={panel === "ai-worker"} onClose={() => setPanel(null)}>
        <AiWorkerPanelContent />
      </SlideOver>

      {/* ── Popup urgente ─────────────────────────────────── */}
      {urgentAlert !== null && (
        <Suspense fallback={null}>
          <UrgentAlertPopup
            alert={urgentAlert}
            onDismiss={() => setUrgentAlert(null)}
            onExamine={id => { setUrgentAlert(null); setExamineAlertId(id); }}
          />
        </Suspense>
      )}

      {/* ── Modal arbitrage ───────────────────────────────── */}
      {examineAlertId !== null && (
        <AlertDecisionModal
          alertId={examineAlertId}
          onAlertUpdated={handleAlertUpdated}
          onClose={() => setExamineAlertId(null)}
        />
      )}
    </>
  );
}
