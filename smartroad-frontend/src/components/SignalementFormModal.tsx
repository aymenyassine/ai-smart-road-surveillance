import {
  useEffect,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { useMutation } from "@tanstack/react-query";
import { AlertTriangle, Save, Trash2, Upload, X } from "lucide-react";
import { uploadSignalementPhoto } from "../api/media";
import { createSignalement, updateSignalement } from "../api/signalements";
import { extractApiErrorMessage } from "../lib/formatters";
import type {
  SignalementCreateRequest,
  SignalementResponse,
} from "../types/domain";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set<string>([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export interface SignalementFormModalProps {
  initialSignalement: SignalementResponse | null;
  onSaved: () => void;
  onClose: () => void;
}

function toNullableTrimmed(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function SignalementFormModal({
  initialSignalement,
  onSaved,
  onClose,
}: SignalementFormModalProps) {
  const isEditing = initialSignalement !== null;

  const [matricule, setMatricule] = useState(
    initialSignalement?.matricule ?? ""
  );
  const [marque, setMarque] = useState(initialSignalement?.marque ?? "");
  const [modele, setModele] = useState(initialSignalement?.modele ?? "");
  const [couleur, setCouleur] = useState(initialSignalement?.couleur ?? "");
  const [categorie, setCategorie] = useState(
    initialSignalement?.categorie ?? ""
  );
  const [motif, setMotif] = useState(initialSignalement?.motif ?? "");
  const [existingPhotoKey, setExistingPhotoKey] = useState<string | null>(
    initialSignalement?.photoRefKey ?? null
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (selectedFile === null) {
      setPreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(selectedFile);
    setPreviewUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [selectedFile]);

  const mutation = useMutation({
    mutationFn: async (basePayload: Omit<SignalementCreateRequest, "photoRefKey">) => {
      let resolvedPhotoKey = existingPhotoKey;
      if (selectedFile !== null) {
        const uploaded = await uploadSignalementPhoto(selectedFile);
        resolvedPhotoKey = uploaded.objectKey;
      }
      const payload: SignalementCreateRequest = {
        ...basePayload,
        photoRefKey: resolvedPhotoKey,
      };
      if (initialSignalement !== null) {
        return updateSignalement(initialSignalement.id, payload);
      }
      return createSignalement(payload);
    },
    onSuccess: () => {
      setFormError(null);
      onSaved();
      onClose();
    },
    onError: (err: unknown) => {
      setFormError(
        extractApiErrorMessage(
          err,
          isEditing
            ? "Impossible de modifier le signalement."
            : "Impossible de créer le signalement."
        )
      );
    },
  });

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    if (file === null) {
      return;
    }
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      setFormError("Format d'image non supporté (JPEG, PNG ou WEBP uniquement).");
      event.target.value = "";
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setFormError("L'image dépasse la taille maximale autorisée (5 Mo).");
      event.target.value = "";
      return;
    }
    setFormError(null);
    setSelectedFile(file);
  };

  const handleRemovePhoto = () => {
    setSelectedFile(null);
    setExistingPhotoKey(null);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedPlate = matricule.trim();
    const trimmedMotif = motif.trim();

    if (trimmedPlate.length === 0) {
      setFormError("Le matricule est obligatoire.");
      return;
    }
    if (trimmedMotif.length === 0) {
      setFormError("Le motif est obligatoire.");
      return;
    }

    setFormError(null);
    mutation.mutate({
      matricule: trimmedPlate,
      marque: toNullableTrimmed(marque),
      modele: toNullableTrimmed(modele),
      couleur: toNullableTrimmed(couleur),
      categorie: toNullableTrimmed(categorie),
      motif: trimmedMotif,
    });
  };

  return (
    <div
      className="fixed inset-0 z-[1200] flex items-center justify-center p-4"
      style={{ background: "rgba(7,17,27,0.75)" }}
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? "Modifier un signalement" : "Nouveau signalement"}
    >
      <div
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl p-5 shadow-xl"
        style={{
          background: "var(--surface)",
          border: "1px solid var(--border)",
          color: "var(--text)",
        }}
      >
        <div
          className="flex items-center justify-between gap-2 pb-3"
          style={{ borderBottom: "1px solid var(--border)" }}
        >
          <h3 className="text-sm font-semibold" style={{ color: "var(--text)" }}>
            {isEditing
              ? `Modifier le signalement #${initialSignalement.id}`
              : "Nouveau signalement"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5"
            style={{ color: "var(--muted)" }}
            aria-label="Fermer le formulaire"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3 text-xs" style={{ color: "var(--text)" }}>
          {formError && (
            <div className="flex items-start gap-2 rounded-lg p-3" style={{ background: "color-mix(in srgb,#b9364a 20%,var(--surface))", border: "1px solid color-mix(in srgb,#d74b5e 40%,var(--border))", color: "#ffd1d5" }}>
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{formError}</p>
            </div>
          )}

          <div>
            <label htmlFor="sig-matricule" className="block font-semibold" style={{ color: "var(--muted)" }}>
              Matricule *
            </label>
            <input
              id="sig-matricule"
              type="text"
              required
              maxLength={64}
              value={matricule}
              onChange={(event) => setMatricule(event.target.value)}
              placeholder="Ex. 48021|ب|6"
              className="mt-1 w-full rounded-lg px-3 py-2 plate focus:outline-none"
              style={{ background: "var(--raised)", border: "1px solid var(--border)", color: "var(--text)" }}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="sig-marque" className="block font-semibold" style={{ color: "var(--muted)" }}>Marque</label>
              <input id="sig-marque" type="text" maxLength={64} value={marque} onChange={(e) => setMarque(e.target.value)} placeholder="Ex. BMW"
                className="mt-1 w-full rounded-lg px-3 py-2 focus:outline-none"
                style={{ background: "var(--raised)", border: "1px solid var(--border)", color: "var(--text)" }} />
            </div>
            <div>
              <label htmlFor="sig-modele" className="block font-semibold" style={{ color: "var(--muted)" }}>Modèle</label>
              <input id="sig-modele" type="text" maxLength={64} value={modele} onChange={(e) => setModele(e.target.value)} placeholder="Ex. 3 Series"
                className="mt-1 w-full rounded-lg px-3 py-2 focus:outline-none"
                style={{ background: "var(--raised)", border: "1px solid var(--border)", color: "var(--text)" }} />
            </div>
            <div>
              <label htmlFor="sig-couleur" className="block font-semibold" style={{ color: "var(--muted)" }}>Couleur</label>
              <input id="sig-couleur" type="text" maxLength={32} value={couleur} onChange={(e) => setCouleur(e.target.value)} placeholder="Ex. GRIS"
                className="mt-1 w-full rounded-lg px-3 py-2 focus:outline-none"
                style={{ background: "var(--raised)", border: "1px solid var(--border)", color: "var(--text)" }} />
            </div>
            <div>
              <label htmlFor="sig-categorie" className="block font-semibold" style={{ color: "var(--muted)" }}>Catégorie</label>
              <input id="sig-categorie" type="text" maxLength={32} value={categorie} onChange={(e) => setCategorie(e.target.value)} placeholder="Ex. VOITURE"
                className="mt-1 w-full rounded-lg px-3 py-2 focus:outline-none"
                style={{ background: "var(--raised)", border: "1px solid var(--border)", color: "var(--text)" }} />
            </div>
          </div>

          <div>
            <label htmlFor="sig-motif" className="block font-semibold" style={{ color: "var(--muted)" }}>Motif du signalement *</label>
            <textarea id="sig-motif" rows={3} required maxLength={2000} value={motif} onChange={(e) => setMotif(e.target.value)}
              placeholder="Ex. Véhicule déclaré volé..."
              className="mt-1 w-full rounded-lg px-3 py-2 focus:outline-none"
              style={{ background: "var(--raised)", border: "1px solid var(--border)", color: "var(--text)" }} />
          </div>

          <div>
            <label
              htmlFor="sig-photo-file"
              className="block font-semibold text-slate-700"
            >
              Photo de référence du véhicule (optionnel — JPEG, PNG, WEBP, 5 Mo max)
            </label>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <label
                htmlFor="sig-photo-file"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-medium text-slate-700 hover:bg-slate-100"
              >
                <Upload className="h-3.5 w-3.5" />
                {selectedFile ? "Changer d'image" : "Choisir une image"}
              </label>
              <input
                id="sig-photo-file"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="sr-only"
              />
              {(selectedFile !== null || existingPhotoKey !== null) && (
                <button
                  type="button"
                  onClick={handleRemovePhoto}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 font-medium text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Retirer
                </button>
              )}
            </div>

            {selectedFile !== null && (
              <p className="mt-1 text-slate-600">
                Fichier sélectionné : <strong>{selectedFile.name}</strong> (
                {(selectedFile.size / 1024).toFixed(1)} Ko)
              </p>
            )}

            {selectedFile === null && existingPhotoKey !== null && (
              <p className="mt-1 text-slate-600">
                Photo existante conservée : <code>{existingPhotoKey}</code>
              </p>
            )}

            {previewUrl !== null && (
              <div className="mt-2 overflow-hidden rounded-lg border border-slate-200 bg-slate-950">
                <img
                  src={previewUrl}
                  alt="Aperçu de la photo de référence"
                  className="max-h-40 w-full object-contain"
                />
              </div>
            )}
          </div>

          <div
            className="flex items-center justify-end gap-2 pt-3"
            style={{ borderTop: "1px solid var(--border)" }}
          >
            <button type="button" onClick={onClose}
              className="rounded-lg px-3 py-1.5 font-medium"
              style={{ background: "var(--raised)", border: "1px solid var(--border)", color: "var(--text)" }}>
              Annuler
            </button>
            <button type="submit" disabled={mutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-medium text-white disabled:opacity-50"
              style={{ background: "var(--accent)" }}>
              <Save className="h-3.5 w-3.5" />
              {mutation.isPending ? "Enregistrement..." : isEditing ? "Enregistrer" : "Créer"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
