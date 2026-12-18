import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { fetchCameras } from "../../api/cameras";
import { analyzeCapture, fetchActiveStreams } from "../../api/aiWorker";
import { fetchAiWorkerHealth } from "../../api/system";
import { StatusBadge } from "../../components/ui/StatusBadge";

const AI_STREAM_BASE_URL =
  (import.meta.env.VITE_AI_WORKER_STREAM_URL as string | undefined) ?? "http://localhost:8001";

interface MergedCameraStream {
  id: string;
  nom: string;
  isStreaming: boolean;
  hasFrame: boolean;
}

function ModelStatus({ label, loaded }: { label: string; loaded: boolean | undefined }) {
  return <div className="model-status"><span className="eyebrow">{label}</span><StatusBadge tone={loaded ? "success" : "warning"}>{loaded ? "Chargé" : "Non disponible"}</StatusBadge></div>;
}

export function AiWorkerPage() {
  const worker = useQuery({ queryKey: ["ai-worker-health"], queryFn: fetchAiWorkerHealth, refetchInterval: 10000, retry: false });
  const cameras = useQuery({ queryKey: ["ai-worker-cameras"], queryFn: () => fetchCameras(true), retry: false });
  const activeStreams = useQuery({ queryKey: ["ai-worker-streams"], queryFn: fetchActiveStreams, refetchInterval: 3000, retry: false });
  const [cameraId, setCameraId] = useState("");
  const [loadedFrames, setLoadedFrames] = useState<Record<string, boolean>>({});
  const [file, setFile] = useState<File | null>(null);
  const [sendToBackend, setSendToBackend] = useState(true);
  const streamImgRef = useRef<HTMLImageElement | null>(null);

  const mergedCameras = useMemo<MergedCameraStream[]>(() => {
    const streamMap = new Map(
      (activeStreams.data ?? []).map((stream) => [stream.camera_id, stream])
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
  const selectedCamera = mergedCameras.find((camera) => camera.id === selectedCameraId) ?? null;
  const selectedIsStreaming = selectedCamera?.isStreaming ?? false;
  const selectedHasActiveFrame = Boolean(
    selectedCamera &&
      (selectedCamera.hasFrame || (selectedCamera.isStreaming && loadedFrames[selectedCamera.id]))
  );

  useEffect(() => {
    const img = streamImgRef.current;
    return () => {
      if (img) {
        img.src = "";
      }
    };
  }, [selectedCameraId, selectedIsStreaming]);

  const analyze = useMutation({ mutationFn: () => {
    const targetCamera = selectedCameraId;
    if (!file) throw new Error("Choisis une image JPEG.");
    if (!targetCamera) throw new Error("Aucune caméra active n’est disponible.");
    return analyzeCapture(file, targetCamera, sendToBackend);
  }});
  const result = analyze.data;

  return <>
    <header className="page-heading"><div><span className="eyebrow">ADMINISTRATEUR · FASTAPI / ONNX</span><h1>Worker IA</h1><p>État des modèles, flux vidéo virtuel et test du pipeline de détection.</p></div><StatusBadge tone={worker.data?.status === "ok" ? "success" : "warning"}>{worker.isLoading ? "Vérification…" : worker.data?.status === "ok" ? "En ligne" : "Indisponible"}</StatusBadge></header>
    {worker.isError && <p className="inline-error">Le worker IA ne répond pas à <code>/ai/health</code>. Vérifie que le service FastAPI est démarré.</p>}
    <section className="panel"><div className="panel-heading"><div><span className="eyebrow">GET /health</span><h2>État des modèles et workers</h2></div><span className="muted">Actualisé automatiquement</span></div>
      <div className="model-grid"><ModelStatus label="Détection des véhicules" loaded={worker.data?.vehicle_model_loaded} /><ModelStatus label="Détection des plaques" loaded={worker.data?.plate_model_loaded} /><ModelStatus label="Classification véhicule" loaded={worker.data?.classifier_model_loaded} /><ModelStatus label="Reconnaissance caractères arabes" loaded={worker.data?.arabic_letter_model_loaded} /><ModelStatus label="Pont MQTT → Redis" loaded={worker.data?.mqtt_bridge_enabled} /><ModelStatus label="Consommateur Redis" loaded={worker.data?.ingestion_worker_enabled} /></div>
    </section>
    <div className="worker-grid">
      <section className="panel"><div className="panel-heading"><div><span className="eyebrow">FLUX MJPEG</span><h2>Caméras virtuelles ({mergedCameras.length})</h2></div><select aria-label="Caméra du flux" value={selectedCameraId} onChange={(event) => setCameraId(event.target.value)}>{mergedCameras.map((camera) => <option key={camera.id} value={camera.id}>{camera.nom} · {camera.id} ({camera.hasFrame ? "Flux actif" : "En attente de trame…"})</option>)}</select></div>
        {cameras.isError && activeStreams.isError && <p className="inline-error">Impossible de récupérer les caméras actives ni les flux du worker IA.</p>}
        {(cameras.isLoading || activeStreams.isLoading) && mergedCameras.length === 0 && <p className="panel-message">Chargement des caméras et des flux…</p>}
        {selectedCamera ? (
          <>
            {!selectedHasActiveFrame && (
              <div className="mx-4 my-3 flex min-h-[220px] flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-600/70 bg-slate-950/60 p-6 text-center text-xs text-slate-300">
                <StatusBadge tone="warning">En attente de trame…</StatusBadge>
                <p className="m-0">Aucune trame JPEG reçue pour <code>{selectedCamera.id}</code> pour le moment.</p>
              </div>
            )}
            {selectedCamera.isStreaming && (
              <img
                ref={streamImgRef}
                className={selectedHasActiveFrame ? "live-frame" : "hidden"}
                key={selectedCamera.id}
                src={`${AI_STREAM_BASE_URL}/api/v1/stream/${encodeURIComponent(selectedCamera.id)}`}
                alt={`Flux MJPEG de la caméra ${selectedCamera.id}`}
                onLoad={() => setLoadedFrames((prev) => ({ ...prev, [selectedCamera.id]: true }))}
                onError={() => setLoadedFrames((prev) => ({ ...prev, [selectedCamera.id]: false }))}
              />
            )}
          </>
        ) : (
          <p className="panel-message">Aucune caméra active ou flux en cours pour le moment.</p>
        )}
        <p className="panel-footnote">Source : <code>GET /api/v1/stream</code> et <code>GET /api/v1/stream/{"{camera_id}"}</code> du worker IA.</p>
      </section>
      <section className="panel"><div className="panel-heading"><div><span className="eyebrow">POST /api/v1/analyze</span><h2>Analyser une capture</h2></div></div>
        <form className="analyze-form" onSubmit={(event) => { event.preventDefault(); analyze.mutate(); }}>
          <label>Image JPEG<input type="file" accept="image/jpeg,.jpg,.jpeg" onChange={(event) => { setFile(event.target.files?.[0] ?? null); analyze.reset(); }} /></label>
          <p className="muted">L’analyse stocke l’image dans MinIO et transmet le résultat au backend.</p>
          <label className="checkbox-row"><input type="checkbox" checked={sendToBackend} onChange={(event) => setSendToBackend(event.target.checked)} /> Transmettre également le résultat au backend</label>
          <button className="button primary" disabled={analyze.isPending || !file || !selectedCameraId}>{analyze.isPending ? "Analyse en cours…" : "Analyser et transmettre"}</button>
        </form>
        {analyze.isError && <p className="inline-error">{analyze.error instanceof Error ? analyze.error.message : "Analyse impossible."}</p>}
        {result && <div className="analysis-result"><span className="eyebrow">RÉSULTAT DE L’ANALYSE</span><strong className="plate-number">{result.analysis.matricule_lu || "Plaque non lue"}</strong><p>Véhicule · {result.analysis.categorie_ia || "Non identifié"} · {result.analysis.couleur_ia || "Couleur inconnue"}</p><p>Confiance OCR · {result.analysis.confiance_ocr == null ? "—" : `${Math.round(result.analysis.confiance_ocr * 100)} %`}</p><p>Capture MinIO · <code>{result.image_s3_key}</code></p><StatusBadge tone={result.backend?.alert ? "warning" : "success"}>{result.backend?.alert ? `Alerte ${result.backend.alert.type_alerte}` : result.backend ? "Envoyée au backend" : "Analyse locale terminée"}</StatusBadge></div>}
      </section>
    </div>
  </>;
}
