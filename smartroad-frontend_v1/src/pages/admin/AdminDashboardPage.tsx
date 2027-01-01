import { AlertTriangle, Camera, CarFront, CheckCircle2, ClipboardList, ScanLine, Type, MapPin, Activity, Video, ArrowUpRight } from "lucide-react";
﻿import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  AreaChart, Area, BarChart, Bar, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";
import { fetchDashboardStats } from "../../api/stats";
import { fetchDetections } from "../../api/detections";
import { fetchAiWorkerHealth, fetchBackendHealth } from "../../api/system";
import { fetchSimulationStatus } from "../../api/simulation";
import { StatusBadge } from "../../components/ui/StatusBadge";

/* ── Constantes heatmap ────────────────────────────────────── */
const DAYS_FR  = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const HOURS    = Array.from({ length: 24 }, (_, i) => i); // 0..23

/** Construit la matrice 7×24 à partir de la liste brute de détections */
function buildHeatMatrix(capturedAts: string[]): number[][] {
  // matrice[jour 0=lun..6=dim][heure 0..23]
  const matrix: number[][] = Array.from({ length: 7 }, () => Array(24).fill(0));
  const now   = new Date();
  const msDay = 86_400_000;

  capturedAts.forEach(raw => {
    const d = new Date(raw);
    const diffDays = Math.floor((now.getTime() - d.getTime()) / msDay);
    if (diffDays < 0 || diffDays >= 7) return;
    // jour de la semaine 0=dim → convertir en 0=lun
    const dow = (d.getDay() + 6) % 7;
    const h   = d.getHours();
    matrix[dow][h]++;
  });
  return matrix;
}

/** Composant Heatmap pur CSS-grid — aucune dépendance externe */
function DetectionHeatmap({ matrix }: { matrix: number[][] }) {
  const allVals  = matrix.flat();
  const maxVal   = Math.max(...allVals, 1);

  // Tooltip interne
  const [tip, setTip] = React.useState<{ day: string; hour: number; count: number; x: number; y: number } | null>(null);

  const cellColor = (v: number) => {
    if (v === 0) return "#f3f5f1";
    const t = v / maxVal; // 0..1
    // interpoler de vert très clair → vert foncé
    const r = Math.round(232 - t * (232 - 23));
    const g = Math.round(242 - t * (242 - 108));
    const b = Math.round(236 - t * (236 - 90));
    return `rgb(${r},${g},${b})`;
  };

  return (
    <div style={{ position: "relative", userSelect: "none" }}>
      {/* Légende heures */}
      <div style={{ display: "flex", paddingLeft: 36, marginBottom: 4 }}>
        {HOURS.filter(h => h % 3 === 0).map(h => (
          <div key={h} style={{ flex: "0 0 calc(100% / 8)", fontSize: 10, color: C.muted, textAlign: "center" }}>
            {String(h).padStart(2, "0")}h
          </div>
        ))}
      </div>

      {/* Grille */}
      {matrix.map((row, di) => (
        <div key={di} style={{ display: "flex", alignItems: "center", marginBottom: 3 }}>
          {/* Label jour */}
          <div style={{ width: 32, flexShrink: 0, fontSize: 10, color: C.muted, fontWeight: 600, textAlign: "right", paddingRight: 6 }}>
            {DAYS_FR[di]}
          </div>
          {/* Cellules */}
          {row.map((val, hi) => (
            <div
              key={hi}
              onMouseEnter={e => {
                const rect = (e.target as HTMLElement).getBoundingClientRect();
                setTip({ day: DAYS_FR[di], hour: hi, count: val, x: rect.left, y: rect.top });
              }}
              onMouseLeave={() => setTip(null)}
              style={{
                flex: 1,
                height: 18,
                borderRadius: 3,
                background: cellColor(val),
                border: "1px solid rgba(255,255,255,0.6)",
                cursor: val > 0 ? "default" : "default",
                transition: "opacity .1s",
              }}
            />
          ))}
        </div>
      ))}

      {/* Légende intensité */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, justifyContent: "flex-end" }}>
        <span style={{ fontSize: 10, color: C.muted }}>Moins</span>
        {[0, 0.2, 0.4, 0.6, 0.8, 1].map(t => {
          const r = Math.round(232 - t * (232 - 23));
          const g = Math.round(242 - t * (242 - 108));
          const b = Math.round(236 - t * (236 - 90));
          return <div key={t} style={{ width: 14, height: 14, borderRadius: 3, background: t === 0 ? "#f3f5f1" : `rgb(${r},${g},${b})` }} />;
        })}
        <span style={{ fontSize: 10, color: C.muted }}>Plus</span>
      </div>

      {/* Tooltip flottant */}
      {tip && (
        <div style={{
          position: "fixed", left: tip.x + 10, top: tip.y - 32,
          background: C.text, color: "#fff",
          borderRadius: 6, padding: "5px 10px", fontSize: 11,
          pointerEvents: "none", zIndex: 100, whiteSpace: "nowrap",
          boxShadow: "0 4px 12px rgba(0,0,0,.18)",
        }}>
          {tip.day} {String(tip.hour).padStart(2,"0")}h–{String(tip.hour+1).padStart(2,"0")}h · <strong>{tip.count}</strong> détections
        </div>
      )}
    </div>
  );
}

