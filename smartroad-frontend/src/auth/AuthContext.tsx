import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { KeycloakTokenParsed } from "keycloak-js";
import { keycloak, keycloakConfig } from "./keycloak";
import { parseSmartRoadRoles, type SmartRoadRole } from "./roles";

type SmartRoadTokenParsed = KeycloakTokenParsed & {
  preferred_username?: string;
  email?: string;
};

export type AuthUser = {
  sub?: string;
  username: string;
  email?: string;
  roles: SmartRoadRole[];
};

type AuthContextValue = {
  initialized: boolean;
  authenticated: boolean;
  error: string | null;
  token: string | undefined;
  user: AuthUser | null;
  login: () => Promise<void>;
  logout: () => Promise<void>;
  hasRole: (role: SmartRoadRole) => boolean;
  keycloakUrl: string;
  realm: string;
  clientId: string;
};

const AuthContext = createContext<AuthContextValue | null>(null);

let keycloakInitPromise: Promise<boolean> | null = null;

function initKeycloakOnce(): Promise<boolean> {
  if (!keycloakInitPromise) {
    keycloakInitPromise = keycloak.init({
      onLoad: "check-sso",
      pkceMethod: "S256",
      checkLoginIframe: false,
    });
  }
  return keycloakInitPromise;
}

function extractUser(): AuthUser | null {
  if (!keycloak.authenticated || !keycloak.tokenParsed) {
    return null;
  }
  const parsed: SmartRoadTokenParsed = keycloak.tokenParsed;
  return {
    sub: parsed.sub,
    username: parsed.preferred_username || parsed.sub || "utilisateur",
    email: parsed.email,
    roles: parseSmartRoadRoles(parsed.realm_access?.roles),
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [initialized, setInitialized] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [token, setToken] = useState<string | undefined>(undefined);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [error, setError] = useState<string | null>(null);

  const syncState = useCallback(() => {
    setAuthenticated(Boolean(keycloak.authenticated));
    setToken(keycloak.token);
    setUser(extractUser());
  }, []);

  useEffect(() => {
    let active = true;

    keycloak.onAuthSuccess = () => {
      if (active) syncState();
    };
    keycloak.onAuthRefreshSuccess = () => {
      if (active) syncState();
    };
    keycloak.onAuthLogout = () => {
      if (active) syncState();
    };
    keycloak.onTokenExpired = () => {
      keycloak
        .updateToken(30)
        .then(() => {
          if (active) syncState();
        })
        .catch(() => {
          if (active) syncState();
        });
    };

    initKeycloakOnce()
      .then(() => {
        if (!active) return;
        syncState();
        setInitialized(true);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Impossible de contacter Keycloak"
        );
        setInitialized(true);
      });

    return () => {
      active = false;
    };
  }, [syncState]);

  const login = useCallback(async () => {
    await keycloak.login({
      redirectUri: `${window.location.origin}/`,
    });
  }, []);

  const logout = useCallback(async () => {
    await keycloak.logout({
      redirectUri: `${window.location.origin}/`,
    });
  }, []);

  const hasRole = useCallback(
    (role: SmartRoadRole) => Boolean(user?.roles.includes(role)),
    [user]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      initialized,
      authenticated,
      error,
      token,
      user,
      login,
      logout,
      hasRole,
      keycloakUrl: keycloakConfig.url,
      realm: keycloakConfig.realm,
      clientId: keycloakConfig.clientId,
    }),
    [initialized, authenticated, error, token, user, login, logout, hasRole]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
