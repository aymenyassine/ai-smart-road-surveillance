import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { Camera, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import {
  createCamera,
  fetchCamerasPage,
  updateCamera,
  type CameraWriteRequest,
} from "../../api/cameras";
import { CameraMap } from "../../components/CameraMap";
import { CameraPositionPickerMap } from "../../components/CameraPositionPickerMap";
import { Button } from "../../components/ui/Button";
import {
  EmptyState,
  ErrorAlert,
  TableSkeleton,
} from "../../components/ui/FeedbackStates";
import { FormField, Input } from "../../components/ui/FormField";
import {
  ModalBody,
  ModalDescription,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalDialog,
} from "../../components/ui/ModalDialog";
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
import { generateCameraId } from "../../lib/cameraId";
import type { CameraResponse } from "../../types/domain";

const CAMERAS_PAGE_SIZE = 10;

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

const emptyForm: CameraForm = {
  id: "",
  nom: "",
  latitude: "33.5861",
  longitude: "-7.6328",
  hauteur: "6",
  yaw: "0",
  pitch: "-10",
  fov: "70",
  active: true,
};

const formFromCamera = (camera: CameraResponse): CameraForm => ({
  id: camera.id,
  nom: camera.nom,
  latitude: String(camera.latitude),
  longitude: String(camera.longitude),
  hauteur: String(camera.hauteur),
  yaw: String(camera.yaw),
  pitch: String(camera.pitch),
  fov: String(camera.fov),
  active: camera.active,
});

function cameraDisplayName(camera: CameraResponse): string {
  const name = camera.nom.trim();
  const generatedId = /^CAM-[a-f0-9]{32}$/i.test(camera.id);
  if (name === `Simulation ${camera.id}` || (generatedId && name === camera.id)) {
    return "Caméra de simulation";
  }
  return name;
}

function toCameraRequest(form: CameraForm): CameraWriteRequest {
  return {
    nom: form.nom.trim(),
    latitude: Number(form.latitude),
    longitude: Number(form.longitude),
    hauteur: Number(form.hauteur),
    yaw: Number(form.yaw),
    pitch: Number(form.pitch),
    fov: Number(form.fov),
    active: form.active,
  };
}

export function AdminCamerasPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<CameraForm | null>(null);
  const [isEditingExisting, setIsEditingExisting] = useState(false);
  const [formError, setFormError] = useState("");

  const cameras = useQuery({
    queryKey: ["admin-cameras", false, page],
    queryFn: () =>
      fetchCamerasPage({ activeOnly: false, page, size: CAMERAS_PAGE_SIZE }),
  });

  const cameraItems = cameras.data?.content ?? [];

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-cameras"] });
    void queryClient.invalidateQueries({ queryKey: ["cameras"] });
  };

  const createMutation = useMutation({
    mutationFn: async (form: CameraForm) => {
      let id = form.id;
      for (let attempt = 0; ; attempt += 1) {
        try {
          return await createCamera({ ...toCameraRequest(form), id });
        } catch (error: unknown) {
          // The API remains the authority on uniqueness, including concurrent creates.
          if (!isAxiosError(error) || error.response?.status !== 409 || attempt >= 2) throw error;
          id = generateCameraId();
        }
      }
    },
    onSuccess: () => {
      refresh();
      setEditing(null);
      setFormError("");
    },
  });

  const updateMutation = useMutation({
    mutationFn: (form: CameraForm) =>
      updateCamera(form.id, toCameraRequest(form)),
    onSuccess: () => {
      refresh();
      setEditing(null);
      setFormError("");
    },
  });

  const pending = createMutation.isPending || updateMutation.isPending;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    setFormError("");
    const mutation = isEditingExisting ? updateMutation : createMutation;
    mutation.mutate(editing, {
      onError: (error) =>
        setFormError(
          error instanceof Error ? error.message : "Enregistrement impossible.",
        ),
    });
  }

  function editCamera(camera: CameraResponse) {
    setFormError("");
    setIsEditingExisting(true);
    setEditing(formFromCamera(camera));
  }

  function openNewCameraAt(latitude: number, longitude: number) {
    setFormError("");
    setIsEditingExisting(false);
    setEditing({
      ...emptyForm,
      id: generateCameraId(),
      latitude: latitude.toFixed(6),
      longitude: longitude.toFixed(6),
    });
  }

  return (
    <div className="space-y-6">
      <header className="workspace-heading flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <span className="type-eyebrow text-muted-foreground">
            ADMINISTRATEUR · INFRASTRUCTURE
          </span>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground text-balance">
            Caméras
          </h1>
          <p className="text-sm text-muted-foreground text-pretty">
            Consultez la carte et gérez les caméras déclarées dans le backend.
          </p>
        </div>
        <Button
          type="button"
          variant="primary"
          onClick={() => {
            setIsEditingExisting(false);
            setEditing({ ...emptyForm, id: generateCameraId() });
            setFormError("");
          }}
        >
          <Plus className="size-3.5" aria-hidden="true" />
          Ajouter une caméra
        </Button>
      </header>

      <div className="space-y-6">
        <CameraMap
          onMapClick={openNewCameraAt}
          hint="Cliquez sur la carte pour créer une caméra à cet emplacement, ou utilisez « Ajouter une caméra »."
        />

        <Panel>
          <PanelHeader>
            <PanelTitle>Registre des caméras</PanelTitle>
            <PanelDescription>
              BACKEND · <code className="font-mono">GET /api/v1/cameras/page</code>
            </PanelDescription>
            <PanelAction>
              <StatusBadge tone="neutral" dot>
                {cameras.data?.totalElements ?? 0} caméra(s)
              </StatusBadge>
            </PanelAction>
          </PanelHeader>

          <PanelBody className="space-y-4">
            {cameras.isLoading && <TableSkeleton rows={5} columns={5} />}

            {cameras.isError && (
              <ErrorAlert
                title="Chargement impossible"
                message="Impossible de charger les caméras. Vérifie le backend et ton rôle ADMIN."
              />
            )}

            {cameras.data && cameraItems.length === 0 && (
              <EmptyState
                icon={<Camera className="size-5" />}
                title="Aucune caméra trouvée"
                description="Cliquez sur la carte ou utilisez « Ajouter une caméra » pour déclarer un capteur."
              />
            )}

            {cameras.data && cameraItems.length > 0 && (
              <div
                tabIndex={0}
                role="region"
                aria-label="Registre des caméras"
                className="responsive-records overflow-x-auto rounded-lg border border-border focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              >
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-border bg-muted/40 text-muted-foreground">
                      <th scope="col" className="px-3 py-2.5 font-medium">Caméra</th>
                      <th className="px-3 py-2.5 font-medium">Position</th>
                      <th className="px-3 py-2.5 font-medium">État</th>
                      <th className="px-3 py-2.5 text-right font-medium">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {cameraItems.map((camera) => (
                      <tr
                        key={camera.id}
                        className="text-foreground transition-colors hover:bg-muted/25 motion-reduce:transition-none"
                      >
                        <td data-label="Caméra" className="px-3 py-2.5 font-medium text-foreground">
                          <span className="inline-flex items-center gap-2">
                            <Camera className="size-4 shrink-0 text-primary" aria-hidden="true" />
                            <span>{cameraDisplayName(camera)}</span>
                          </span>
                        </td>
                        <td data-label="Position" className="px-3 py-2.5 font-mono text-muted-foreground tabular-nums">
                          {camera.latitude.toFixed(4)},{" "}
                          {camera.longitude.toFixed(4)}
                        </td>
                        <td data-label="État" className="px-3 py-2.5">
                          <StatusBadge
                            tone={camera.active ? "success" : "neutral"}
                            dot
                          >
                            {camera.active ? "Active" : "Inactive"}
                          </StatusBadge>
                        </td>
                        <td data-label="Actions" className="px-3 py-2.5 text-right">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            aria-label={`Modifier ${cameraDisplayName(camera)} à ${camera.latitude.toFixed(4)}, ${camera.longitude.toFixed(4)}`}
                            onClick={() => editCamera(camera)}
                          >
                            Modifier
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </PanelBody>

          {cameras.data && cameras.data.totalPages > 1 && (
            <PanelFooter className="text-xs text-muted-foreground">
              <span className="tabular-nums">
                Page {cameras.data.page + 1} sur {cameras.data.totalPages}
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={cameras.data.first}
                  onClick={() =>
                    setPage((current) => Math.max(0, current - 1))
                  }
                >
                  <ChevronLeft className="size-3.5" aria-hidden="true" />
                  Précédent
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={cameras.data.last}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Suivant
                  <ChevronRight className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            </PanelFooter>
          )}
        </Panel>
      </div>

      <ModalDialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        size="lg"
      >
        <ModalHeader>
          <span className="type-eyebrow text-muted-foreground">
            CONFIGURATION DU CAPTEUR
          </span>
          <ModalTitle>
            {isEditingExisting ? "Modifier la caméra" : "Nouvelle caméra"}
          </ModalTitle>
          <ModalDescription>
            Positionnez la caméra sur la carte et ajustez ses paramètres optiques.
          </ModalDescription>
        </ModalHeader>

        {editing && (
          <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
            <ModalBody className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="ID de la caméra" hint={isEditingExisting ? undefined : "Généré automatiquement."}>
                  <Input
                    readOnly
                    value={editing.id}
                    className="font-mono"
                  />
                </FormField>
                <FormField label="Nom" required>
                  <Input
                    required
                    maxLength={100}
                    value={editing.nom}
                    onChange={(event) =>
                      setEditing({ ...editing, nom: event.target.value })
                    }
                  />
                </FormField>
              </div>

              <div>
                <CameraPositionPickerMap
                  latitude={Number(editing.latitude)}
                  longitude={Number(editing.longitude)}
                  onSelect={(lat, lng) =>
                    setEditing((prev) =>
                      prev
                        ? {
                            ...prev,
                            latitude: lat.toFixed(6),
                            longitude: lng.toFixed(6),
                          }
                        : prev,
                    )
                  }
                />
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Cliquez sur la carte pour positionner la caméra ou saisissez Latitude / Longitude ci-dessous.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <FormField label="Latitude" required>
                  <Input
                    type="number"
                    required
                    min={-90}
                    max={90}
                    step="any"
                    value={editing.latitude}
                    onChange={(event) =>
                      setEditing({ ...editing, latitude: event.target.value })
                    }
                    className="tabular-nums"
                  />
                </FormField>
                <FormField label="Longitude" required>
                  <Input
                    type="number"
                    required
                    min={-180}
                    max={180}
                    step="any"
                    value={editing.longitude}
                    onChange={(event) =>
                      setEditing({ ...editing, longitude: event.target.value })
                    }
                    className="tabular-nums"
                  />
                </FormField>
                <FormField label="Hauteur (m)">
                  <Input
                    type="number"
                    min={0.1}
                    max={100}
                    step="any"
                    value={editing.hauteur}
                    onChange={(event) =>
                      setEditing({ ...editing, hauteur: event.target.value })
                    }
                    className="tabular-nums"
                  />
                </FormField>
                <FormField label="Orientation (°)">
                  <Input
                    type="number"
                    min={-360}
                    max={360}
                    step="any"
                    value={editing.yaw}
                    onChange={(event) =>
                      setEditing({ ...editing, yaw: event.target.value })
                    }
                    className="tabular-nums"
                  />
                </FormField>
                <FormField label="Inclinaison (°)">
                  <Input
                    type="number"
                    min={-90}
                    max={90}
                    step="any"
                    value={editing.pitch}
                    onChange={(event) =>
                      setEditing({ ...editing, pitch: event.target.value })
                    }
                    className="tabular-nums"
                  />
                </FormField>
                <FormField label="Champ de vision (°)">
                  <Input
                    type="number"
                    min={10}
                    max={179}
                    step="any"
                    value={editing.fov}
                    onChange={(event) =>
                      setEditing({ ...editing, fov: event.target.value })
                    }
                    className="tabular-nums"
                  />
                </FormField>
              </div>

              <label className="inline-flex min-h-9 cursor-pointer items-center gap-2.5 text-xs font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={editing.active}
                  onChange={(event) =>
                    setEditing({ ...editing, active: event.target.checked })
                  }
                  className="size-4 rounded border border-border accent-primary focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                />
                Caméra active
              </label>

              {formError && <ErrorAlert message={formError} />}
            </ModalBody>

            <ModalFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setEditing(null)}
              >
                Annuler
              </Button>
              <Button type="submit" variant="primary" loading={pending}>
                {pending ? "Enregistrement…" : "Enregistrer"}
              </Button>
            </ModalFooter>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}
