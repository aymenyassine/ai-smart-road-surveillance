import { useQuery } from "@tanstack/react-query";
import {
  ChevronRight,
  Clock3,
  Cpu,
  MapPin,
  Play,
  Radar,
  Server,
  type LucideIcon,
} from "lucide-react";
import { Link } from "react-router-dom";
import { fetchSimulationStatus } from "../../api/simulation";
import { fetchDashboardStats } from "../../api/stats";
import { fetchAiWorkerHealth, fetchBackendHealth } from "../../api/system";
import { Button, buttonVariants } from "../../components/ui/Button";
import { ErrorAlert, Skeleton } from "../../components/ui/FeedbackStates";
import { MetricCard } from "../../components/ui/MetricCard";
import { Panel, PanelHeader, PanelTitle } from "../../components/ui/Panel";
import { StatusBadge, type StatusBadgeTone } from "../../components/ui/StatusBadge";
import { SimulationState, type DashboardStatsResponse } from "../../types/domain";
import "./dashboard.css";

const formatCount = (value: number) => value.toLocaleString("fr-FR");
const formatShare = new Intl.NumberFormat("fr-FR", { style: "percent" });

type ServiceState = { readonly label: string; readonly tone: StatusBadgeTone };

interface ServiceRowProps {
  readonly name: string;
  readonly detail: string;
  readonly state: ServiceState;
  readonly icon: LucideIcon;
  readonly action?: { to: string; label: string };
}

function ServiceRow({ name, detail, state, icon: Icon, action }: ServiceRowProps) {
  const body = (
    <>
      <Icon aria-hidden="true" size={18} />
      <span className="service-identity">
        <strong>{name}</strong>
        <span>{detail}</span>
      </span>
      <StatusBadge dot tone={state.tone}>
        {state.label}
      </StatusBadge>
      {action && <ChevronRight size={16} aria-hidden="true" />}
    </>
  );

  return (
    <li>
      {action ? (
        <Link
          className="service-row"
          to={action.to}
          aria-label={`${action.label}, ${state.label}, ${detail}`}
        >
          {body}
        </Link>
      ) : (
        <div className="service-row">{body}</div>
      )}
    </li>
  );
}

function resolveServiceState(status: string | undefined, isLoading: boolean): ServiceState {
  if (status === undefined) {
    return isLoading
      ? { label: "Vérification…", tone: "neutral" }
      : { label: "Hors ligne", tone: "warning" };
  }
  const normalized = status.toLowerCase();
  if (normalized === "up" || normalized === "ok") {
    return { label: "En ligne", tone: "success" };
  }
  return { label: status || "Hors ligne", tone: "warning" };
}

function resolveSimulationState(
  etat: SimulationState | undefined,
  isLoading: boolean,
): ServiceState {
  if (etat === SimulationState.RUNNING) {
    return { label: "En cours", tone: "success" };
  }
  if (etat === SimulationState.PAUSED) {
    return { label: "En pause", tone: "warning" };
  }
  if (etat === SimulationState.STOPPED) {
    return { label: "Arrêtée", tone: "neutral" };
  }
  return isLoading
    ? { label: "Chargement", tone: "neutral" }
    : { label: "Indisponible", tone: "neutral" };
}

