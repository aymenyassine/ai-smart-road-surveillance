import { Navigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { SmartRoadRole } from "../auth/roles";
import { LoginScreen } from "./LoginScreen";

export function LoginPage() {
  const { initialized, authenticated, error, login, logout, user } = useAuth();

  if (authenticated) {
    if (user?.roles.includes(SmartRoadRole.ADMIN)) return <Navigate to="/admin/dashboard" replace />;
    if (user?.roles.includes(SmartRoadRole.REPORT_MANAGER)) return <Navigate to="/manager/signalements" replace />;
    if (user?.roles.includes(SmartRoadRole.OPERATOR)) return <Navigate to="/operator/supervision" replace />;
  }

  return (
    <LoginScreen initialized={initialized} authenticated={authenticated} error={error}
      username={user?.username} onLogin={() => void login()} onLogout={() => void logout()} />
  );
}

