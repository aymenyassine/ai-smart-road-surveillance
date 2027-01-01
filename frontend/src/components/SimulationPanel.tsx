import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  Square,
} from "lucide-react";
import {
  fetchSimulationRuns,
  fetchSimulationStatus,
  pauseSimulation,
  resumeSimulation,
  startSimulation,
  stopSimulation,
} from "../api/simulation";
import { extractApiErrorMessage, formatDateTime } from "../lib/formatters";
import {
  SIMULATION_STATE_LABELS,
} from "../lib/labels";
import {
  SimulationState,
  type PageResponse,
  type SimulationRunResponse,
} from "../types/domain";

const RUNS_PAGE_SIZE = 10;
const DEFAULT_SCENARIO = "maarif-casablanca";

const SIM_BADGE: Partial<Record<SimulationState, string>> = {
  [SimulationState.RUNNING]: "badge badge-running",
  [SimulationState.PAUSED]: "badge badge-paused",
  [SimulationState.STOPPED]: "badge badge-stopped",
};

export function SimulationPanel() {
  const queryClient = useQueryClient();
  const [scenario, setScenario] = useState(DEFAULT_SCENARIO);
  const [page, setPage] = useState(0);
  const [actionError, setActionError] = useState<string | null>(null);

  const statusQuery = useQuery<SimulationRunResponse>({
    queryKey: ["simulation-status"],
    queryFn: fetchSimulationStatus,
  });

  const runsQuery = useQuery<PageResponse<SimulationRunResponse>>({
    queryKey: ["simulation-runs", page],
    queryFn: () => fetchSimulationRuns({ page, size: RUNS_PAGE_SIZE }),
  });

  const invalidate = () => {
    setActionError(null);
    void queryClient.invalidateQueries({ queryKey: ["simulation-status"] });
    void queryClient.invalidateQueries({ queryKey: ["simulation-runs"] });
  };

  const handleError = (err: unknown, msg: string) => setActionError(extractApiErrorMessage(err, msg));

  const startMutation = useMutation({
    mutationFn: () => startSimulation({ scenario: scenario.trim() }),
    onSuccess: invalidate,
    onError: (e) => handleError(e, "Impossible de démarrer la simulation."),
  });
  const pauseMutation = useMutation({
    mutationFn: pauseSimulation,
    onSuccess: invalidate,
    onError: (e) => handleError(e, "Impossible de mettre la simulation en pause."),
  });
  const resumeMutation = useMutation({
    mutationFn: resumeSimulation,
    onSuccess: invalidate,
    onError: (e) => handleError(e, "Impossible de reprendre la simulation."),
  });
  const stopMutation = useMutation({
    mutationFn: stopSimulation,
    onSuccess: invalidate,
    onError: (e) => handleError(e, "Impossible d'arrêter la simulation."),
  });

  const currentRun = statusQuery.data;
  const currentState = currentRun?.etat ?? SimulationState.STOPPED;
  const isBusy =
    startMutation.isPending ||
    pauseMutation.isPending ||
    resumeMutation.isPending ||
    stopMutation.isPending;

  const canStart = currentState === SimulationState.STOPPED && scenario.trim().length > 0;
  const canPause = currentState === SimulationState.RUNNING;
  const canResume = currentState === SimulationState.PAUSED;
  const canStop = currentState === SimulationState.RUNNING || currentState === SimulationState.PAUSED;

  const runsPage = runsQuery.data;
  const runs = runsPage?.content ?? [];

  return (
    <div className="space-y">
      {/* Control */}
      <div className="card">
        <div className="card-header">
          <div className="card-title">
            <Activity size={15} />
            Pilotage simulation
          </div>
          <span className={SIM_BADGE[currentState] ?? "badge badge-stopped"}>
            {SIMULATION_STATE_LABELS[currentState]}
          </span>
        </div>

        <div className="card-body">
          {statusQuery.isError && (
            <div className="msg msg-error">
              Impossible de récupérer l’état de la simulation. Réessayez dans un instant.
            </div>
          )}
          {actionError && <div className="msg msg-error">{actionError}</div>}

          {/* Current run info */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(3, 1fr)",
              gap: 12,
              padding: "12px 14px",
              background: "#f9fafb",
              borderRadius: 8,
              marginBottom: 16,
              fontSize: 12,
            }}
          >
            <div>
              <div style={{ color: "var(--color-text-secondary)", marginBottom: 2 }}>Scénario actif</div>
              <div style={{ fontWeight: 600 }}>{currentRun?.scenario ?? "Aucun"}</div>
            </div>
            <div>
              <div style={{ color: "var(--color-text-secondary)", marginBottom: 2 }}>Démarré le</div>
              <div style={{ fontWeight: 500 }}>{formatDateTime(currentRun?.startedAt ?? null)}</div>
            </div>
            <div>
              <div style={{ color: "var(--color-text-secondary)", marginBottom: 2 }}>Arrêté le</div>
              <div style={{ fontWeight: 500 }}>{formatDateTime(currentRun?.stoppedAt ?? null)}</div>
            </div>
          </div>

          {/* Controls */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end" }}>
            <div style={{ flex: 1, minWidth: 220 }}>
              <label
                htmlFor="sim-scenario"
                style={{ display: "block", fontSize: 11, fontWeight: 600, marginBottom: 5, color: "var(--color-text)" }}
              >
                Nom du scénario
              </label>
              <input
                id="sim-scenario"
                type="text"
                className="input"
                style={{ width: "100%", background: currentState !== SimulationState.STOPPED ? "#f9fafb" : "#fff" }}
                maxLength={100}
                disabled={currentState !== SimulationState.STOPPED || isBusy}
                value={scenario}
                onChange={(e) => setScenario(e.target.value)}
                placeholder="Ex. maarif-casablanca"
              />
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <button
                type="button"
                className="btn btn-success"
                disabled={!canStart || isBusy}
                onClick={() => startMutation.mutate()}
              >
                <Play size={13} />
                Démarrer
              </button>
              <button
                type="button"
                className="btn btn-warn"
                disabled={!canPause || isBusy}
                onClick={() => pauseMutation.mutate()}
              >
                <Pause size={13} />
                Pause
              </button>
              <button
                type="button"
                className="btn btn-default"
                disabled={!canResume || isBusy}
                onClick={() => resumeMutation.mutate()}
              >
                <RotateCcw size={13} />
                Reprendre
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={!canStop || isBusy}
                onClick={() => stopMutation.mutate()}
              >
                <Square size={13} />
                Arrêter
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Runs history */}
      <div className="card">
        <div className="card-header">
          <div className="card-title">
            <Activity size={15} />
            Historique des simulations
            <span style={{ fontSize: 11, fontWeight: 500, color: "var(--color-text-secondary)" }}>
              ({runsPage?.totalElements ?? 0})
            </span>
          </div>
        </div>

        <div className="card-body">
          {runsQuery.isError && (
            <div className="msg msg-error">
              Impossible de charger l’historique des simulations.
            </div>
          )}

          {runsQuery.isLoading ? (
            <div style={{ textAlign: "center", padding: "32px 0", color: "var(--color-text-secondary)", fontSize: 13 }}>
              Chargement…
            </div>
          ) : runs.length === 0 ? (
            <div style={{ textAlign: "center", padding: "32px 0", color: "var(--color-text-secondary)", fontSize: 13 }}>
              Aucun run enregistré.
            </div>
          ) : (
            <>
              <div className="overflow-x">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Scénario</th>
                      <th>État</th>
                      <th>Démarré le</th>
                      <th>Arrêté le</th>
                    </tr>
                  </thead>
                  <tbody>
                    {runs.map((run) => (
                      <tr key={run.id ?? `${run.scenario}-${run.startedAt}`}>
                        <td className="text-mono" style={{ color: "var(--color-text-secondary)" }}>
                          #{run.id ?? "—"}
                        </td>
                        <td style={{ fontWeight: 500 }}>{run.scenario ?? "—"}</td>
                        <td>
                          <span className={SIM_BADGE[run.etat] ?? "badge badge-stopped"}>
                            {SIMULATION_STATE_LABELS[run.etat]}
                          </span>
                        </td>
                        <td style={{ whiteSpace: "nowrap", color: "var(--color-text-secondary)" }}>
                          {formatDateTime(run.startedAt)}
                        </td>
                        <td style={{ whiteSpace: "nowrap", color: "var(--color-text-secondary)" }}>
                          {formatDateTime(run.stoppedAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {runsPage && runsPage.totalPages > 1 && (
                <div className="pagination">
                  <span>Page {runsPage.page + 1} / {runsPage.totalPages}</span>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-default btn-sm"
                      disabled={runsPage.first}
                      onClick={() => setPage((p) => Math.max(0, p - 1))}
                    >
                      <ChevronLeft size={12} />
                      Précédent
                    </button>
                    <button
                      type="button"
                      className="btn btn-default btn-sm"
                      disabled={runsPage.last}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Suivant
                      <ChevronRight size={12} />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
