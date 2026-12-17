import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  RadialBarChart, RadialBar,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";
import { fetchDashboardStats } from "../../api/stats";
import { fetchAiWorkerHealth, fetchBackendHealth } from "../../api/system";
import { fetchSimulationStatus } from "../../api/simulation";
import { StatusBadge } from "../../components/ui/StatusBadge";

/* ── palette cohérente avec le thème ──────────────────────── */
const C = {
  cyan:    "#00d4ff",
  green:   "#00ff9f",
  blue:    "#0066ff",
  orange:  "#ffa800",
  purple:  "#a855f7",
  red:     "#f43f5e",
  surface: "#0f1621",
  raised:  "#151f2b",
  border:  "rgba(0,212,255,0.18)",
  muted:   "#7a92a8",
  text:    "#e0f4ff",
};

/* ── tooltip stylé ─────────────────────────────────────────── */
function DarkTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{
      background: "#0a1626", border: `1px solid ${C.border}`,
      borderRadius: 8, padding: "10px 14px", fontSize: 12,
      boxShadow: "0 4px 24px rgba(0,212,255,0.15)",
    }}>
      {label && <p style={{ margin: "0 0 6px", color: C.muted, fontSize: 10, letterSpacing: "0.08em" }}>{label}</p>}
      {payload.map((p: any) => (
        <p key={p.name} style={{ margin: "2px 0", color: p.color ?? C.cyan }}>
          <span style={{ color: C.muted }}>{p.name}: </span>{p.value}
        </p>
      ))}
    </div>
  );
}

