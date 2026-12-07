import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { AlertTriangle, Save, X } from "lucide-react";
import { createSignalement, updateSignalement } from "../api/signalements";
import { extractApiErrorMessage } from "../lib/formatters";
import type {
  SignalementCreateRequest,
  SignalementResponse,
} from "../types/domain";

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
  const [photoRefKey, setPhotoRefKey] = useState(
    initialSignalement?.photoRefKey ?? ""
  );
  const [formError, setFormError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (payload: SignalementCreateRequest) => {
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
      photoRefKey: toNullableTrimmed(photoRefKey),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? "Modifier un signalement" : "Nouveau signalement"}
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <h3 className="text-sm font-semibold text-slate-900">
            {isEditing
              ? `Modifier le signalement #${initialSignalement.id}`
              : "Nouveau signalement"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Fermer le formulaire"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3 text-xs">
          {formError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{formError}</p>
            </div>
          )}

          <div>
            <label
              htmlFor="sig-matricule"
              className="block font-semibold text-slate-700"
            >
              Matricule *
            </label>
            <input
              id="sig-matricule"
              type="text"
              required
              maxLength={64}
              value={matricule}
              onChange={(event) => setMatricule(event.target.value)}
              placeholder="Ex. 12345-A-1"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-slate-900 focus:border-slate-500 focus:outline-none"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="sig-marque"
                className="block font-semibold text-slate-700"
              >
                Marque
              </label>
              <input
                id="sig-marque"
                type="text"
                maxLength={64}
                value={marque}
                onChange={(event) => setMarque(event.target.value)}
                placeholder="Ex. Dacia"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="sig-modele"
                className="block font-semibold text-slate-700"
              >
                Modèle
              </label>
              <input
                id="sig-modele"
                type="text"
                maxLength={64}
                value={modele}
                onChange={(event) => setModele(event.target.value)}
                placeholder="Ex. Logan"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="sig-couleur"
                className="block font-semibold text-slate-700"
              >
                Couleur
              </label>
              <input
                id="sig-couleur"
                type="text"
                maxLength={32}
                value={couleur}
                onChange={(event) => setCouleur(event.target.value)}
                placeholder="Ex. blanc"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="sig-categorie"
                className="block font-semibold text-slate-700"
              >
                Catégorie
              </label>
              <input
                id="sig-categorie"
                type="text"
                maxLength={32}
                value={categorie}
                onChange={(event) => setCategorie(event.target.value)}
                placeholder="Ex. car, truck, bus"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="sig-motif"
              className="block font-semibold text-slate-700"
            >
              Motif du signalement *
            </label>
            <textarea
              id="sig-motif"
              rows={3}
              required
              maxLength={2000}
              value={motif}
              onChange={(event) => setMotif(event.target.value)}
              placeholder="Ex. Véhicule déclaré volé..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 focus:border-slate-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="sig-photo-key"
              className="block font-semibold text-slate-700"
            >
              Clé photo de référence MinIO (optionnel)
            </label>
            <input
              id="sig-photo-key"
              type="text"
              maxLength={255}
              value={photoRefKey}
              onChange={(event) => setPhotoRefKey(event.target.value)}
              placeholder="Ex. references/12345-A-1.jpg"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-slate-900 focus:border-slate-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={mutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {isEditing ? "Enregistrer" : "Créer"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
