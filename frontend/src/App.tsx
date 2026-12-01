import { useQuery } from "@tanstack/react-query";
import axios from "axios";

type HealthResponse = {
  status: string;
  service: string;
  timestamp?: string;
  onnxruntime_version?: string;
};

export default function App() {
  const backend = useQuery<HealthResponse>({
    queryKey: ["backend-health"],
    queryFn: async () => (await axios.get("/api/v1/health")).data,
    retry: false,
  });

  const aiWorker = useQuery<HealthResponse>({
    queryKey: ["ai-worker-health"],
    queryFn: async () => (await axios.get("/ai/health")).data,
    retry: false,
  });

  return (
    <div className="min-h-screen bg-slate-50 p-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-rose-800">
            EMSI Casablanca — PFA
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            AI Smart Road Surveillance
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Environnement React 19 + TypeScript + Tailwind CSS 4 + Leaflet prêt au développement.
          </p>
        </header>

        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-700">
              Backend Spring Boot (:8080)
            </h2>
            <p className="mt-2 text-sm">
              {backend.isLoading && "Vérification..."}
              {backend.isError && (
                <span className="font-medium text-amber-600">
                  Hors ligne — lancer <code>mvn spring-boot:run</code> dans <code>backend/</code>
                </span>
              )}
              {backend.data && (
                <span className="font-semibold text-emerald-600">
                  EN LIGNE ({backend.data.status})
                </span>
              )}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-700">
              Worker IA FastAPI / ONNX (:8001)
            </h2>
            <p className="mt-2 text-sm">
              {aiWorker.isLoading && "Vérification..."}
              {aiWorker.isError && (
                <span className="font-medium text-amber-600">
                  Hors ligne — lancer <code>docker compose up -d</code>
                </span>
              )}
              {aiWorker.data && (
                <span className="font-semibold text-emerald-600">
                  EN LIGNE (ONNX Runtime {aiWorker.data.onnxruntime_version})
                </span>
              )}
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
