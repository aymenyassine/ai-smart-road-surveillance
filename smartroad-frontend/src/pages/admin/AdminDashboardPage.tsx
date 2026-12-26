import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Cpu, Play, Radar, RefreshCw } from "lucide-react";
import type { ComponentType } from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  RadialBar,
  RadialBarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { fetchSimulationStatus } from "../../api/simulation";
import { fetchDashboardStats } from "../../api/stats";
import { fetchAiWorkerHealth, fetchBackendHealth } from "../../api/system";
import { EmptyState, ErrorAlert, Skeleton } from "../../components/ui/FeedbackStates";
import { MetricCard } from "../../components/ui/MetricCard";
import {
  Panel,
  PanelAction,
  PanelBody,
  PanelDescription,
  PanelHeader,
  PanelTitle,
} from "../../components/ui/Panel";
import { StatusBadge, type StatusBadgeTone } from "../../components/ui/StatusBadge";
import { SimulationState } from "../../types/domain";

interface ChartTooltipPayloadItem {
  readonly name?: string;
  readonly value?: number | string;
  readonly color?: string;
}

interface ChartTooltipProps {
  readonly active?: boolean;
  readonly payload?: ReadonlyArray<ChartTooltipPayloadItem>;
  readonly label?: string | number;
}

function ChartTooltip({ active, payload, label }: ChartTooltipProps) {
  if (!active || !payload?.length) {
    return null;
  }

  return (
    <div className="rounded-lg border border-border bg-popover px-3.5 py-2.5 text-xs text-popover-foreground shadow-[var(--elevation-overlay)]">
      {label !== undefined && label !== "" && (
        <p className="mb-1.5 font-mono text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
          {label}
        </p>
      )}
      <div className="space-y-1">
        {payload.map((entry, index) => (
          <p
            key={`${entry.name ?? "item"}-${index}`}
            className="flex items-center justify-between gap-4 tabular-nums"
          >
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <svg className="size-2 shrink-0" viewBox="0 0 8 8" aria-hidden="true">
                <circle cx="4" cy="4" r="4" fill={entry.color ?? "var(--chart-1)"} />
              </svg>
              <span>{entry.name ?? "Valeur"}</span>
            </span>
            <span className="font-semibold text-foreground">{entry.value ?? 0}</span>
          </p>
        ))}
      </div>
    </div>
  );
}

interface ServiceCardProps {
  readonly label: string;
  readonly statusLabel: string;
  readonly tone: StatusBadgeTone;
  readonly detail: string;
}

function ServiceCard({ label, statusLabel, tone, detail }: ServiceCardProps) {
  return (
    <article className="flex min-w-0 flex-col gap-1.5 rounded-lg border border-border bg-muted/30 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <strong className="truncate text-xs font-semibold text-foreground">{label}</strong>
        <StatusBadge tone={tone} dot>
          {statusLabel}
        </StatusBadge>
      </div>
      <p className="truncate text-xs text-muted-foreground">{detail}</p>
    </article>
  );
}

interface QuickLinkItem {
  readonly to: string;
  readonly eyebrow: string;
  readonly label: string;
  readonly description: string;
  readonly icon: ComponentType<{ className?: string }>;
}

const QUICK_LINKS: ReadonlyArray<QuickLinkItem> = [
  {
    to: "/admin/supervision",
    eyebrow: "ALERTES EN DIRECT",
    label: "Ouvrir la supervision",
    description: "Caméras, alertes et décisions opérateur",
    icon: Radar,
  },
  {
    to: "/admin/simulation",
    eyebrow: "PILOTAGE",
    label: "Gérer la simulation",
    description: "Démarrer, mettre en pause ou arrêter",
    icon: Play,
  },
  {
    to: "/admin/ai-worker",
    eyebrow: "INTELLIGENCE ARTIFICIELLE",
    label: "État du worker IA",
    description: "Modèles, pipeline et flux caméra",
    icon: Cpu,
  },
];

