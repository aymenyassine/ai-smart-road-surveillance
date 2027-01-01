import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Cpu, Video } from "lucide-react";
import { fetchCameras } from "../../api/cameras";
import { analyzeCapture, fetchActiveStreams } from "../../api/aiWorker";
import { fetchAiWorkerHealth } from "../../api/system";
import { Button } from "../../components/ui/Button";
import { EmptyState, ErrorAlert } from "../../components/ui/FeedbackStates";
import { FormField, Select } from "../../components/ui/FormField";
import {
  Panel,
  PanelAction,
  PanelBody,
  PanelDescription,
  PanelFooter,
  PanelHeader,
  PanelTitle,
} from "../../components/ui/Panel";
import { StatusBadge } from "../../components/ui/StatusBadge";

const AI_STREAM_BASE_URL =
  (import.meta.env.VITE_AI_WORKER_STREAM_URL as string | undefined) ?? "http://localhost:8001";

interface MergedCameraStream {
  id: string;
  nom: string;
  isStreaming: boolean;
  hasFrame: boolean;
}

function ModelStatus({
  label,
  loaded,
}: {
  label: string;
  loaded: boolean | undefined;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/25 px-3.5 py-2.5">
      <span className="text-xs font-medium text-foreground">{label}</span>
      <StatusBadge tone={loaded ? "success" : "warning"} dot>
        {loaded ? "Chargé" : "Non disponible"}
      </StatusBadge>
    </div>
  );
}

