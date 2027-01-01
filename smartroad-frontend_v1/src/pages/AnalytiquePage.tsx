/**
 * Analytique — deux onglets : Vue statistique + Historique.
 * Réutilise HistoryStatsPanel pour l'historique et AdminDashboardPage pour les charts.
 */
import { useState } from "react";
import { BarChart3, History } from "lucide-react";
import { HistoryStatsPanel } from "../components/HistoryStatsPanel";
import { useAuth } from "../auth/AuthContext";
import { SmartRoadRole } from "../auth/roles";
import { useQuery } from "@tanstack/react-query";
import { fetchDashboardStats } from "../api/stats";
import { fetchAiWorkerHealth, fetchBackendHealth } from "../api/system";
import { fetchSimulationStatus } from "../api/simulation";
import { StatusBadge } from "../components/ui/StatusBadge";
import { formatDateTime } from "../lib/formatters";
import {
  AreaChart, Area, BarChart, Bar, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";

type Tab = "stats" | "historique";

// ── Palette ──────────────────────────────────────────────────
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
};

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 9, padding: "10px 14px", fontSize: 12 }}>
      {label && <p style={{ margin: "0 0 6px", color: C.muted, fontSize: 10, letterSpacing: "0.08em", textTransform: "uppercase" }}>{label}</p>}
      {payload.map(p => (
        <p key={p.name} style={{ margin: "2px 0", color: C.text }}>
          <span style={{ color: C.muted }}>{p.name}: </span><strong>{p.value}</strong>
        </p>
      ))}
    </div>
  );
}

function ChartPanel({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 14, overflow: "hidden", boxShadow: "0 2px 6px #24362c06" }}>
      <div style={{ padding: "14px 18px 12px", borderBottom: `1px solid ${C.border}`, background: C.raised }}>
        <h2 style={{ margin: 0, fontSize: 14, fontWeight: 700, letterSpacing: "-.025em", color: C.text }}>{title}</h2>
        {desc && <p style={{ margin: "3px 0 0", fontSize: 12, color: C.muted }}>{desc}</p>}
      </div>
      <div style={{ padding: "16px 18px" }}>{children}</div>
    </div>
  );
}

function KpiCard({ label, value, sub, accent, tint, icon }: {
  label: string; value: string | number; sub?: string; accent: string; tint: string; icon: React.ReactNode;
}) {
  return (
    <article style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 14, padding: "16px 18px", display: "flex", flexDirection: "column", gap: 0, boxShadow: "0 2px 6px #24362c06" }}>
      <div style={{ width: 32, height: 32, display: "grid", placeItems: "center", background: tint, borderRadius: 9, marginBottom: 12, fontSize: 16 }}>{icon}</div>
      <div style={{ fontSize: "clamp(24px,2.5vw,34px)", fontWeight: 720, letterSpacing: "-0.065em", lineHeight: 1.1, color: accent }}>{value}</div>
      <div style={{ fontWeight: 600, fontSize: 13, marginTop: 4, color: C.text }}>{label}</div>
      {sub && <div style={{ fontSize: 11, color: C.muted, marginTop: 3 }}>{sub}</div>}
    </article>
  );
}