function resolveServiceState(
  status: string | undefined,
  isLoading: boolean,
): { readonly label: string; readonly tone: StatusBadgeTone } {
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
): { readonly label: string; readonly tone: StatusBadgeTone } {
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

export function AdminDashboardPage() {
  const stats = useQuery({
    queryKey: ["admin-dashboard-stats"],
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

  const alerteStatusData = d
    ? [
        { name: "Nouvelles", value: d.alertesByStatus.newAlerts, color: "var(--destructive)" },
        { name: "En examen", value: d.alertesByStatus.underReview, color: "var(--warning)" },
        { name: "Confirmées", value: d.alertesByStatus.confirmed, color: "var(--success)" },
        { name: "Rejetées", value: d.alertesByStatus.dismissed, color: "var(--muted-foreground)" },
      ]
    : [];

  const nonZeroAlerteStatus = alerteStatusData.filter((item) => item.value > 0);

  const alerteTypeData = d
    ? [
        { name: "Véhicule signalé", value: d.alertesByType.vehicleMatch, fill: "var(--chart-4)" },
        { name: "Attr. incohérent", value: d.alertesByType.attributeMismatch, fill: "var(--chart-3)" },
        { name: "Faible confiance", value: d.alertesByType.lowConfidence, fill: "var(--muted-foreground)" },
      ]
    : [];

  const signalementsData = d
    ? [
        {
          name: "Signalements",
          Actifs: d.activeSignalements,
          Clôturés: d.closedSignalements,
        },
      ]
    : [];

  const resolved = d ? d.alertesByStatus.confirmed + d.alertesByStatus.dismissed : 0;
  const totalAl = d ? d.totalAlertes : 0;
  const resolutionPct = d && totalAl > 0 ? Math.round((resolved / totalAl) * 100) : 0;

  const radialData = [
    { name: "Base", value: 100, fill: "var(--muted)" },
    { name: "Résolution", value: resolutionPct, fill: "var(--chart-1)" },
  ];

  const backendState = resolveServiceState(backend.data?.status, backend.isLoading);
  const workerState = resolveServiceState(worker.data?.status, worker.isLoading);
  const simulationState = resolveSimulationState(simulation.data?.etat, simulation.isLoading);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="type-eyebrow text-muted-foreground">
            ADMINISTRATEUR · VUE GÉNÉRALE
          </p>
          <h1 className="type-display text-foreground">Tableau de bord</h1>
          <p className="text-sm text-muted-foreground">
            État des services et activité de surveillance · Maârif, Casablanca
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs text-muted-foreground tabular-nums">
          <RefreshCw className="size-3.5" aria-hidden="true" />
          <span>
            {stats.isError
              ? "Actualisation indisponible"
              : stats.dataUpdatedAt
                ? `Mis à jour · ${new Date(stats.dataUpdatedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`
                : "Actualisation · 30 s"}
          </span>
        </div>
      </header>

      {stats.isError && (
        <ErrorAlert
          title="Statistiques indisponibles"
          message="Le backend ne renvoie pas les statistiques (/api/v1/stats/overview). Vérifiez Spring Boot."
          retryAction={
            <button
              type="button"
              onClick={() => void stats.refetch()}
              className="inline-flex min-h-8 items-center rounded-md border border-destructive/40 bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              Réessayer
            </button>
          }
        />
      )}

      <nav aria-label="Raccourcis d'administration" className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {QUICK_LINKS.map(({ to, eyebrow, label, description, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            className="surface-raised group flex min-w-0 flex-col gap-2 rounded-xl p-4 transition-colors hover:border-border-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="type-eyebrow text-muted-foreground">{eyebrow}</span>
              <Icon className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" aria-hidden="true" />
            </div>
            <div className="flex items-center justify-between gap-2">
              <strong className="text-sm font-semibold text-foreground">{label}</strong>
              <ArrowUpRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary motion-reduce:transform-none" aria-hidden="true" />
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>
          </Link>
        ))}
      </nav>

      <section aria-label="Indicateurs clés" className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Détections totales"
          value={d ? d.totalDetections.toLocaleString("fr-FR") : "—"}
          detail="Véhicules capturés"
          tone="info"
        />
        <MetricCard
          label="Alertes totales"
          value={d ? d.totalAlertes.toLocaleString("fr-FR") : "—"}
          detail={d ? `${d.alertesByStatus.newAlerts.toLocaleString("fr-FR")} nouvelles` : "—"}
          tone="danger"
        />
        <MetricCard
          label="Signalements actifs"
          value={d ? d.activeSignalements.toLocaleString("fr-FR") : "—"}
          detail={d ? `${d.closedSignalements.toLocaleString("fr-FR")} clôturés` : "—"}
          tone="warning"
        />
        <MetricCard
          label="Taux de résolution"
          value={d ? `${resolutionPct} %` : "—"}
          detail={d ? `${resolved.toLocaleString("fr-FR")} alertes traitées` : "—"}
          tone="success"
        />
      </section>

      <section aria-label="Répartition des alertes" className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Panel className="lg:col-span-5">
          <PanelHeader>
            <PanelTitle>Alertes par statut</PanelTitle>
            <PanelDescription>Distribution en cours</PanelDescription>
          </PanelHeader>
          <PanelBody className="[&_.recharts-legend-item-text]:text-xs [&_.recharts-legend-item-text]:text-muted-foreground">
            {stats.isLoading ? (
              <Skeleton className="h-[220px] w-full" />
            ) : nonZeroAlerteStatus.length === 0 ? (
              <EmptyState
                title="Aucune alerte enregistrée"
                description="Les statuts s'afficheront dès la première alerte."
              />
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie
                    data={nonZeroAlerteStatus}
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={3}
                    dataKey="value"
                  >
                    {nonZeroAlerteStatus.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} stroke="var(--card)" />
                    ))}
                  </Pie>
                  <Tooltip content={<ChartTooltip />} />
                  <Legend iconType="circle" iconSize={8} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </PanelBody>
        </Panel>

        <Panel className="lg:col-span-7">
          <PanelHeader>
            <PanelTitle>Types d'alertes</PanelTitle>
            <PanelDescription>Répartition par règle métier</PanelDescription>
            {d && (
              <PanelAction>
                <span className="font-mono text-xs text-muted-foreground tabular-nums">
                  {d.totalAlertes.toLocaleString("fr-FR")} total
                </span>
              </PanelAction>
            )}
          </PanelHeader>
          <PanelBody>
            {stats.isLoading ? (
              <Skeleton className="h-[220px] w-full" />
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart
                  data={alerteTypeData}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
                >
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={126}
                  />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--muted)", opacity: 0.35 }} />
                  <Bar dataKey="value" name="Alertes" radius={[0, 6, 6, 0]}>
                    {alerteTypeData.map((entry) => (
                      <Cell key={entry.name} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </PanelBody>
        </Panel>
      </section>

      <section aria-label="Signalements et résolution" className="grid grid-cols-1 gap-4 md:grid-cols-12">
        <Panel className="md:col-span-7">
          <PanelHeader>
            <PanelTitle>Signalements (Actifs vs Clôturés)</PanelTitle>
            <PanelDescription>État du registre de recherche</PanelDescription>
          </PanelHeader>
          <PanelBody className="[&_.recharts-legend-item-text]:text-xs [&_.recharts-legend-item-text]:text-muted-foreground">
            {stats.isLoading ? (
              <Skeleton className="h-[200px] w-full" />
            ) : (
              <ResponsiveContainer width="100%" height={200}>
                <BarChart
                  data={signalementsData}
                  margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--muted)", opacity: 0.35 }} />
                  <Legend />
                  <Bar dataKey="Actifs" fill="var(--chart-3)" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="Clôturés" fill="var(--muted-foreground)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </PanelBody>
        </Panel>

        <Panel className="md:col-span-5">
          <PanelHeader>
            <PanelTitle>Taux de résolution</PanelTitle>
            <PanelDescription>Alertes confirmées ou rejetées</PanelDescription>
          </PanelHeader>
          <PanelBody className="flex items-center justify-center">
            {stats.isLoading ? (
              <Skeleton className="h-[200px] w-full" />
            ) : (
              <div className="relative h-[200px] w-full">
                <ResponsiveContainer width="100%" height={200}>
                  <RadialBarChart
                    cx="50%"
                    cy="50%"
                    innerRadius="64%"
                    outerRadius="92%"
                    startAngle={90}
                    endAngle={-270}
                    data={radialData}
                  >
                    <RadialBar dataKey="value" cornerRadius={6} background={false} />
                  </RadialBarChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="type-kpi tabular-nums text-foreground">
                    {resolutionPct} %
                  </span>
                  <span className="mt-1 text-xs text-muted-foreground">Résolues</span>
                </div>
              </div>
            )}
          </PanelBody>
        </Panel>
      </section>

      <Panel>
        <PanelHeader>
          <PanelTitle>Composants de la plateforme</PanelTitle>
          <PanelDescription>État des services</PanelDescription>
        </PanelHeader>
        <PanelBody>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <ServiceCard
              label="Backend Spring Boot"
              statusLabel={backendState.label}
              tone={backendState.tone}
              detail={backend.data?.service ?? "API métier · port 8080"}
            />
            <ServiceCard
              label="Worker IA FastAPI"
              statusLabel={workerState.label}
              tone={workerState.tone}
              detail={worker.data?.service ?? "Inférence ONNX · port 8001"}
            />
            <ServiceCard
              label="Simulation"
              statusLabel={simulationState.label}
              tone={simulationState.tone}
              detail={simulation.data?.scenario ?? "Aucun scénario actif"}
            />
          </div>
        </PanelBody>
      </Panel>


    </div>
  );
}