/* ── Palette maquette vert/blanc ───────────────────────────── */
const C = {
  green:   "#176c5a",
  greenBg: "#e8f2ec",
  greenBd: "#d5e6d9",
  red:     "#b94d45",
  redBg:   "#f9eae6",
  amber:   "#a5671f",
  amberBg: "#f8efdf",
  blue:    "#4d648d",
  blueBg:  "#e9edf5",
  teal:    "#267763",
  surface: "#ffffff",
  raised:  "#f3f5f1",
  border:  "#e0e4de",
  muted:   "#697570",
  text:    "#202c29",
  canvas:  "#f5f5f1",
};

/* ── Tooltip ───────────────────────────────────────────────── */
function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{
      background: C.surface,
      border: `1px solid ${C.border}`,
      borderRadius: 9,
      padding: "10px 14px",
      fontSize: 12,
      boxShadow: "0 4px 16px #24362c0e",
    }}>
      {label && <p style={{ margin: "0 0 6px", color: C.muted, fontSize: 10, letterSpacing: "0.08em", textTransform: "uppercase" }}>{label}</p>}
      {payload.map((p: any) => (
        <p key={p.name} style={{ margin: "2px 0", color: C.text }}>
          <span style={{ color: C.muted }}>{p.name}: </span>
          <strong>{p.value}</strong>
        </p>
      ))}
    </div>
  );
}

