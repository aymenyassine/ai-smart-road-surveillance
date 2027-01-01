import { NetworkPlan } from "./NetworkPlan";
import { ArrowRight, LockKeyhole } from "lucide-react";
import { SmartRoadBrand } from "../components/SmartRoadBrand";
import "./login.css";

export type LoginScreenProps = {
  initialized: boolean;
  authenticated: boolean;
  error: string | null;
  username?: string;
  onLogin: () => void;
  onLogout: () => void;
};

export function LoginScreen({ initialized, authenticated, error, username, onLogin, onLogout }: LoginScreenProps) {
  return (
    <main className="sr-login">
      <section className="sr-login-intro" aria-label="SmartRoad">
        <SmartRoadBrand className="sr-brand-inverse" />
        <div className="sr-login-copy">
          <p className="sr-login-location">Casablanca</p>
          <h1>Supervision du réseau routier</h1>
          <p>Suivez la circulation, les caméras et les alertes depuis votre espace de travail.</p>
        </div>
        <div className="sr-plan-wrap">
          <NetworkPlan />
          <span className="sr-plan-caption">Schéma du réseau</span>
        </div>
      </section>
      <section className="sr-login-access">
        <div className="sr-login-mobile-brand"><SmartRoadBrand /></div>
        <div className="sr-login-form">
          <h2>Connexion</h2>
          <p className="sr-login-description">Accédez à votre espace de supervision.</p>
          {error && <div className="sr-login-error" role="alert">Connexion indisponible : {error}</div>}
          {authenticated && (
            <div className="sr-login-error" role="alert">
              Le compte {username} ne dispose pas d’un rôle autorisé.
            </div>
          )}
          <button className="sr-login-button" disabled={!initialized}
            onClick={authenticated ? onLogout : onLogin}>
            {!initialized ? "Vérification de la session" : authenticated ? "Changer de compte" : "Se connecter"}
            <ArrowRight size={18} strokeWidth={1.8} aria-hidden="true" />
          </button>
          <p className="sr-login-security"><LockKeyhole size={15} strokeWidth={1.7} aria-hidden="true" /> Authentification via Keycloak</p>
        </div>
        <div className="sr-login-footer">SmartRoad <span>Casablanca</span></div>
      </section>
    </main>
  );
}
