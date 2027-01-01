import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "./auth/AuthContext";
import { ThemeProvider } from "./theme/ThemeContext";
import App from "./App";
import "./index.css";
import "./workspace.css";

const queryClient = new QueryClient();

// Affiche un écran de chargement avant que React ne monte,
// pendant le chargement des chunks JS (Vite lazy split).
const splash = document.getElementById("splash");
if (splash) {
  splash.remove();
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ThemeProvider>
          <App />
        </ThemeProvider>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>
);