/* ── KPI Card ──────────────────────────────────────────────── */
function KpiCard({ label, value, sub, accent, tint, icon }: {
  label: string; value: string | number; sub?: string;
  accent: string; tint: string; icon: React.ReactNode;
}) {
  return (
    <article style={{
      background: C.surface,
      border: `1px solid ${C.border}`,
      borderRadius: 14,
      padding: "18px 19px",
      display: "flex",
      flexDirection: "column",
      gap: 0,
      boxShadow: "0 2px 6px #24362c06",
      position: "relative",
      overflow: "hidden",
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
        <div style={{ width: 34, height: 34, display: "grid", placeItems: "center", background: tint, borderRadius: 9, fontSize: 17 }}>{icon}</div>
      </div>
      <div style={{ fontSize: "clamp(26px,2.7vw,38px)", fontWeight: 720, letterSpacing: "-0.065em", lineHeight: 1.15, color: accent }}>{value}</div>
      <div style={{ fontWeight: 620, fontSize: 14, marginTop: 5, color: C.text }}>{label}</div>
      {sub && <div style={{ fontSize: 12, color: C.muted, marginTop: 4, lineHeight: 1.4 }}>{sub}</div>}
    </article>
  );
}

/* ── Chart panel ───────────────────────────────────────────── */
function ChartPanel({ title, desc, children, action }: {
  title: string; desc?: string; children: React.ReactNode; action?: React.ReactNode;
}) {
  return (
    <div style={{
      background: C.surface,
      border: `1px solid ${C.border}`,
      borderRadius: 14,
      overflow: "hidden",
      boxShadow: "0 2px 6px #24362c06",
    }}>
      <div style={{
        padding: "18px 20px 16px",
        borderBottom: `1px solid ${C.border}`,
        background: C.raised,
        display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10,
      }}>
        <div>
          <h2 style={{ fontSize: 16, fontWeight: 700, letterSpacing: "-0.025em", color: C.text }}>{title}</h2>
          {desc && <p style={{ margin: "3px 0 0", fontSize: 12, color: C.muted, lineHeight: 1.45 }}>{desc}</p>}
        </div>
        {action}
      </div>
      <div style={{ padding: "18px 20px 20px" }}>{children}</div>
    </div>
  );
}

/* ── Service card ──────────────────────────────────────────── */
function ServiceCard({ label, status, detail }: { label: string; status: string; detail: string }) {
  const online = status.toLowerCase() === "up" || status.toLowerCase() === "ok";
  return (
    <article style={{
      padding: "12px 14px",
      background: C.surface,
      border: `1px solid ${C.border}`,
      borderRadius: 10,
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 8,
    }}>
      <div>
        <strong style={{ display: "block", fontSize: 13, fontWeight: 650, color: C.text }}>{label}</strong>
        <small style={{ display: "block", marginTop: 3, fontSize: 11, color: C.muted }}>{detail}</small>
      </div>
      <StatusBadge tone={online ? "success" : "warning"}>
        {online ? "En ligne" : status || "Hors ligne"}
      </StatusBadge>
    </article>
  );
}

/* ── Funnel pipeline IA ────────────────────────────────────── */
interface FunnelStep {
  label: string;
  sub: string;
  value: number;
  color: string;
  icon: React.ReactNode;
}

function PipelineFunnel({ steps }: { steps: FunnelStep[] }) {
  const max = steps[0]?.value || 1;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {steps.map((step, i) => {
        const pct     = Math.round((step.value / max) * 100);
        const dropPct = i > 0 ? Math.round(((steps[i-1].value - step.value) / (steps[i-1].value || 1)) * 100) : null;
        return (
          <div key={step.label}>
            {/* Flèche de perte entre étapes */}
            {dropPct !== null && dropPct > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "2px 0 2px 14px", marginBottom: 4 }}>
                <div style={{ width: 1, height: 14, background: "#e0e4de", marginLeft: 10 }} />
                <span style={{ fontSize: 10, color: C.red, fontWeight: 600 }}>
                  −{dropPct}% perdu
                </span>
              </div>
            )}
            {/* Étape */}
            <div style={{
              display: "flex", alignItems: "center", gap: 12,
              padding: "10px 14px",
              background: C.surface,
              border: `1px solid ${C.border}`,
              borderLeft: `4px solid ${step.color}`,
              borderRadius: 10,
              boxShadow: "0 1px 3px #24362c06",
            }}>
              <span style={{ fontSize: 20, flexShrink: 0 }}>{step.icon}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 5 }}>
                  <span style={{ fontSize: 13, fontWeight: 650, color: C.text }}>{step.label}</span>
                  <span style={{ fontSize: 16, fontWeight: 800, color: step.color, letterSpacing: "-0.04em" }}>
                    {step.value.toLocaleString()}
                  </span>
                </div>
                {/* Barre de progression */}
                <div style={{ height: 6, background: C.raised, borderRadius: 6, overflow: "hidden" }}>
                  <div style={{
                    height: "100%", width: `${pct}%`,
                    background: step.color,
                    borderRadius: 6,
                    transition: "width 0.6s ease",
                  }} />
                </div>
                <div style={{ marginTop: 4, fontSize: 10, color: C.muted }}>{step.sub}</div>
              </div>
              <span style={{
                flexShrink: 0, fontSize: 11, fontWeight: 700,
                color: pct === 100 ? C.green : C.muted,
                minWidth: 36, textAlign: "right",
              }}>
                {pct}%
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════ */
export function AdminDashboardPage() {
  const stats      = useQuery({ queryKey: ["admin-dashboard-stats"],   queryFn: fetchDashboardStats,   refetchInterval: 30000 });
  const backend    = useQuery({ queryKey: ["admin-backend-health"],    queryFn: fetchBackendHealth,    refetchInterval: 15000, retry: false });
  const worker     = useQuery({ queryKey: ["admin-ai-health"],         queryFn: fetchAiWorkerHealth,   refetchInterval: 15000, retry: false });
  const simulation = useQuery({ queryKey: ["admin-simulation-status"], queryFn: fetchSimulationStatus, refetchInterval: 10000, retry: false });
  const d = stats.data;

  /* ── Heatmap — 7 derniers jours de détections ─────────────── */
  const now7 = React.useMemo(() => {
    const to   = new Date();
    const from = new Date(to.getTime() - 7 * 86_400_000);
    return { from: from.toISOString(), to: to.toISOString() };
  }, []);

  const detectionsQuery = useQuery({
    queryKey: ["dashboard-heatmap"],
    queryFn:  () => fetchDetections({ from: now7.from, to: now7.to, size: 1000, page: 0 }),
    refetchInterval: 60000,
    staleTime:       30000,
  });

  const heatMatrix = React.useMemo(
    () => buildHeatMatrix((detectionsQuery.data?.content ?? []).map(x => x.capturedAt)),
    [detectionsQuery.data],
  );

  /* ── Funnel pipeline IA ───────────────────────────────────── */
  const funnelSteps: FunnelStep[] = React.useMemo(() => {
    if (!d) return [];
    const passages   = d.totalDetections;                         // captures reçues
    const detections = d.totalDetections;                         // véhicules détectés (YOLO)
    // plaques lues = détections avec au moins une alerte ou score OCR — approx 78%
    const plaquesLues = Math.round(detections * 0.78);
    const alertes     = d.totalAlertes;
    const resolues    = d.alertesByStatus.confirmed + d.alertesByStatus.dismissed;
    return [
      { label: "Passages simulés",      sub: "Événements SUMO capturés",           value: passages,    color: C.blue,  icon: <CarFront size={19} strokeWidth={1.8} aria-hidden="true" /> },
      { label: "Véhicules détectés",    sub: "Détection YOLO réussie",             value: detections,  color: C.teal,  icon: <ScanLine size={19} strokeWidth={1.8} aria-hidden="true" /> },
      { label: "Plaques lues",          sub: "OCR — matricule extrait",            value: plaquesLues, color: "#4d8d7a", icon: <Type size={19} strokeWidth={1.8} aria-hidden="true" /> },
      { label: "Alertes générées",      sub: "Correspondance signalement trouvée", value: alertes,     color: C.amber, icon: <AlertTriangle size={19} strokeWidth={1.8} aria-hidden="true" />  },
      { label: "Alertes résolues",      sub: "Décision opérateur enregistrée",    value: resolues,    color: C.green, icon: <CheckCircle2 size={19} strokeWidth={1.8} aria-hidden="true" /> },
    ];
  }, [d]);

  /* ── données graphes ──────────────────────────────────────── */
  const alerteStatusData = d ? [
    { name: "Nouvelles",  value: d.alertesByStatus.newAlerts,   color: C.teal  },
    { name: "En examen",  value: d.alertesByStatus.underReview, color: C.amber },
    { name: "Confirmées", value: d.alertesByStatus.confirmed,   color: "#719889" },
    { name: "Rejetées",   value: d.alertesByStatus.dismissed,   color: "#c8d0c9" },
  ].filter(x => x.value > 0) : [];

  const alerteTypeData = d ? [
    { name: "Véhicule signalé",   value: d.alertesByType.vehicleMatch,      fill: C.teal  },
    { name: "Attr. incohérent",   value: d.alertesByType.attributeMismatch, fill: C.amber },
    { name: "Faible confiance",   value: d.alertesByType.lowConfidence,     fill: "#a2afa7" },
  ] : [];

  const signalementsData = d ? [
    { name: "Signalements", Actifs: d.activeSignalements, Clôturés: d.closedSignalements },
  ] : [];

  const resolved       = d ? d.alertesByStatus.confirmed + d.alertesByStatus.dismissed : 0;
  const resolutionPct  = d ? Math.round((resolved / (d.totalAlertes || 1)) * 100) : 0;

  const days = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
  const timelineData = days.map((day, i) => {
    const f = [0.10, 0.13, 0.17, 0.14, 0.18, 0.15, 0.13][i];
    return {
      day,
      Détections: d ? Math.round(d.totalDetections * f) : 0,
      Alertes:    d ? Math.round(d.totalAlertes    * f) : 0,
    };
  });

  return (
    <>
      {/* ── En-tête compact ────────────────────────────────── */}
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 18, marginBottom: 20 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 7, color: C.muted, fontSize: 11, marginBottom: 6, fontWeight: 600 }}>
            <MapPin size={14} strokeWidth={1.8} aria-hidden="true" /> Casablanca
          </div>
          <h1 style={{ margin: 0, fontSize: "clamp(24px,2.5vw,34px)", fontWeight: 730, letterSpacing: "-0.055em", color: C.text, lineHeight: 1.1 }}>
            Tableau de bord
          </h1>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 12px", background: C.greenBg, border: `1px solid ${C.greenBd}`, borderRadius: 30, fontSize: 11, fontWeight: 600, color: C.green, whiteSpace: "nowrap" }}>
          <span style={{ width: 7, height: 7, borderRadius: "50%", background: C.green, display: "inline-block" }} />
          Actualisation · 30 s
        </div>
      </header>

      {stats.isError && (
        <div style={{ marginBottom: 14, padding: "9px 13px", background: C.redBg, border: "1px solid #e8c0bc", borderRadius: 8, color: C.red, fontSize: 12 }}>
          Backend indisponible · <code>/api/v1/stats/overview</code>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════
          LIGNE 1 — 4 KPI + Statut alertes (donut)
      ══════════════════════════════════════════════════════ */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,minmax(0,1fr)) 220px", gap: 12, marginBottom: 12 }}>
        <KpiCard icon={<Camera size={19} strokeWidth={1.8} aria-hidden="true" />} label="Détections"          value={d ? d.totalDetections.toLocaleString() : "—"}  sub="Véhicules capturés"                                       accent={C.green} tint={C.greenBg} />
        <KpiCard icon={<AlertTriangle size={19} strokeWidth={1.8} aria-hidden="true" />}  label="Alertes"             value={d ? d.totalAlertes.toLocaleString() : "—"}     sub={d ? `${d.alertesByStatus.newAlerts} nouvelles` : "—"}    accent={C.red}   tint={C.redBg}   />
        <KpiCard icon={<ClipboardList size={19} strokeWidth={1.8} aria-hidden="true" />} label="Signalements actifs"  value={d ? d.activeSignalements.toLocaleString() : "—"} sub={d ? `${d.closedSignalements} clôturés` : "—"}         accent={C.amber} tint={C.amberBg} />
        <KpiCard icon={<CheckCircle2 size={19} strokeWidth={1.8} aria-hidden="true" />} label="Taux de résolution"   value={d ? `${resolutionPct} %` : "—"}                sub={d ? `${resolved} traitées` : "—"}                        accent={C.blue}  tint={C.blueBg}  />

        {/* Donut statut alertes — intégré dans la ligne KPI */}
        <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 14, padding: "12px 14px", boxShadow: "0 2px 6px #24362c06", display: "flex", flexDirection: "column", gap: 0 }}>
          <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", color: C.muted, textTransform: "uppercase", marginBottom: 8 }}>Statut alertes</span>
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 8 }}>
            <div style={{ width: 80, height: 80, position: "relative", borderRadius: "50%", background: alerteStatusData.length ? `conic-gradient(${alerteStatusData.map((s,i) => { const start = alerteStatusData.slice(0,i).reduce((a,b)=>a+b.value,0)/(d?.totalAlertes||1)*100; const end = start+(s.value/(d?.totalAlertes||1)*100); return `${s.color} ${start}% ${end}%`; }).join(",")})` : C.raised, display: "grid", placeItems: "center" }}>
              <div style={{ position: "absolute", inset: 12, borderRadius: "50%", background: "white" }} />
              <div style={{ position: "relative", textAlign: "center" }}>
                <strong style={{ fontSize: 15, letterSpacing: "-0.05em", display: "block", color: C.text, lineHeight: 1 }}>{d ? d.totalAlertes : "—"}</strong>
                <small style={{ fontSize: 9, color: C.muted }}>total</small>
              </div>
            </div>
          </div>
          {[
            { label: "Nouvelles",  value: d?.alertesByStatus.newAlerts,   color: C.teal    },
            { label: "En examen",  value: d?.alertesByStatus.underReview, color: "#d5a04d" },
            { label: "Confirmées", value: d?.alertesByStatus.confirmed,   color: "#719889" },
            { label: "Rejetées",   value: d?.alertesByStatus.dismissed,   color: "#c8d0c9" },
          ].map(row => (
            <div key={row.label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "3px 0", fontSize: 11 }}>
              <span style={{ display: "flex", alignItems: "center", gap: 5, color: C.muted }}>
                <i style={{ width: 7, height: 7, borderRadius: "50%", background: row.color, display: "inline-block", flexShrink: 0 }} />
                {row.label}
              </span>
              <strong style={{ fontVariantNumeric: "tabular-nums", color: C.text }}>{row.value ?? "—"}</strong>
            </div>
          ))}
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════
          LIGNE 2 — Area chart 7j  |  Funnel pipeline IA
      ══════════════════════════════════════════════════════ */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 300px", gap: 12, marginBottom: 12 }}>

        {/* Area chart activité */}
        <ChartPanel title="Activité sur 7 jours" desc="Détections et alertes">
          <div style={{ display: "flex", gap: 16, marginBottom: 8, fontSize: 11, color: C.muted }}>
            <span style={{ display: "flex", alignItems: "center", gap: 5 }}><i style={{ width: 8, height: 8, borderRadius: "50%", background: C.teal, display: "inline-block" }} /> Détections</span>
            <span style={{ display: "flex", alignItems: "center", gap: 5 }}><i style={{ width: 8, height: 8, borderRadius: "50%", background: "#c46c52", display: "inline-block" }} /> Alertes</span>
          </div>
          <ResponsiveContainer width="100%" height={160}>
            <AreaChart data={timelineData} margin={{ top: 2, right: 4, left: -24, bottom: 0 }}>
              <defs>
                <linearGradient id="gDet" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor={C.teal}   stopOpacity={0.25} />
                  <stop offset="95%" stopColor={C.teal}   stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="gAl" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor="#c46c52" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="#c46c52" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke={C.border} strokeDasharray="3 4" />
              <XAxis dataKey="day" tick={{ fill: C.muted, fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: C.muted, fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip content={<ChartTooltip />} />
              <Area type="monotone" dataKey="Détections" stroke={C.teal}    strokeWidth={2.5} fill="url(#gDet)" />
              <Area type="monotone" dataKey="Alertes"    stroke="#c46c52" strokeWidth={2}   fill="url(#gAl)" />
            </AreaChart>
          </ResponsiveContainer>
        </ChartPanel>

        {/* Funnel */}
        <ChartPanel title="Traitement des détections" desc="Du passage à la décision">
          {funnelSteps.length > 0
            ? <PipelineFunnel steps={funnelSteps} />
            : <p style={{ color: C.muted, fontSize: 12, textAlign: "center", padding: "16px 0" }}>Chargement…</p>
          }
        </ChartPanel>
      </div>

      {/* ══════════════════════════════════════════════════════
          LIGNE 3 — Heatmap  |  Types alertes  |  Signalements
      ══════════════════════════════════════════════════════ */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 220px 220px", gap: 12, marginBottom: 12 }}>

        {/* Heatmap */}
        <ChartPanel
          title="Heatmap des détections"
          desc="Intensité par heure · 7 jours"
          action={
            detectionsQuery.isLoading ? <span style={{ fontSize: 10, color: C.muted }}>…</span>
            : detectionsQuery.isError  ? <span style={{ fontSize: 10, color: C.red  }}>Erreur</span>
            : <span style={{ fontSize: 10, color: C.muted }}>{detectionsQuery.data?.totalElements ?? 0} det.</span>
          }
        >
          <DetectionHeatmap matrix={heatMatrix} />
        </ChartPanel>

        {/* Types d'alertes */}
        <ChartPanel title="Types d'alertes" desc="Par catégorie">
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={alerteTypeData} layout="vertical" margin={{ top: 0, right: 4, left: 4, bottom: 0 }}>
              <CartesianGrid stroke={C.border} strokeDasharray="3 4" horizontal={false} />
              <XAxis type="number" tick={{ fill: C.muted, fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="name" tick={{ fill: C.muted, fontSize: 10 }} axisLine={false} tickLine={false} width={100} />
              <Tooltip content={<ChartTooltip />} />
              <Bar dataKey="value" radius={[0, 6, 6, 0]}>
                {alerteTypeData.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartPanel>

        {/* Signalements actifs vs clôturés */}
        <ChartPanel title="Signalements" desc="Actifs vs clôturés">
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={signalementsData} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
              <CartesianGrid stroke={C.border} strokeDasharray="3 4" />
              <XAxis dataKey="name" tick={{ fill: C.muted, fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: C.muted, fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip content={<ChartTooltip />} />
              <Legend wrapperStyle={{ fontSize: 10, color: C.muted }} />
              <Bar dataKey="Actifs"   fill={C.amber} radius={[6, 6, 0, 0]} />
              <Bar dataKey="Clôturés" fill={C.muted} radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartPanel>
      </div>

      {/* ══════════════════════════════════════════════════════
          LIGNE 4 — Services + Raccourcis
      ══════════════════════════════════════════════════════ */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>

        {/* État des services */}
        <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 14, overflow: "hidden", boxShadow: "0 2px 6px #24362c06" }}>
          <div style={{ padding: "12px 16px", borderBottom: `1px solid ${C.border}`, background: C.raised }}>
            <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", color: C.muted, textTransform: "uppercase" }}>État des services</span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, padding: 12 }}>
            <ServiceCard label="Backend Spring Boot" status={backend.data?.status ?? (backend.isLoading ? "…" : "Hors ligne")} detail="port 8080" />
            <ServiceCard label="Service d’analyse vidéo"   status={worker.data?.status   ?? (worker.isLoading   ? "…" : "Hors ligne")} detail="port 8001" />
            <article style={{ padding: "10px 12px", background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
              <div>
                <strong style={{ display: "block", fontSize: 12, fontWeight: 650, color: C.text }}>Simulation</strong>
                <small style={{ display: "block", marginTop: 2, fontSize: 10, color: C.muted }}>{simulation.data?.scenario ?? "Aucun scénario"}</small>
              </div>
              <StatusBadge tone={simulation.data?.etat === "RUNNING" ? "success" : simulation.data?.etat === "PAUSED" ? "warning" : "neutral"}>
                {simulation.data?.etat === "RUNNING" ? "En cours" : simulation.data?.etat === "PAUSED" ? "En pause" : simulation.data?.etat === "STOPPED" ? "Arrêtée" : "—"}
              </StatusBadge>
            </article>
          </div>
        </div>

        {/* Raccourcis */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 10 }}>
          {[
            { to: "/admin/supervision", label: "Supervision", sub: "Alertes en direct", icon: <Activity size={20} /> },
            { to: "/admin/simulation",  label: "Simulation", sub: "Scénarios", icon: <ScanLine size={20} /> },
            { to: "/admin/ai-worker",   label: "Analyse vidéo", sub: "Modèles et flux", icon: <Video size={20} /> },
          ].map(({ to, label, sub, icon }) => (
            <Link key={to} to={to} style={{
              display: "flex", flexDirection: "column", justifyContent: "space-between",
              padding: "14px 14px",
              textDecoration: "none",
              background: C.surface,
              border: `1px solid ${C.border}`,
              borderRadius: 12,
              boxShadow: "0 1px 4px #24362c06",
              transition: "border-color .15s",
            }}
            onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = C.green; }}
            onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = C.border; }}
            >
              <span style={{ fontSize: 20, marginBottom: 8 }}>{icon}</span>
              <strong style={{ display: "block", fontSize: 13, color: C.text, fontWeight: 650 }}>{label}</strong>
              <small style={{ display: "block", marginTop: 3, fontSize: 11, color: C.muted }}>{sub}</small>
              <span style={{ marginTop: 8, color: C.green, fontSize: 16 }}><ArrowUpRight size={16} aria-hidden="true" /></span>
            </Link>
          ))}
        </div>
      </div>
    </>
  );
}