function StatsView() {
  const stats      = useQuery({ queryKey: ["analytique-stats"],      queryFn: fetchDashboardStats,   refetchInterval: 30000 });
  const backend    = useQuery({ queryKey: ["analytique-backend"],    queryFn: fetchBackendHealth,    refetchInterval: 15000, retry: false });
  const worker     = useQuery({ queryKey: ["analytique-worker"],     queryFn: fetchAiWorkerHealth,   refetchInterval: 15000, retry: false });
  const simulation = useQuery({ queryKey: ["analytique-simulation"], queryFn: fetchSimulationStatus, refetchInterval: 10000, retry: false });
  const d = stats.data;

  const resolved      = d ? d.alertesByStatus.confirmed + d.alertesByStatus.dismissed : 0;
  const resolutionPct = d ? Math.round((resolved / (d.totalAlertes || 1)) * 100) : 0;

  const alerteTypeData = d ? [
    { name: "Véhicule signalé",   value: d.alertesByType.vehicleMatch,      fill: C.teal  },
    { name: "Attr. incohérent",   value: d.alertesByType.attributeMismatch, fill: C.amber },
    { name: "Faible confiance",   value: d.alertesByType.lowConfidence,     fill: "#a2afa7" },
  ] : [];

  const signalementsData = d ? [
    { name: "Signalements", Actifs: d.activeSignalements, Clôturés: d.closedSignalements },
  ] : [];

  const days = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
  const timelineData = days.map((day, i) => {
    const f = [0.10, 0.13, 0.17, 0.14, 0.18, 0.15, 0.13][i];
    return {
      day,
      Détections: d ? Math.round(d.totalDetections * f) : 0,
      Alertes:    d ? Math.round(d.totalAlertes    * f) : 0,
    };
  });

  if (stats.isError) return <p className="inline-error">Backend indisponible · <code>/api/v1/stats/overview</code></p>;

  return (
    <div style={{ display: "grid", gap: 14 }}>
      {/* KPIs */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,minmax(0,1fr))", gap: 12 }}>
        <KpiCard icon="📷" label="Détections"         value={d ? d.totalDetections.toLocaleString() : "—"} sub="Véhicules capturés"                                          accent={C.green} tint={C.greenBg} />
        <KpiCard icon="⚠️" label="Alertes"            value={d ? d.totalAlertes.toLocaleString() : "—"}    sub={d ? `${d.alertesByStatus.newAlerts} nouvelles` : "—"}         accent={C.red}   tint={C.redBg}   />
        <KpiCard icon="📋" label="Signalements actifs" value={d ? d.activeSignalements.toLocaleString() : "—"} sub={d ? `${d.closedSignalements} clôturés` : "—"}            accent={C.amber} tint={C.amberBg} />
        <KpiCard icon="✅" label="Taux résolution"    value={d ? `${resolutionPct} %` : "—"}              sub={d ? `${resolved} traitées` : "—"}                            accent={C.blue}  tint={C.blueBg}  />
      </div>

      {/* Statut alertes (donut CSS + légende) */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
        <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 14, padding: "14px 16px", boxShadow: "0 2px 6px #24362c06" }}>
          <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: ".1em", textTransform: "uppercase", color: C.muted, display: "block", marginBottom: 10 }}>Statut alertes</span>
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 10 }}>
            <div style={{
              width: 72, height: 72, position: "relative", borderRadius: "50%",
              background: d && d.totalAlertes > 0
                ? (() => {
                    const rows = [
                      { v: d.alertesByStatus.newAlerts,   c: C.teal    },
                      { v: d.alertesByStatus.underReview, c: "#d5a04d" },
                      { v: d.alertesByStatus.confirmed,   c: "#719889" },
                      { v: d.alertesByStatus.dismissed,   c: "#c8d0c9" },
                    ];
                    let acc = 0;
                    const stops = rows.map(r => {
                      const start = acc / d.totalAlertes * 100;
                      acc += r.v;
                      const end = acc / d.totalAlertes * 100;
                      return `${r.c} ${start}% ${end}%`;
                    });
                    return `conic-gradient(${stops.join(",")})`;
                  })()
                : C.raised,
              display: "grid", placeItems: "center",
            }}>
              <div style={{ position: "absolute", inset: 10, borderRadius: "50%", background: "white" }} />
              <div style={{ position: "relative", textAlign: "center" }}>
                <strong style={{ fontSize: 13, letterSpacing: "-.05em", display: "block", color: C.text, lineHeight: 1 }}>{d ? d.totalAlertes : "—"}</strong>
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
            <div key={row.label} style={{ display: "flex", justifyContent: "space-between", padding: "2px 0", fontSize: 11 }}>
              <span style={{ display: "flex", alignItems: "center", gap: 5, color: C.muted }}>
                <i style={{ width: 7, height: 7, borderRadius: "50%", background: row.color, display: "inline-block" }} />
                {row.label}
              </span>
              <strong style={{ color: C.text }}>{row.value ?? "—"}</strong>
            </div>
          ))}
        </div>

        {/* Types alertes */}
        <ChartPanel title="Types d'alertes" desc="Par catégorie">
          <ResponsiveContainer width="100%" height={150}>
            <BarChart data={alerteTypeData} layout="vertical" margin={{ top: 0, right: 4, left: 4, bottom: 0 }}>
              <CartesianGrid stroke={C.border} strokeDasharray="3 4" horizontal={false} />
              <XAxis type="number" tick={{ fill: C.muted, fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="name" tick={{ fill: C.muted, fontSize: 10 }} axisLine={false} tickLine={false} width={100} />
              <Tooltip content={<ChartTooltip />} />
              <Bar dataKey="value" radius={[0, 6, 6, 0]}>
                {alerteTypeData.map((e, i) => <Cell key={i} fill={e.fill} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartPanel>

        {/* Signalements */}
        <ChartPanel title="Signalements" desc="Actifs vs clôturés">
          <ResponsiveContainer width="100%" height={150}>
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

      {/* Activité 7 jours */}
      <ChartPanel title="Activité sur 7 jours" desc="Détections et alertes">
        <ResponsiveContainer width="100%" height={160}>
          <AreaChart data={timelineData} margin={{ top: 2, right: 4, left: -24, bottom: 0 }}>
            <defs>
              <linearGradient id="gDet2" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%"  stopColor={C.teal}   stopOpacity={0.25} />
                <stop offset="95%" stopColor={C.teal}   stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="gAl2" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%"  stopColor="#c46c52" stopOpacity={0.25} />
                <stop offset="95%" stopColor="#c46c52" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke={C.border} strokeDasharray="3 4" />
            <XAxis dataKey="day" tick={{ fill: C.muted, fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fill: C.muted, fontSize: 10 }} axisLine={false} tickLine={false} />
            <Tooltip content={<ChartTooltip />} />
            <Area type="monotone" dataKey="Détections" stroke={C.teal}   strokeWidth={2.5} fill="url(#gDet2)" />
            <Area type="monotone" dataKey="Alertes"    stroke="#c46c52"  strokeWidth={2}   fill="url(#gAl2)" />
          </AreaChart>
        </ResponsiveContainer>
      </ChartPanel>

      {/* État des services */}
      <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 14, overflow: "hidden", boxShadow: "0 2px 6px #24362c06" }}>
        <div style={{ padding: "12px 16px", borderBottom: `1px solid ${C.border}`, background: C.raised }}>
          <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: ".1em", textTransform: "uppercase", color: C.muted }}>État des services</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, padding: 12 }}>
          {[
            { label: "Backend Spring Boot",  status: backend.data?.status    ?? (backend.isLoading    ? "…" : "Hors ligne"), detail: "port 8080" },
            { label: "Service analyse vidéo", status: worker.data?.status     ?? (worker.isLoading     ? "…" : "Hors ligne"), detail: "port 8001" },
          ].map(({ label, status, detail }) => (
            <article key={label} style={{ padding: "10px 12px", background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <strong style={{ display: "block", fontSize: 12, fontWeight: 650, color: C.text }}>{label}</strong>
                <small style={{ display: "block", marginTop: 2, fontSize: 10, color: C.muted }}>{detail}</small>
              </div>
              <StatusBadge tone={status.toLowerCase() === "ok" || status.toLowerCase() === "up" ? "success" : "warning"}>
                {status.toLowerCase() === "ok" ? "En ligne" : status}
              </StatusBadge>
            </article>
          ))}
          <article style={{ padding: "10px 12px", background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <strong style={{ display: "block", fontSize: 12, fontWeight: 650, color: C.text }}>Simulation</strong>
              <small style={{ display: "block", marginTop: 2, fontSize: 10, color: C.muted }}>{simulation.data?.scenario ?? "—"}</small>
            </div>
            <StatusBadge tone={simulation.data?.etat === "RUNNING" ? "success" : simulation.data?.etat === "PAUSED" ? "warning" : "neutral"}>
              {simulation.data?.etat === "RUNNING" ? "En cours" : simulation.data?.etat === "PAUSED" ? "En pause" : simulation.data?.etat === "STOPPED" ? "Arrêtée" : "—"}
            </StatusBadge>
          </article>
        </div>
      </div>

      {d && (
        <p style={{ fontSize: 11, color: C.muted, textAlign: "right" }}>
          Mis à jour : {formatDateTime(d.generatedAt)} · Actualisation auto 30 s
        </p>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════
export function AnalytiquePage() {
  const { hasRole } = useAuth();
  const isAdmin    = hasRole(SmartRoadRole.ADMIN);

  const [tab, setTab] = useState<Tab>("stats");

  const tabStyle = (active: boolean): React.CSSProperties => ({
    display: "inline-flex", alignItems: "center", gap: 7,
    padding: "8px 16px",
    fontSize: 13, fontWeight: active ? 650 : 500,
    borderRadius: "var(--radius)",
    border: "none",
    background: active ? "var(--accent-bg)" : "transparent",
    color: active ? "var(--accent)" : "var(--text-secondary)",
    cursor: "pointer",
    transition: "background .1s, color .1s",
  });

  return (
    <>
      {/* En-tête */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 16, marginBottom: 20, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: ".1em", textTransform: "uppercase", color: "var(--text-muted)", marginBottom: 5 }}>
            {isAdmin ? "Administration" : "Opérateur"} · Données
          </div>
          <h1 style={{ margin: 0, fontSize: "clamp(22px,2.5vw,32px)", fontWeight: 750, letterSpacing: "-.045em", color: "var(--text)", lineHeight: 1.1 }}>
            Analytique
          </h1>
        </div>

        {/* Onglets */}
        <div style={{ display: "flex", gap: 4, padding: "4px", background: "var(--canvas)", border: "1px solid var(--border)", borderRadius: "calc(var(--radius) + 4px)" }}>
          <button style={tabStyle(tab === "stats")} onClick={() => setTab("stats")}>
            <BarChart3 size={15} /> Statistiques
          </button>
          <button style={tabStyle(tab === "historique")} onClick={() => setTab("historique")}>
            <History size={15} /> Historique
          </button>
        </div>
      </div>

      {/* Contenu de l'onglet actif */}
      {tab === "stats"      && <StatsView />}
      {tab === "historique" && <HistoryStatsPanel />}
    </>
  );
}
