import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowUpRight, MapPin } from "lucide-react";
import { Link } from "react-router-dom";
import { fetchDetections } from "../api/detections";
import { fetchSimulationStatus } from "../api/simulation";
import { fetchDashboardStats } from "../api/stats";
import { fetchAiWorkerHealth, fetchBackendHealth } from "../api/system";
import { formatCameraName } from "../lib/cameraName";
import { formatPercent } from "../lib/formatters";
import { ALERT_TYPE_LABELS } from "../lib/labels";
import { isPartialPlateRead } from "../lib/plateRead";
import { PlateDisplay } from "./PlateDisplay";
import { CaptureModal } from "./CaptureModal";
import { CaptureThumbnail } from "./CaptureThumbnail";
import { Button } from "./ui/Button";
import { ErrorAlert, Skeleton } from "./ui/FeedbackStates";
import { StatusBadge } from "./ui/StatusBadge";
import { AlertType, SimulationState } from "../types/domain";

const number = (value: number) => value.toLocaleString("fr-FR");
const time = (value: string) => new Date(value).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
const date = (value: string) => new Date(value).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });

export function ControlCenterMetrics() {
  const stats = useQuery({ queryKey: ["dashboard-stats"], queryFn: fetchDashboardStats, refetchInterval: 30000 });
  const data = stats.data;
  const metrics = data ? [
    ["À traiter", data.alertesByStatus.newAlerts + data.alertesByStatus.underReview],
    ["Passages", data.totalDetections],
    ["Véhicules recherchés", data.activeSignalements],
    ["Alertes traitées", data.alertesByStatus.confirmed + data.alertesByStatus.dismissed],
  ] as const : [];

  return (
    <section className="control-metrics" aria-label="Activité du réseau">
      {stats.isError && <ErrorAlert title="Chiffres indisponibles" message={data ? "Dernières données connues affichées." : "Impossible de charger les chiffres."} retryAction={<Button size="sm" variant="secondary" onClick={() => void stats.refetch()}>Réessayer</Button>} />}
      {data ? <><dl>{metrics.map(([label, value], index) => <div key={label}>
        <dt>{label}</dt><dd className={index === 0 && value > 0 ? "control-metric-alert" : undefined}>{number(value)}</dd>
      </div>)}</dl><div className="control-reasons" aria-label="Motifs des alertes"><span>Motifs</span><span>{ALERT_TYPE_LABELS[AlertType.VEHICLE_MATCH]} <strong>{number(data.alertesByType.vehicleMatch)}</strong></span><span>{ALERT_TYPE_LABELS[AlertType.ATTRIBUTE_MISMATCH]} <strong>{number(data.alertesByType.attributeMismatch)}</strong></span><span>{ALERT_TYPE_LABELS[AlertType.LOW_CONFIDENCE]} <strong>{number(data.alertesByType.lowConfidence)}</strong></span></div></> : !stats.isError && <div className="control-metrics-loading" aria-busy="true" aria-label="Chargement des chiffres">{[0, 1, 2, 3].map((item) => <Skeleton key={item} className="h-16" />)}</div>}
    </section>
  );
}

export function LatestPassages({ audience }: { audience: "ADMINISTRATEUR" | "OPÉRATEUR" }) {
  const passages = useQuery({ queryKey: ["control-latest-passages"], queryFn: () => fetchDetections({ page: 0, size: 5 }), refetchInterval: 30000 });
  const historyPath = audience === "ADMINISTRATEUR" ? "/admin/history" : "/operator/historique";
  const [selectedCapture, setSelectedCapture] = useState<{ detectionId: number; plateLabel: string } | null>(null);

  return <section className="control-passages" aria-labelledby="control-passages-title">
    <header><h2 id="control-passages-title">Derniers passages</h2><Link to={historyPath}>Voir l’historique <ArrowUpRight size={15} aria-hidden="true" /></Link></header>
    {passages.isError && <ErrorAlert title="Passages indisponibles" message="Impossible de charger les derniers passages." retryAction={<Button size="sm" variant="secondary" onClick={() => void passages.refetch()}>Réessayer</Button>} />}
    {passages.isLoading && <div className="control-passages-loading" aria-busy="true">{[0, 1, 2].map((item) => <Skeleton key={item} className="h-14" />)}</div>}
    {passages.data?.content.length === 0 && <p className="control-empty">Aucun passage récent.</p>}
    {passages.data && passages.data.content.length > 0 && <ol>{passages.data.content.map((item) => <li key={item.id}>
      <CaptureThumbnail className="control-passage-thumbnail" detectionId={item.id} hasImage={Boolean(item.imageS3Key)} label={`Agrandir la capture du passage ${item.id}`} onOpen={() => setSelectedCapture({ detectionId: item.id, plateLabel: item.matriculeLu ?? "Inconnue" })} />
      <time dateTime={item.capturedAt}><span>{date(item.capturedAt)}</span><strong>{time(item.capturedAt)}</strong></time>
      <span className="control-passage-plate"><PlateDisplay value={item.matriculeLu} />{isPartialPlateRead(item.matriculeLu) && <span className="control-partial-read">Format non reconnu</span>}{!item.matriculeLu && <span className="control-partial-read">Lecture indisponible</span>}</span>
      <span className="control-passage-camera" title={item.cameraNom || undefined}><MapPin size={14} aria-hidden="true" />{formatCameraName(item.cameraNom)}</span>
      <span className="control-passage-ocr">OCR <strong>{formatPercent(item.confianceOcr)}</strong></span>
    </li>)}</ol>}
    {selectedCapture && <CaptureModal detectionId={selectedCapture.detectionId} plateLabel={selectedCapture.plateLabel} onClose={() => setSelectedCapture(null)} />}
  </section>;
}

export function ControlCenterServices() {
  const backend = useQuery({ queryKey: ["admin-backend-health"], queryFn: fetchBackendHealth, refetchInterval: 15000, retry: false });
  const worker = useQuery({ queryKey: ["admin-ai-health"], queryFn: fetchAiWorkerHealth, refetchInterval: 15000, retry: false });
  const simulation = useQuery({ queryKey: ["admin-simulation-status"], queryFn: fetchSimulationStatus, refetchInterval: 10000, retry: false });
  const services = [
    { label: "Plateforme", ready: ["up", "ok"].includes(backend.data?.status?.toLowerCase() ?? ""), loading: backend.isLoading },
    { label: "Analyse des captures", ready: ["up", "ok"].includes(worker.data?.status?.toLowerCase() ?? ""), loading: worker.isLoading, to: "/admin/ai-worker" },
    { label: "Simulation", ready: simulation.data?.etat === SimulationState.RUNNING, loading: simulation.isLoading, to: "/admin/simulation", neutral: simulation.data?.etat === SimulationState.STOPPED },
  ];
  return <section className="control-services" aria-label="État des services"><span className="control-section-index">ÉTAT DU RÉSEAU</span><ul>{services.map((service) => <li key={service.label}>
    {service.to ? <Link to={service.to}>{service.label} <ArrowUpRight size={13} aria-hidden="true" /></Link> : <span>{service.label}</span>}
    <StatusBadge dot tone={service.loading || service.neutral ? "neutral" : service.ready ? "success" : "warning"}>{service.loading ? "Vérification…" : service.neutral ? "Arrêtée" : service.ready ? "En ligne" : "Indisponible"}</StatusBadge>
  </li>)}</ul></section>;
}
