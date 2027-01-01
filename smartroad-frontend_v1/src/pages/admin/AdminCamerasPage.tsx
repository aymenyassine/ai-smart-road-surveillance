import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchCameras, createCamera, updateCamera, type CameraWriteRequest } from "../../api/cameras";
import { CameraMap } from "../../components/CameraMap";
import { StatusBadge } from "../../components/ui/StatusBadge";
import type { CameraResponse } from "../../types/domain";

interface CameraForm {
  id: string;
  nom: string;
  latitude: string;
  longitude: string;
  hauteur: string;
  yaw: string;
  pitch: string;
  fov: string;
  active: boolean;
}

const emptyForm: CameraForm = { id: "", nom: "", latitude: "33.5861", longitude: "-7.6328", hauteur: "6", yaw: "0", pitch: "-10", fov: "70", active: true };
const formFromCamera = (camera: CameraResponse): CameraForm => ({
  id: camera.id, nom: camera.nom, latitude: String(camera.latitude), longitude: String(camera.longitude),
  hauteur: String(camera.hauteur), yaw: String(camera.yaw), pitch: String(camera.pitch), fov: String(camera.fov), active: camera.active,
});

function toCameraRequest(form: CameraForm): CameraWriteRequest {
  return {
    nom: form.nom.trim(), latitude: Number(form.latitude), longitude: Number(form.longitude),
    hauteur: Number(form.hauteur), yaw: Number(form.yaw), pitch: Number(form.pitch),
    fov: Number(form.fov), active: form.active,
  };
}

export function AdminCamerasPage() {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<CameraForm | null>(null);
  const [formError, setFormError] = useState("");
  const cameras = useQuery({ queryKey: ["admin-cameras", false], queryFn: () => fetchCameras(false) });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-cameras"] });
    void queryClient.invalidateQueries({ queryKey: ["cameras"] });
  };
  const createMutation = useMutation({ mutationFn: (form: CameraForm) => createCamera({ ...toCameraRequest(form), id: form.id.trim() }), onSuccess: () => { void refresh(); setEditing(null); setFormError(""); } });
  const updateMutation = useMutation({ mutationFn: (form: CameraForm) => updateCamera(form.id, toCameraRequest(form)), onSuccess: () => { void refresh(); setEditing(null); setFormError(""); } });
  const pending = createMutation.isPending || updateMutation.isPending;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    setFormError("");
    const mutation = editing.id && cameras.data?.some((camera) => camera.id === editing.id) ? updateMutation : createMutation;
    mutation.mutate(editing, { onError: (error) => setFormError(error instanceof Error ? error.message : "Enregistrement impossible.") });
  }

  function editCamera(camera: CameraResponse) { setFormError(""); setEditing(formFromCamera(camera)); }

  return <>
    <header className="page-heading"><div><span className="eyebrow">ADMINISTRATEUR · INFRASTRUCTURE</span><h1>Caméras</h1><p>Consultez la carte et gérez les caméras déclarées dans le backend.</p></div><button className="button primary" onClick={() => { setEditing({ ...emptyForm }); setFormError(""); }}>+ Ajouter une caméra</button></header>
    <div className="admin-section-stack"><CameraMap />
      <section className="panel"><div className="panel-heading"><div><span className="eyebrow">BACKEND · GET /api/v1/cameras</span><h2>Registre des caméras</h2></div><StatusBadge>{cameras.data?.length ?? 0} caméra(s)</StatusBadge></div>
        {cameras.isLoading && <p className="panel-message">Chargement des caméras…</p>}
        {cameras.isError && <p className="inline-error">Impossible de charger les caméras. Vérifie le backend et ton rôle ADMIN.</p>}
        {cameras.data && <div className="table-scroll"><table><thead><tr><th>ID</th><th>Nom</th><th>Position</th><th>État</th><th>Actions</th></tr></thead><tbody>
          {cameras.data.map((camera) => <tr key={camera.id}><td className="plate-number">{camera.id}</td><td>{camera.nom}</td><td>{camera.latitude.toFixed(4)}, {camera.longitude.toFixed(4)}</td><td><StatusBadge tone={camera.active ? "success" : "neutral"}>{camera.active ? "Active" : "Inactive"}</StatusBadge></td><td><button className="table-action" onClick={() => editCamera(camera)}>Modifier</button></td></tr>)}
          {cameras.data.length === 0 && <tr><td colSpan={5} className="muted">Aucune caméra trouvée.</td></tr>}
        </tbody></table></div>}
      </section>
    </div>
    {editing && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditing(null); }}>
      <section className="camera-dialog panel" role="dialog" aria-modal="true" aria-labelledby="camera-form-title">
        <div className="panel-heading"><div><span className="eyebrow">CONFIGURATION DU CAPTEUR</span><h2 id="camera-form-title">{cameras.data?.some((camera) => camera.id === editing.id) ? "Modifier la caméra" : "Nouvelle caméra"}</h2></div><button className="button secondary" onClick={() => setEditing(null)}>Fermer</button></div>
        <form className="camera-form" onSubmit={submit}>
          <label>ID de la caméra<input required maxLength={64} pattern="[A-Za-z0-9_-]+" disabled={cameras.data?.some((camera) => camera.id === editing.id)} value={editing.id} onChange={(event) => setEditing({ ...editing, id: event.target.value })} /></label>
          <label>Nom<input required maxLength={100} value={editing.nom} onChange={(event) => setEditing({ ...editing, nom: event.target.value })} /></label>
          <div className="camera-form-grid">
            <label>Latitude<input type="number" required min={-90} max={90} step="any" value={editing.latitude} onChange={(event) => setEditing({ ...editing, latitude: event.target.value })} /></label>
            <label>Longitude<input type="number" required min={-180} max={180} step="any" value={editing.longitude} onChange={(event) => setEditing({ ...editing, longitude: event.target.value })} /></label>
            <label>Hauteur (m)<input type="number" min={0.1} max={100} step="any" value={editing.hauteur} onChange={(event) => setEditing({ ...editing, hauteur: event.target.value })} /></label>
            <label>Orientation (°)<input type="number" min={-360} max={360} step="any" value={editing.yaw} onChange={(event) => setEditing({ ...editing, yaw: event.target.value })} /></label>
            <label>Inclinaison (°)<input type="number" min={-90} max={90} step="any" value={editing.pitch} onChange={(event) => setEditing({ ...editing, pitch: event.target.value })} /></label>
            <label>Champ de vision (°)<input type="number" min={10} max={179} step="any" value={editing.fov} onChange={(event) => setEditing({ ...editing, fov: event.target.value })} /></label>
          </div>
          <label className="checkbox-row"><input type="checkbox" checked={editing.active} onChange={(event) => setEditing({ ...editing, active: event.target.checked })} /> Caméra active</label>
          {formError && <p className="inline-error">{formError}</p>}
          <div className="actions"><button type="button" className="button secondary" onClick={() => setEditing(null)}>Annuler</button><button className="button primary" disabled={pending}>{pending ? "Enregistrement…" : "Enregistrer"}</button></div>
        </form>
      </section>
    </div>}
  </>;
}