function AlertDistribution({ stats }: { stats: DashboardStatsResponse }) {
  const { newAlerts, underReview, confirmed, dismissed } = stats.alertesByStatus;
  const rows = [
    { label: "Nouvelles", value: newAlerts, tone: "text-danger" },
    { label: "En cours", value: underReview, tone: "text-warning" },
    { label: "Confirmées", value: confirmed, tone: "text-success" },
    { label: "Écartées", value: dismissed, tone: "text-muted-foreground" },
  ];
  const total = stats.totalAlertes;
  const sum = rows.reduce((n, row) => n + row.value, 0);

  if (sum === 0) {
    return (
      <div className="dashboard-no-alerts">
        <strong>Aucune alerte enregistrée</strong>
        <p>Les alertes apparaîtront ici dès leur détection.</p>
      </div>
    );
  }

  return (
    <div className="alert-distribution" data-long-count={total >= 10000 || undefined}>
      <div className="alert-ring">
        <svg viewBox="0 0 100 100" fill="none" aria-hidden="true">
          {rows.map(({ label, value, tone }, index) => {
            if (!value) return null;
            const offset = (rows.slice(0, index).reduce((n, row) => n + row.value, 0) / sum) * 100;
            const share = (value / sum) * 100;
            // Leave a narrow gap, but never hide a small non-zero category.
            const gap = value === sum ? 0 : Math.min(0.85, share / 3);
            return (
              <circle
                key={label}
                cx="50"
                cy="50"
                r="44"
                pathLength="100"
                stroke="currentColor"
                strokeWidth="10"
                strokeDasharray={[share - gap, 100 - share + gap].join(" ")}
                strokeDashoffset={-offset - gap / 2}
                className={tone}
              />
            );
          })}
        </svg>
        <span className="alert-ring-caption">
          <strong className={total >= 100 ? "alert-total-wide" : undefined}>
            {formatCount(total)}
          </strong>
          {total > 1 ? "alertes" : "alerte"}
        </span>
      </div>
      <dl className="alert-legend">
        {rows.map(({ label, value, tone }) => (
          <div key={label}>
            <dt>
              <span className={tone} aria-hidden="true" />
              {label}
            </dt>
            <dd>{formatCount(value)}</dd>
            <dd>{formatShare.format(value / sum)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function NetworkActivity({ stats }: { stats: DashboardStatsResponse }) {
  const { alertesByType, alertesByStatus, totalAlertes, closedSignalements } = stats;
  const resolved = alertesByStatus.confirmed + alertesByStatus.dismissed;
  const reasons = [
    ["Véhicule signalé", alertesByType.vehicleMatch],
    ["Attribut incohérent", alertesByType.attributeMismatch],
    ["Faible confiance OCR", alertesByType.lowConfidence],
  ] as const;
  const count = reasons.reduce((sum, [, value]) => sum + value, 0);

  return (
    <section className="dashboard-activity" aria-label="Activité du réseau">
      <div className="network-figures">
        <h2>Activité du réseau</h2>
        <div className="network-values">
          <MetricCard
            label="Détections totales"
            value={formatCount(stats.totalDetections)}
            detail="Véhicules capturés"
            data-large={stats.totalDetections >= 100000 || undefined}
          />
          <MetricCard
            label="Signalements actifs"
            value={formatCount(stats.activeSignalements)}
            data-large={stats.activeSignalements >= 100000 || undefined}
            detail={
              formatCount(closedSignalements) + (closedSignalements > 1 ? " clôturés" : " clôturé")
            }
          />
          <MetricCard
            label="Taux de résolution"
            value={totalAlertes ? formatShare.format(resolved / totalAlertes) : "—"}
            detail={
              formatCount(resolved) + (resolved > 1 ? " alertes traitées" : " alerte traitée")
            }
          />
        </div>
      </div>
      <div className="network-reasons">
        <h2>Motifs des alertes</h2>
        {count ? (
          <dl>
            {reasons.map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>
                  <span aria-hidden="true">
                    <span style={{ width: (value / count) * 100 + "%" }} />
                  </span>
                  {formatCount(value)}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p>Aucun motif à afficher pour le moment.</p>
        )}
      </div>
    </section>
  );
}

export function AdminDashboardPage() {
  const stats = useQuery({
    queryKey: ["dashboard-stats"],
    queryFn: fetchDashboardStats,
    refetchInterval: 30000,
  });
  const backend = useQuery({
    queryKey: ["admin-backend-health"],
    queryFn: fetchBackendHealth,
    refetchInterval: 15000,
    retry: false,
  });
  const worker = useQuery({
    queryKey: ["admin-ai-health"],
    queryFn: fetchAiWorkerHealth,
    refetchInterval: 15000,
    retry: false,
  });
  const simulation = useQuery({
    queryKey: ["admin-simulation-status"],
    queryFn: fetchSimulationStatus,
    refetchInterval: 10000,
    retry: false,
  });

  const d = stats.data;

  const openCount = d ? d.alertesByStatus.newAlerts + d.alertesByStatus.underReview : null;
  const lastUpdate = new Date(stats.dataUpdatedAt);
  const backendState = resolveServiceState(backend.data?.status, backend.isLoading);
  const workerState = resolveServiceState(worker.data?.status, worker.isLoading);
  const simulationState = resolveSimulationState(simulation.data?.etat, simulation.isLoading);

  return (
    <div className="dashboard-page">
      <header className="console-heading">
        <h1>Tableau de bord</h1>
        <div className="dashboard-context">
          <span>
            <MapPin size={15} aria-hidden="true" />
            Maârif, Casablanca
          </span>
          {d && (
            <span>
              <Clock3 size={14} aria-hidden="true" />
              {stats.isError ? "Dernières données à " : "Mis à jour à "}
              <time dateTime={lastUpdate.toISOString()}>
                {lastUpdate.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
              </time>
            </span>
          )}
        </div>
      </header>

      <div className="dashboard-overview">
        <Panel className="dashboard-alerts" aria-labelledby="dashboard-alert-title">
          <PanelHeader className="dashboard-alert-header">
            <PanelTitle id="dashboard-alert-title">
              {openCount === null ? (
                "Suivi des alertes"
              ) : openCount === 0 ? (
                "Aucune alerte à traiter"
              ) : (
                <>
                  {formatCount(openCount)} {openCount === 1 ? "alerte" : "alertes"} à traiter
                </>
              )}
            </PanelTitle>
            <Link
              to="/admin/supervision"
              className={buttonVariants({ className: "dashboard-primary" })}
            >
              <Radar size={17} aria-hidden="true" /> Ouvrir la supervision
            </Link>
          </PanelHeader>
          {stats.isError && (
            <ErrorAlert
              className="m-4"
              title="Statistiques indisponibles"
              message={
                d
                  ? "Les chiffres affichés datent de la dernière mise à jour réussie."
                  : "Les données d’activité sont momentanément indisponibles."
              }
              retryAction={
                <Button
                  variant="secondary"
                  size="sm"
                  loading={stats.isFetching}
                  onClick={() => void stats.refetch()}
                >
                  Réessayer
                </Button>
              }
            />
          )}
          {d ? (
            <AlertDistribution stats={d} />
          ) : (
            !stats.isError && (
              <div
                className="alert-distribution"
                aria-busy="true"
                aria-label="Chargement des statistiques"
              >
                <Skeleton className="alert-ring rounded-full" />
                <Skeleton className="h-32 w-full" />
              </div>
            )
          )}
        </Panel>

        <Panel className="dashboard-services" aria-labelledby="dashboard-service-title">
          <PanelHeader>
            <PanelTitle id="dashboard-service-title">État des services</PanelTitle>
          </PanelHeader>
          <ul>
            <ServiceRow
              name="Serveur Spring Boot"
              icon={Server}
              detail={backend.data?.service ?? "API métier, port 8080"}
              state={backendState}
            />
            <ServiceRow
              name="Worker IA FastAPI"
              icon={Cpu}
              detail={worker.data?.service ?? "Inférence ONNX, port 8001"}
              state={workerState}
              action={{ to: "/admin/ai-worker", label: "État du worker IA FastAPI" }}
            />
            <ServiceRow
              name="Simulation"
              icon={Play}
              detail={
                simulation.data?.scenario ??
                (simulation.data ? "Aucun scénario actif" : "État du scénario indisponible")
              }
              state={simulationState}
              action={{ to: "/admin/simulation", label: "Gérer la simulation" }}
            />
          </ul>
        </Panel>
      </div>
      {d && <NetworkActivity stats={d} />}
    </div>
  );
}