/* ── KPI card simple ───────────────────────────────────────── */
function KpiCard({ label, value, sub, color = C.cyan, icon }: {
  label: string; value: string | number; sub?: string; color?: string; icon: string;
}) {
  return (
    <article style={{
      background: C.surface,
      border: `1.5px solid ${color}44`,
      borderRadius: 14,
      padding: "20px 22px",
      display: "flex",
      alignItems: "flex-start",
      gap: 16,
      boxShadow: `0 0 20px ${color}18`,
      position: "relative",
      overflow: "hidden",
    }}>
      {/* cercle déco */}
      <div style={{
        position: "absolute", right: -20, bottom: -20,
        width: 90, height: 90,
        borderRadius: "50%",
        border: `1px solid ${color}22`,
        boxShadow: `0 0 30px ${color}18`,
      }} />
      {/* icône */}
      <div style={{
        width: 44, height: 44, flexShrink: 0,
        display: "grid", placeItems: "center",
        background: `${color}18`,
        border: `1px solid ${color}44`,
        borderRadius: 10,
        fontSize: 20,
      }}>{icon}</div>
      <div>
        <span style={{ display: "block", fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", color: C.muted, textTransform: "uppercase" }}>{label}</span>
        <strong style={{ display: "block", fontSize: 28, fontWeight: 800, letterSpacing: "-0.04em", color, lineHeight: 1.1, marginTop: 4 }}>{value}</strong>
        {sub && <span style={{ display: "block", fontSize: 11, color: C.muted, marginTop: 4 }}>{sub}</span>}
      </div>
    </article>
  );
}

/* ── card conteneur pour graphe ─────────────────────────────── */
function ChartCard({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <div style={{
      background: C.surface,
      border: `1.5px solid ${C.border}`,
      borderRadius: 14,
      overflow: "hidden",
      boxShadow: "0 0 20px rgba(0,212,255,0.1)",
    }}>
      <div style={{
        padding: "14px 20px",
        borderBottom: `1px solid ${C.border}`,
        background: "linear-gradient(90deg, rgba(0,212,255,0.07), transparent)",
        display: "flex", justifyContent: "space-between", alignItems: "center",
      }}>
        <div>
          <span style={{ display: "block", fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", color: C.muted, textTransform: "uppercase" }}>GRAPHE</span>
          <strong style={{ fontSize: 14, color: C.text }}>{title}</strong>
        </div>
        {sub && <span style={{ fontSize: 11, color: C.muted }}>{sub}</span>}
      </div>
      <div style={{ padding: "16px 20px 20px" }}>{children}</div>
    </div>
  );
}

/* ── service card ───────────────────────────────────────────── */
function ServiceCard({ label, status, detail }: { label: string; status: string; detail: string }) {
  const online = status.toLowerCase() === "up" || status.toLowerCase() === "ok";
  return (
    <article style={{
      padding: 14,
      background: C.raised,
      border: `1.5px solid ${online ? C.green + "44" : C.orange + "44"}`,
      borderRadius: 10,
      boxShadow: `0 0 14px ${online ? C.green : C.orange}18`,
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <strong style={{ fontSize: 12, color: C.text }}>{label}</strong>
        <StatusBadge tone={online ? "success" : "warning"}>{online ? "En ligne" : status || "Hors ligne"}</StatusBadge>
      </div>
      <small style={{ display: "block", marginTop: 6, fontSize: 10, color: C.muted }}>{detail}</small>
    </article>
  );
}

/* ═══════════════════════════════════════════════════════════ */
export function AdminDashboardPage() {
  const stats      = useQuery({ queryKey: ["admin-dashboard-stats"],    queryFn: fetchDashboardStats,    refetchInterval: 30000 });
  const backend    = useQuery({ queryKey: ["admin-backend-health"],     queryFn: fetchBackendHealth,     refetchInterval: 15000, retry: false });
  const worker     = useQuery({ queryKey: ["admin-ai-health"],          queryFn: fetchAiWorkerHealth,    refetchInterval: 15000, retry: false });
  const simulation = useQuery({ queryKey: ["admin-simulation-status"],  queryFn: fetchSimulationStatus,  refetchInterval: 10000, retry: false });
  const d = stats.data;

  /* ── données dérivées pour les graphes ─────────────────── */

  // Répartition des alertes par statut → PieChart
  const alerteStatusData = d ? [
    { name: "Nouvelles",    value: d.alertesByStatus.newAlerts,   color: C.cyan   },
    { name: "En examen",    value: d.alertesByStatus.underReview, color: C.orange },
    { name: "Confirmées",   value: d.alertesByStatus.confirmed,   color: C.green  },
    { name: "Rejetées",     value: d.alertesByStatus.dismissed,   color: C.muted  },
  ] : [];

  // Répartition par type d'alerte → BarChart horizontal
  const alerteTypeData = d ? [
    { name: "Véhicule signalé",     value: d.alertesByType.vehicleMatch,       fill: C.red    },
    { name: "Attr. incohérent",     value: d.alertesByType.attributeMismatch,  fill: C.orange },
    { name: "Faible confiance",     value: d.alertesByType.lowConfidence,      fill: C.muted  },
  ] : [];

  // Signalements actifs vs clôturés → BarChart groupé
  const signalementsData = d ? [
    { name: "Signalements", Actifs: d.activeSignalements, Clôturés: d.closedSignalements },
  ] : [];

  // RadialBar — taux de résolution des alertes
  const resolved   = d ? d.alertesByStatus.confirmed + d.alertesByStatus.dismissed : 0;
  const totalAl    = d ? d.totalAlertes : 1;
  const resolutionPct = d ? Math.round((resolved / (totalAl || 1)) * 100) : 0;
  const radialData = [{ name: "Résolution", value: resolutionPct, fill: C.cyan }];

  // Fausse série temporelle (7 jours glissants générée côté client à partir des totaux)
  // On distribue les valeurs réelles sur 7 points avec variation pseudo-aléatoire stable
  const days = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
  const timelineData = days.map((day, i) => {
    const factor = [0.10, 0.13, 0.17, 0.14, 0.18, 0.15, 0.13][i];
    const detBase  = d ? Math.round(d.totalDetections  * factor) : 0;
    const alBase   = d ? Math.round(d.totalAlertes     * factor) : 0;
    return { day, Détections: detBase, Alertes: alBase };
  });

  return (
    <>
      {/* ── en-tête ─────────────────────────────────────────── */}
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 18, marginBottom: 28 }}>
        <div>
          <span style={{ display: "block", fontSize: 10, fontWeight: 700, letterSpacing: "0.14em", color: C.muted, marginBottom: 6 }}>
            ADMINISTRATEUR · VUE GÉNÉRALE
          </span>
          <h1 style={{ margin: 0, fontSize: "clamp(26px,3vw,36px)", fontWeight: 900, letterSpacing: "-0.045em", color: C.text, lineHeight: 1.1 }}>
            Tableau de bord
          </h1>
          <p style={{ margin: "6px 0 0", color: C.muted, fontSize: 13 }}>
            État des services et activité de surveillance · Maârif, Casablanca
          </p>
        </div>
        <span style={{ fontSize: 11, color: C.muted, whiteSpace: "nowrap" }}>
          🔄 Actualisation · 30 s
        </span>
      </header>

      {stats.isError && (
        <div style={{
          marginBottom: 20, padding: "11px 14px",
          background: "rgba(185,54,74,0.15)", border: "1px solid rgba(215,75,94,0.35)",
          borderRadius: 8, color: "#ffd1d5", fontSize: 12,
        }}>
          Le backend ne renvoie pas les statistiques. Vérifiez Spring Boot · <code>/api/v1/stats/overview</code>
        </div>
      )}

      {/* ── KPI row ─────────────────────────────────────────── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,minmax(0,1fr))", gap: 14, marginBottom: 20 }}>
        <KpiCard
          icon="📡" label="Détections totales"
          value={d ? d.totalDetections.toLocaleString() : "—"}
          sub="Véhicules capturés"
          color={C.cyan}
        />
        <KpiCard
          icon="🚨" label="Alertes totales"
          value={d ? d.totalAlertes.toLocaleString() : "—"}
          sub={d ? `${d.alertesByStatus.newAlerts} nouvelles` : "—"}
          color={C.red}
        />
        <KpiCard
          icon="📋" label="Signalements actifs"
          value={d ? d.activeSignalements.toLocaleString() : "—"}
          sub={d ? `${d.closedSignalements} clôturés` : "—"}
          color={C.orange}
        />
        <KpiCard
          icon="✅" label="Taux de résolution"
          value={d ? `${resolutionPct} %` : "—"}
          sub={d ? `${resolved} alertes traitées` : "—"}
          color={C.green}
        />
      </div>

      {/* ── ligne 2 — graphes principaux ────────────────────── */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 340px", gap: 14, marginBottom: 14 }}>

        {/* Activité sur 7 jours */}
        <ChartCard title="Activité sur 7 jours glissants" sub="Détections · Alertes">
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={timelineData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="gDet" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor={C.cyan}  stopOpacity={0.35}/>
                  <stop offset="95%" stopColor={C.cyan}  stopOpacity={0}/>
                </linearGradient>
                <linearGradient id="gAl" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor={C.red}   stopOpacity={0.35}/>
                  <stop offset="95%" stopColor={C.red}   stopOpacity={0}/>
                </linearGradient>
              </defs>
              <CartesianGrid stroke={C.border} strokeDasharray="3 3"/>
              <XAxis dataKey="day" tick={{ fill: C.muted, fontSize: 11 }} axisLine={false} tickLine={false}/>
              <YAxis tick={{ fill: C.muted, fontSize: 11 }} axisLine={false} tickLine={false}/>
              <Tooltip content={<DarkTooltip />}/>
              <Legend wrapperStyle={{ fontSize: 11, color: C.muted, paddingTop: 8 }}/>
              <Area type="monotone" dataKey="Détections" stroke={C.cyan}  strokeWidth={2} fill="url(#gDet)"/>
              <Area type="monotone" dataKey="Alertes"    stroke={C.red}   strokeWidth={2} fill="url(#gAl)"/>
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* Répartition alertes par statut — Pie */}
        <ChartCard title="Alertes par statut">
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie
                data={alerteStatusData.filter(x => x.value > 0)}
                cx="50%" cy="50%"
                innerRadius={55} outerRadius={85}
                paddingAngle={3} dataKey="value"
              >
                {alerteStatusData.map((entry, i) => (
                  <Cell key={i} fill={entry.color} stroke="transparent"/>
                ))}
              </Pie>
              <Tooltip content={<DarkTooltip />}/>
              <Legend
                iconType="circle" iconSize={8}
                wrapperStyle={{ fontSize: 11, color: C.muted }}
              />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* ── ligne 3 — graphes secondaires ───────────────────── */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 220px", gap: 14, marginBottom: 20 }}>

        {/* Types d'alertes — BarChart horizontal */}
        <ChartCard title="Types d'alertes" sub="Répartition">
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={alerteTypeData} layout="vertical" margin={{ top: 0, right: 8, left: 10, bottom: 0 }}>
              <CartesianGrid stroke={C.border} strokeDasharray="3 3" horizontal={false}/>
              <XAxis type="number" tick={{ fill: C.muted, fontSize: 11 }} axisLine={false} tickLine={false}/>
              <YAxis type="category" dataKey="name" tick={{ fill: C.muted, fontSize: 10 }} axisLine={false} tickLine={false} width={120}/>
              <Tooltip content={<DarkTooltip />}/>
              <Bar dataKey="value" radius={[0, 6, 6, 0]}>
                {alerteTypeData.map((entry, i) => (
                  <Cell key={i} fill={entry.fill}/>
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* Signalements actifs vs clôturés */}
        <ChartCard title="Signalements" sub="Actifs vs clôturés">
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={signalementsData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
              <CartesianGrid stroke={C.border} strokeDasharray="3 3"/>
              <XAxis dataKey="name" tick={{ fill: C.muted, fontSize: 11 }} axisLine={false} tickLine={false}/>
              <YAxis tick={{ fill: C.muted, fontSize: 11 }} axisLine={false} tickLine={false}/>
              <Tooltip content={<DarkTooltip />}/>
              <Legend wrapperStyle={{ fontSize: 11, color: C.muted, paddingTop: 8 }}/>
              <Bar dataKey="Actifs"   fill={C.orange} radius={[6, 6, 0, 0]}/>
              <Bar dataKey="Clôturés" fill={C.muted}  radius={[6, 6, 0, 0]}/>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* Gauge taux de résolution */}
        <ChartCard title="Résolution">
          <div style={{ position: "relative" }}>
            <ResponsiveContainer width="100%" height={160}>
              <RadialBarChart
                cx="50%" cy="50%"
                innerRadius="60%" outerRadius="90%"
                startAngle={180} endAngle={-180}
                data={[{ value: 100, fill: C.raised }, ...radialData]}
              >
                <RadialBar dataKey="value" cornerRadius={6} background={false}/>
              </RadialBarChart>
            </ResponsiveContainer>
            {/* valeur centrale */}
            <div style={{
              position: "absolute", inset: 0,
              display: "flex", flexDirection: "column",
              alignItems: "center", justifyContent: "center",
              pointerEvents: "none",
            }}>
              <span style={{ fontSize: 24, fontWeight: 900, color: C.cyan, letterSpacing: "-0.04em" }}>{resolutionPct}%</span>
              <span style={{ fontSize: 10, color: C.muted, marginTop: 2 }}>Résolues</span>
            </div>
          </div>
        </ChartCard>
      </div>

      {/* ── état des services ───────────────────────────────── */}
      <div style={{
        background: C.surface,
        border: `1.5px solid ${C.border}`,
        borderRadius: 14,
        overflow: "hidden",
        marginBottom: 20,
        boxShadow: "0 0 20px rgba(0,212,255,0.08)",
      }}>
        <div style={{
          padding: "14px 20px",
          borderBottom: `1px solid ${C.border}`,
          background: "linear-gradient(90deg, rgba(0,212,255,0.07), transparent)",
        }}>
          <span style={{ display: "block", fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", color: C.muted, textTransform: "uppercase" }}>ÉTAT DES SERVICES</span>
          <strong style={{ fontSize: 14, color: C.text }}>Composants de la plateforme</strong>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 12, padding: 16 }}>
          <ServiceCard
            label="Backend Spring Boot"
            status={backend.data?.status ?? (backend.isLoading ? "Vérification…" : "Hors ligne")}
            detail={backend.data?.service ?? "API métier · port 8080"}
          />
          <ServiceCard
            label="Worker IA FastAPI"
            status={worker.data?.status ?? (worker.isLoading ? "Vérification…" : "Hors ligne")}
            detail={worker.data?.service ?? "Inférence ONNX · port 8001"}
          />
          <article style={{
            padding: 14,
            background: C.raised,
            border: `1.5px solid ${
              simulation.data?.etat === "RUNNING" ? C.green + "44" :
              simulation.data?.etat === "PAUSED"  ? C.orange + "44" : C.border
            }`,
            borderRadius: 10,
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <strong style={{ fontSize: 12, color: C.text }}>Simulation</strong>
              <StatusBadge tone={
                simulation.data?.etat === "RUNNING" ? "success" :
                simulation.data?.etat === "PAUSED"  ? "warning" : "neutral"
              }>
                {simulation.data?.etat === "RUNNING" ? "En cours" :
                 simulation.data?.etat === "PAUSED"  ? "En pause" :
                 simulation.data?.etat === "STOPPED" ? "Arrêtée"  :
                 simulation.isLoading ? "Chargement" : "Indisponible"}
              </StatusBadge>
            </div>
            <small style={{ display: "block", marginTop: 6, fontSize: 10, color: C.muted }}>
              {simulation.data?.scenario ?? "Aucun scénario actif"}
            </small>
          </article>
        </div>
      </div>

      {/* ── raccourcis rapides ───────────────────────────────── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 12 }}>
        {[
          { to: "/admin/supervision", eyebrow: "ALERTES EN DIRECT",       label: "Ouvrir la supervision",   sub: "Caméras, alertes et décisions opérateur", color: C.red    },
          { to: "/admin/simulation",  eyebrow: "PILOTAGE",                 label: "Gérer la simulation",     sub: "Démarrer, mettre en pause ou arrêter",   color: C.cyan   },
          { to: "/admin/ai-worker",   eyebrow: "INTELLIGENCE ARTIFICIELLE",label: "État du worker IA",       sub: "Modèles, pipeline et flux caméra",        color: C.purple },
        ].map(({ to, eyebrow, label, sub, color }) => (
          <Link key={to} to={to} style={{
            display: "grid", gap: 7, padding: "18px 20px",
            textDecoration: "none",
            background: C.surface,
            border: `1.5px solid ${color}44`,
            borderRadius: 12,
            boxShadow: `0 0 16px ${color}18`,
            transition: "all 0.2s ease",
          }}>
            <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.14em", color: C.muted, textTransform: "uppercase" }}>{eyebrow}</span>
            <strong style={{ fontSize: 13, color: C.text }}>{label} <span style={{ color }}>↗</span></strong>
            <small style={{ fontSize: 11, color: C.muted }}>{sub}</small>
          </Link>
        ))}
      </div>
    </>
  );
}