export function AiWorkerPage() {
  const worker = useQuery({
    queryKey: ["ai-worker-health"],
    queryFn: fetchAiWorkerHealth,
    refetchInterval: 10000,
    retry: false,
  });
  const cameras = useQuery({
    queryKey: ["ai-worker-cameras"],
    queryFn: () => fetchCameras(true),
    retry: false,
  });
  const activeStreams = useQuery({
    queryKey: ["ai-worker-streams"],
    queryFn: fetchActiveStreams,
    refetchInterval: 3000,
    retry: false,
  });

  const [cameraId, setCameraId] = useState("");
  const [loadedFrames, setLoadedFrames] = useState<Record<string, boolean>>({});
  const [file, setFile] = useState<File | null>(null);
  const [sendToBackend, setSendToBackend] = useState(true);
  const streamImgRef = useRef<HTMLImageElement | null>(null);

  const mergedCameras = useMemo<MergedCameraStream[]>(() => {
    const streamMap = new Map(
      (activeStreams.data ?? []).map((stream) => [stream.camera_id, stream]),
    );
    const seenIds = new Set<string>();
    const merged: MergedCameraStream[] = [];

    for (const camera of cameras.data ?? []) {
      seenIds.add(camera.id);
      const stream = streamMap.get(camera.id);
      const isStreaming = stream !== undefined;
      merged.push({
        id: camera.id,
        nom: camera.nom,
        isStreaming,
        hasFrame: stream?.has_frame ?? isStreaming,
      });
    }

    for (const stream of activeStreams.data ?? []) {
      if (seenIds.has(stream.camera_id)) {
        continue;
      }
      seenIds.add(stream.camera_id);
      merged.push({
        id: stream.camera_id,
        nom: stream.camera_id,
        isStreaming: true,
        hasFrame: stream.has_frame ?? true,
      });
    }

    return merged;
  }, [cameras.data, activeStreams.data]);

  const selectedCameraId = cameraId || mergedCameras[0]?.id || "";
  const selectedCamera =
    mergedCameras.find((camera) => camera.id === selectedCameraId) ?? null;
  const selectedIsStreaming = selectedCamera?.isStreaming ?? false;
  const selectedHasActiveFrame = Boolean(
    selectedCamera &&
      (selectedCamera.hasFrame ||
        (selectedCamera.isStreaming && loadedFrames[selectedCamera.id])),
  );

  useEffect(() => {
    const img = streamImgRef.current;
    return () => {
      if (img) {
        img.src = "";
      }
    };
  }, [selectedCameraId, selectedIsStreaming]);

  const analyze = useMutation({
    mutationFn: () => {
      const targetCamera = selectedCameraId;
      if (!file) throw new Error("Choisis une image JPEG.");
      if (!targetCamera) throw new Error("Aucune caméra active n’est disponible.");
      return analyzeCapture(file, targetCamera, sendToBackend);
    },
  });
  const result = analyze.data;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div className="space-y-1">
          <span className="type-eyebrow text-muted-foreground">
            ADMINISTRATEUR · FASTAPI / ONNX
          </span>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground text-balance">
            Worker IA
          </h1>
          <p className="text-sm text-muted-foreground text-pretty">
            État des modèles, flux vidéo virtuel et test du pipeline de détection.
          </p>
        </div>
        <StatusBadge
          tone={worker.data?.status === "ok" ? "success" : "warning"}
          dot
        >
          {worker.isLoading
            ? "Vérification…"
            : worker.data?.status === "ok"
              ? "En ligne"
              : "Indisponible"}
        </StatusBadge>
      </header>

      {worker.isError && (
        <ErrorAlert
          title="Worker IA inaccessible"
          message="Le worker IA ne répond pas à /ai/health. Vérifie que le service FastAPI est démarré."
        />
      )}

      <Panel>
        <PanelHeader>
          <div className="flex items-center gap-2">
            <Cpu className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <PanelTitle>État des modèles et workers</PanelTitle>
          </div>
          <PanelDescription>
            <code className="font-mono">GET /health</code> · 4 modèles ONNX et pipelines d&apos;ingestion
          </PanelDescription>
          <PanelAction>
            <span className="text-xs text-muted-foreground">
              Actualisé automatiquement
            </span>
          </PanelAction>
        </PanelHeader>

        <PanelBody>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <ModelStatus
              label="Détection des véhicules"
              loaded={worker.data?.vehicle_model_loaded}
            />
            <ModelStatus
              label="Détection des plaques"
              loaded={worker.data?.plate_model_loaded}
            />
            <ModelStatus
              label="Classification véhicule"
              loaded={worker.data?.classifier_model_loaded}
            />
            <ModelStatus
              label="Reconnaissance caractères arabes"
              loaded={worker.data?.arabic_letter_model_loaded}
            />
            <ModelStatus
              label="Pont MQTT → Redis"
              loaded={worker.data?.mqtt_bridge_enabled}
            />
            <ModelStatus
              label="Consommateur Redis"
              loaded={worker.data?.ingestion_worker_enabled}
            />
          </div>
        </PanelBody>
      </Panel>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Panel>
          <PanelHeader>
            <div className="flex items-center gap-2">
              <Video className="size-4 shrink-0 text-primary" aria-hidden="true" />
              <PanelTitle className="tabular-nums">
                Caméras virtuelles ({mergedCameras.length})
              </PanelTitle>
            </div>
            <PanelDescription>FLUX MJPEG</PanelDescription>
            <PanelAction>
              <Select
                aria-label="Caméra du flux"
                value={selectedCameraId}
                onChange={(event) => setCameraId(event.target.value)}
                className="min-h-8 w-auto max-w-56 py-1 text-xs"
              >
                {mergedCameras.map((camera) => (
                  <option key={camera.id} value={camera.id}>
                    {camera.nom} · {camera.id} (
                    {camera.hasFrame ? "Flux actif" : "En attente de trame…"})
                  </option>
                ))}
              </Select>
            </PanelAction>
          </PanelHeader>

          <PanelBody className="space-y-3">
            {cameras.isError && activeStreams.isError && (
              <ErrorAlert
                title="Flux indisponibles"
                message="Impossible de récupérer les caméras actives ni les flux du worker IA."
              />
            )}

            {(cameras.isLoading || activeStreams.isLoading) &&
              mergedCameras.length === 0 && (
                <div className="aspect-video w-full rounded-lg border border-border bg-muted/40 animate-pulse motion-reduce:animate-none" />
              )}

            {selectedCamera ? (
              <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-border bg-surface-subtle">
                {!selectedHasActiveFrame && (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-6 text-center text-xs text-muted-foreground">
                    <StatusBadge tone="warning" dot>
                      En attente de trame…
                    </StatusBadge>
                    <p className="text-pretty">
                      Aucune trame JPEG reçue pour{" "}
                      <code className="font-mono text-foreground">
                        {selectedCamera.id}
                      </code>{" "}
                      pour le moment.
                    </p>
                  </div>
                )}
                {selectedCamera.isStreaming && (
                  <img
                    ref={streamImgRef}
                    className={
                      selectedHasActiveFrame
                        ? "h-full w-full object-contain"
                        : "hidden"
                    }
                    key={selectedCamera.id}
                    src={`${AI_STREAM_BASE_URL}/api/v1/stream/${encodeURIComponent(selectedCamera.id)}`}
                    alt={`Flux MJPEG de la caméra ${selectedCamera.id}`}
                    onLoad={() =>
                      setLoadedFrames((prev) => ({
                        ...prev,
                        [selectedCamera.id]: true,
                      }))
                    }
                    onError={() =>
                      setLoadedFrames((prev) => ({
                        ...prev,
                        [selectedCamera.id]: false,
                      }))
                    }
                  />
                )}
              </div>
            ) : (
              !(cameras.isLoading || activeStreams.isLoading) && (
                <EmptyState
                  icon={<Video className="size-5" />}
                  title="Aucune caméra active ou flux en cours"
                  description="Démarrez une simulation ou activez une caméra pour visualiser le flux MJPEG."
                />
              )
            )}
          </PanelBody>

          <PanelFooter className="text-xs text-muted-foreground">
            <span>
              Source : <code className="font-mono">GET /api/v1/stream</code> et{" "}
              <code className="font-mono">
                GET /api/v1/stream/{"{camera_id}"}
              </code>{" "}
              du worker IA.
            </span>
          </PanelFooter>
        </Panel>

        <Panel>
          <PanelHeader>
            <PanelTitle>Analyser une capture</PanelTitle>
            <PanelDescription>
              <code className="font-mono">POST /api/v1/analyze</code>
            </PanelDescription>
          </PanelHeader>

          <PanelBody className="space-y-4">
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                analyze.mutate();
              }}
            >
              <FormField
                label="Image JPEG"
                hint="L’analyse stocke l’image dans MinIO et transmet le résultat au backend."
              >
                <input
                  type="file"
                  accept="image/jpeg,.jpg,.jpeg"
                  onChange={(event) => {
                    setFile(event.target.files?.[0] ?? null);
                    analyze.reset();
                  }}
                  className="block w-full cursor-pointer rounded-md border border-border bg-card px-3 py-2 text-xs text-foreground file:mr-3 file:rounded file:border-0 file:bg-muted file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-foreground hover:file:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                />
              </FormField>

              <label className="inline-flex min-h-9 cursor-pointer items-center gap-2.5 text-xs font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={sendToBackend}
                  onChange={(event) => setSendToBackend(event.target.checked)}
                  className="size-4 rounded border border-border accent-primary focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                />
                Transmettre également le résultat au backend
              </label>

              <div>
                <Button
                  type="submit"
                  variant="primary"
                  loading={analyze.isPending}
                  disabled={!file || !selectedCameraId}
                >
                  {analyze.isPending
                    ? "Analyse en cours…"
                    : "Analyser et transmettre"}
                </Button>
              </div>
            </form>

            {analyze.isError && (
              <ErrorAlert
                message={
                  analyze.error instanceof Error
                    ? analyze.error.message
                    : "Analyse impossible."
                }
              />
            )}

            {result && (
              <div className="space-y-2.5 rounded-lg border border-border bg-muted/30 p-4 text-xs">
                <span className="type-eyebrow text-muted-foreground">
                  RÉSULTAT DE L’ANALYSE
                </span>
                <p className="font-mono text-base font-semibold tracking-wider text-foreground">
                  {result.analysis.matricule_lu || "Plaque non lue"}
                </p>
                <p className="text-foreground">
                  Véhicule · {result.analysis.categorie_ia || "Non identifié"} ·{" "}
                  {result.analysis.couleur_ia || "Couleur inconnue"}
                </p>
                <p className="text-muted-foreground tabular-nums">
                  Confiance OCR ·{" "}
                  {result.analysis.confiance_ocr == null
                    ? "—"
                    : `${Math.round(result.analysis.confiance_ocr * 100)} %`}
                </p>
                <p className="text-muted-foreground">
                  Capture MinIO ·{" "}
                  <code className="font-mono text-foreground">
                    {result.image_s3_key}
                  </code>
                </p>
                <StatusBadge
                  tone={result.backend?.alert ? "warning" : "success"}
                  dot
                >
                  {result.backend?.alert
                    ? `Alerte ${result.backend.alert.type_alerte}`
                    : result.backend
                      ? "Envoyée au backend"
                      : "Analyse locale terminée"}
                </StatusBadge>
              </div>
            )}
          </PanelBody>
        </Panel>
      </div>
    </div>
  );
}
