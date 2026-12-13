import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { fetchDashboardStats } from "../../api/stats";
import { fetchAiWorkerHealth, fetchBackendHealth } from "../../api/system";
import { fetchSimulationStatus } from "../../api/simulation";
import { MetricCard } from "../../components/ui/MetricCard";
import { StatusBadge } from "../../components/ui/StatusBadge";

function ServiceCard({ label, status, detail }: { label: string; status: string; detail: string }) {
  const online = status.toLowerCase() === "up" || status.toLowerCase() === "ok";
  return <article className="service-card"><div className="service-heading"><strong>{label}</strong><StatusBadge tone={online ? "success" : "warning"}>{online ? "En ligne" : status || "Indisponible"}</StatusBadge></div><small>{detail}</small></article>;
}

export function AdminDashboardPage() {
  const stats = useQuery({ queryKey: ["admin-dashboard-stats"], queryFn: fetchDashboardStats, refetchInterval: 30000 });
  const backend = useQuery({ queryKey: ["admin-backend-health"], queryFn: fetchBackendHealth, refetchInterval: 15000, retry: false });
  const worker = useQuery({ queryKey: ["admin-ai-health"], queryFn: fetchAiWorkerHealth, refetchInterval: 15000, retry: false });
  const simulation = useQuery({ queryKey: ["admin-simulation-status"], queryFn: fetchSimulationStatus, refetchInterval: 10000, retry: false });
  const data = stats.data;

  return <>
    <header className="page-heading"><div><span className="eyebrow">ADMINISTRATEUR · VUE GÉNÉRALE</span><h1>Tableau de bord</h1><p>État des services et activité de surveillance de Maârif.</p></div><span className="muted">Actualisation automatique · 30 s</span></header>
    <div className="metric-grid">
      <MetricCard label="Détections" value={data ? String(data.totalDetections) : "—"} detail="Total enregistré" />
      <MetricCard label="Alertes" value={data ? String(data.totalAlertes) : "—"} detail={data ? `${data.alertesByStatus.newAlerts} nouvelles · ${data.alertesByStatus.underReview} en examen` : "Statistiques en chargement"} />
      <MetricCard label="Signalements actifs" value={data ? String(data.activeSignalements) : "—"} detail={data ? `${data.closedSignalements} clôturés` : "Statistiques en chargement"} />
    </div>
    {stats.isError && <p className="inline-error">Le backend ne renvoie pas encore les statistiques. Vérifie Spring Boot et l’accès à <code>/api/v1/stats/overview</code>.</p>}
    <section className="panel service-panel"><div className="panel-heading"><div><span className="eyebrow">ÉTAT DES SERVICES</span><h2>Composants de la plateforme</h2></div></div>
      <div className="service-grid">
        <ServiceCard label="Backend Spring Boot" status={backend.data?.status ?? (backend.isLoading ? "Vérification…" : "Hors ligne")} detail={backend.data?.service ?? "API métier · port 8080"} />
        <ServiceCard label="Worker IA FastAPI" status={worker.data?.status ?? (worker.isLoading ? "Vérification…" : "Hors ligne")} detail={worker.data?.service ?? "Inférence ONNX · port 8001"} />
        <article className="service-card"><div className="service-heading"><strong>Simulation</strong><StatusBadge tone={simulation.data?.etat === "RUNNING" ? "success" : simulation.data?.etat === "PAUSED" ? "warning" : "neutral"}>{simulation.data?.etat === "RUNNING" ? "En cours" : simulation.data?.etat === "PAUSED" ? "En pause" : simulation.data?.etat === "STOPPED" ? "Arrêtée" : simulation.isLoading ? "Chargement" : "Indisponible"}</StatusBadge></div><small>{simulation.data?.scenario ?? "Aucun scénario actif"}</small></article>
      </div>
    </section>
    <section className="dashboard-links">
      <Link to="/admin/supervision" className="panel quick-link"><span className="eyebrow">ALERTES EN DIRECT</span><strong>Ouvrir la supervision <span aria-hidden="true">↗</span></strong><small>Caméras, alertes et décisions opérateur</small></Link>
      <Link to="/admin/simulation" className="panel quick-link"><span className="eyebrow">PILOTAGE</span><strong>Gérer la simulation <span aria-hidden="true">↗</span></strong><small>Démarrer, mettre en pause ou arrêter un run</small></Link>
      <Link to="/admin/ai-worker" className="panel quick-link"><span className="eyebrow">INTELLIGENCE ARTIFICIELLE</span><strong>État du worker IA <span aria-hidden="true">↗</span></strong><small>Modèles, pipeline et flux caméra</small></Link>
    </section>
  </>;
}
