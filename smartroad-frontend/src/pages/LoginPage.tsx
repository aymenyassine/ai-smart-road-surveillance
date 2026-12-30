import { useEffect, useRef, useState } from "react";
import { ArrowRight, Bell, Camera, LockKeyhole, MapPin, Moon, Radio, Sun, Video } from "lucide-react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { SmartRoadRole } from "../auth/roles";
import { useTheme } from "../theme/ThemeContext";
import "./login.css";

function RoadBrandMark() {
  return <svg className="sr-login-mark" viewBox="0 0 48 48" fill="currentColor" aria-hidden="true"><path fillRule="evenodd" d="M2 40C11 23 23 12 46 7 32 15 25 25 22 40H2Zm17-12 2-3 1.5.7-2 3-1.5-.7Zm4.8-6.3 2.9-3.1 1.3 1-2.8 3.1-1.4-1Zm5.9-5.5 3.9-2.6.9 1.3-3.7 2.7-1.1-1.4Z"/></svg>;
}

function RoadPreview() {
  return <div className="sr-map" role="img" aria-label="Carte illustrative des zones de surveillance à Casablanca">
    <svg viewBox="0 0 620 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <pattern id="sr-blocks" width="68" height="48" patternUnits="userSpaceOnUse" patternTransform="rotate(-22)">
          <rect width="68" height="48" fill="#dce8d9"/>
          <rect x="5" y="5" width="26" height="15" rx="3" fill="#cbdcc8"/>
          <rect x="36" y="5" width="26" height="15" rx="3" fill="#cedfcb"/>
          <rect x="5" y="26" width="57" height="16" rx="3" fill="#c8dac5"/>
          <path d="M0 0H68 M0 23H68 M0 0V48 M34 0V23" stroke="#f5f7ed" strokeWidth="5" fill="none"/>
        </pattern>
      </defs>
      <rect width="620" height="300" fill="url(#sr-blocks)"/>
      <path d="M0 0H156L132 45 104 72 83 119 48 160 0 185Z" fill="#a9cbc1"/>
      <path d="M156 0 132 45 104 72 83 119 48 160 0 185" stroke="#f1f4df" strokeWidth="7" fill="none"/>
      <path d="M-10 258 Q130 190 238 168 T420 101 T640 52 M188 -15 Q220 70 292 130 T440 320 M40 318 Q160 250 260 253 T635 188" fill="none" stroke="#a9bd9f" strokeWidth="15"/>
      <path d="M-10 258 Q130 190 238 168 T420 101 T640 52 M188 -15 Q220 70 292 130 T440 320 M40 318 Q160 250 260 253 T635 188" fill="none" stroke="#faf9e9" strokeWidth="10"/>
      <path d="M116 204 Q185 177 238 168 T343 139" stroke="#318365" strokeWidth="5" strokeLinecap="round" fill="none"/>
      <g fill="#435e48" fontSize="12" fontFamily="Segoe UI, sans-serif">
        <text x="162" y="95">Anfa</text><text x="370" y="73">Centre-ville</text><text x="445" y="239">Roches Noires</text>
        <text x="18" y="92" fill="#527d73">Atlantique</text>
      </g>
      {[[238,168],[420,101],[292,130],[150,224]].map(([x,y],i)=><g key={x} transform={`translate(${x} ${y})`}>
        <circle r="23" fill={i===2 ? "#d89240" : "#398763"} opacity=".18"/>
        <circle r="12" fill={i===2 ? "#b66a24" : "#176649"} stroke="#fff" strokeWidth="2.5"/>
        <path d="M-5 -3H2V3H-5Z M2 -1 6 -4V4L2 1Z" fill="#fff"/>
      </g>)}
    </svg>
    <span className="sr-map-caption"><MapPin size={13}/> Casablanca · aperçu</span>
  </div>;
}

export function LoginPage() {
  const { initialized, authenticated, error, login, logout, user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const redirectStarted = useRef(false);
  const [redirectError, setRedirectError] = useState(false);
  useEffect(() => {
    if (!initialized || authenticated || error || redirectStarted.current) return;
    redirectStarted.current = true;
    void login().catch(() => setRedirectError(true));
  }, [initialized, authenticated, error, login]);
  if (authenticated) {
    if (user?.roles.includes(SmartRoadRole.ADMIN)) return <Navigate to="/admin/dashboard" replace />;
    if (user?.roles.includes(SmartRoadRole.REPORT_MANAGER)) return <Navigate to="/manager/signalements" replace />;
    if (user?.roles.includes(SmartRoadRole.OPERATOR)) return <Navigate to="/operator/supervision" replace />;
  }
  return <main className="sr-login">
    <section className="sr-preview" aria-label="Aperçu de démonstration">
      <header className="sr-login-brand"><RoadBrandMark/><strong>SmartRoad</strong><span>CASABLANCA</span></header>
      <div className="sr-preview-heading"><span className="sr-eyebrow"><Radio size={15}/> CENTRE DE SUPERVISION</span>
        <h2>Vue du réseau routier</h2><p>Un aperçu de la console de surveillance assistée par IA.</p></div>
      <div className="sr-map-panel"><div className="sr-panel-heading"><span><MapPin size={17}/> Carte des zones</span><small>Démo</small></div><RoadPreview/></div>
      <div className="sr-preview-cards">
        <article><span className="sr-icon"><Video size={20}/></span><div><h3>Caméras</h3><p>Suivi des points de capture</p></div><Camera size={16} className="sr-card-end"/></article>
        <article><span className="sr-icon"><Bell size={20}/></span><div><h3>Alertes IA</h3><p>Détections et signalements</p></div></article>
      </div>
      <p className="sr-demo-note">Illustration de démonstration · données opérationnelles protégées</p>
    </section>
    <section className="sr-access" aria-label="Connexion opérateur">
      <button className="sr-theme" type="button" onClick={toggleTheme} aria-label={theme === "dark" ? "Activer le thème clair" : "Activer le thème sombre"}>{theme === "dark" ? <Sun size={19}/> : <Moon size={19}/>}</button>
      <div className="sr-access-inner"><span className="sr-icon sr-lock"><LockKeyhole size={23}/></span>
        <span className="sr-eyebrow">ACCÈS OPÉRATEUR</span>
        <h1>Connexion</h1><p>Connectez-vous pour accéder à votre console de supervision routière.</p>
        {redirectError && <div className="sr-error" role="alert">Impossible d’ouvrir Keycloak. Réessayez.</div>}
        {error && <div className="sr-error" role="alert">Erreur Keycloak : {error}</div>}
        {authenticated && <div className="sr-error" role="alert">Ce compte ne possède pas de rôle autorisé.</div>}
        <button className="sr-login-button" type="button" disabled={!initialized} onClick={() => void (authenticated ? logout() : login())}>
          { !initialized ? "Vérification de la session…" : authenticated ? "Se déconnecter" : "Se connecter avec Keycloak" } <ArrowRight size={18}/>
        </button>
        <div className="sr-secure"><LockKeyhole size={15}/> Authentification sécurisée par Keycloak</div>
      </div>
    </section>
  </main>;
}


