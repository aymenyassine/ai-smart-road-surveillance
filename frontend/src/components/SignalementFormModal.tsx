import {
  useEffect,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { useMutation } from "@tanstack/react-query";
import { Save, Trash2, Upload, X } from "lucide-react";
import { uploadSignalementPhoto } from "../api/media";
import { createSignalement, updateSignalement } from "../api/signalements";
import { extractApiErrorMessage } from "../lib/formatters";
import type {
  SignalementCreateRequest,
  SignalementResponse,
} from "../types/domain";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set<string>(["image/jpeg", "image/png", "image/webp"]);

export interface SignalementFormModalProps {
  initialSignalement: SignalementResponse | null;
  onSaved: () => void;
  onClose: () => void;
}

function toNullableTrimmed(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

const fieldStyle: React.CSSProperties = {
  display: "block",
  fontSize: 11,
  fontWeight: 600,
  marginBottom: 5,
  color: "var(--color-text)",
};

export function SignalementFormModal({
  initialSignalement,
  onSaved,
  onClose,
}: SignalementFormModalProps) {
  const isEditing = initialSignalement !== null;

  const [matricule, setMatricule] = useState(initialSignalement?.matricule ?? "");
  const [marque, setMarque] = useState(initialSignalement?.marque ?? "");
  const [modele, setModele] = useState(initialSignalement?.modele ?? "");
  const [couleur, setCouleur] = useState(initialSignalement?.couleur ?? "");
  const [categorie, setCategorie] = useState(initialSignalement?.categorie ?? "");
  const [motif, setMotif] = useState(initialSignalement?.motif ?? "");
  const [existingPhotoKey, setExistingPhotoKey] = useState<string | null>(
    initialSignalement?.photoRefKey ?? null
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedFile) { setPreviewUrl(null); return; }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const mutation = useMutation({
    mutationFn: async (base: Omit<SignalementCreateRequest, "photoRefKey">) => {
      let photoKey = existingPhotoKey;
      if (selectedFile) {
        const up = await uploadSignalementPhoto(selectedFile);
        photoKey = up.objectKey;
      }
      const payload: SignalementCreateRequest = { ...base, photoRefKey: photoKey };
      if (initialSignalement) return updateSignalement(initialSignalement.id, payload);
      return createSignalement(payload);
    },
    onSuccess: () => { setFormError(null); onSaved(); onClose(); },
    onError: (err: unknown) => {
      setFormError(extractApiErrorMessage(err, isEditing ? "Impossible de modifier." : "Impossible de créer."));
    },
  });

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (!file) return;
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      setFormError("Format non supporté (JPEG, PNG ou WEBP uniquement).");
      e.target.value = "";
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setFormError("L'image dépasse 5 Mo.");
      e.target.value = "";
      return;
    }
    setFormError(null);
    setSelectedFile(file);
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const plate = matricule.trim();
    const reason = motif.trim();
    if (!plate) { setFormError("Le matricule est obligatoire."); return; }
    if (!reason) { setFormError("Le motif est obligatoire."); return; }
    setFormError(null);
    mutation.mutate({
      matricule: plate,
      marque: toNullableTrimmed(marque),
      modele: toNullableTrimmed(modele),
      couleur: toNullableTrimmed(couleur),
      categorie: toNullableTrimmed(categorie),
      motif: reason,
    });
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal">
        <div className="modal-header">
          <span className="modal-title">
            {isEditing ? `Modifier signalement #${initialSignalement.id}` : "Nouveau signalement"}
          </span>
          <button
            type="button"
            className="btn btn-default btn-sm"
            onClick={onClose}
            aria-label="Fermer"
          >
            <X size={13} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {formError && <div className="msg msg-error">{formError}</div>}

            <div className="space-y">
              <div>
                <label htmlFor="sig-matricule" style={fieldStyle}>
                  Matricule <span style={{ color: "#dc2626" }}>*</span>
                </label>
                <input
                  id="sig-matricule"
                  type="text"
                  required
                  maxLength={64}
                  className="input text-mono"
                  style={{ width: "100%" }}
                  value={matricule}
                  onChange={(e) => setMatricule(e.target.value)}
                  placeholder="Ex. 48021|ب|6"
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                {[
                  { id: "sig-marque", label: "Marque", value: marque, setter: setMarque, placeholder: "Ex. Dacia" },
                  { id: "sig-modele", label: "Modèle", value: modele, setter: setModele, placeholder: "Ex. Logan" },
                  { id: "sig-couleur", label: "Couleur", value: couleur, setter: setCouleur, placeholder: "Ex. BLANC" },
                  { id: "sig-categorie", label: "Catégorie", value: categorie, setter: setCategorie, placeholder: "Ex. VOITURE" },
                ].map((f) => (
                  <div key={f.id}>
                    <label htmlFor={f.id} style={fieldStyle}>{f.label}</label>
                    <input
                      id={f.id}
                      type="text"
                      maxLength={64}
                      className="input"
                      style={{ width: "100%" }}
                      value={f.value}
                      onChange={(e) => f.setter(e.target.value)}
                      placeholder={f.placeholder}
                    />
                  </div>
                ))}
              </div>

              <div>
                <label htmlFor="sig-motif" style={fieldStyle}>
                  Motif du signalement <span style={{ color: "#dc2626" }}>*</span>
                </label>
                <textarea
                  id="sig-motif"
                  rows={3}
                  required
                  maxLength={2000}
                  className="input"
                  style={{ width: "100%", resize: "vertical" }}
                  value={motif}
                  onChange={(e) => setMotif(e.target.value)}
                  placeholder="Ex. Véhicule déclaré volé…"
                />
              </div>

              {/* Photo */}
              <div>
                <div style={{ ...fieldStyle, marginBottom: 8 }}>
                  Photo de référence <span style={{ fontWeight: 400, color: "var(--color-text-secondary)" }}>(JPEG/PNG/WEBP, 5 Mo max)</span>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <label
                    htmlFor="sig-photo-file"
                    className="btn btn-default btn-sm"
                    style={{ cursor: "pointer" }}
                  >
                    <Upload size={12} />
                    {selectedFile ? "Changer" : "Choisir une image"}
                  </label>
                  <input
                    id="sig-photo-file"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFileChange}
                    style={{ display: "none" }}
                  />
                  {(selectedFile || existingPhotoKey) && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ background: "#fef2f2", color: "#991b1b", border: "1px solid #fecaca" }}
                      onClick={() => { setSelectedFile(null); setExistingPhotoKey(null); }}
                    >
                      <Trash2 size={11} />
                      Retirer
                    </button>
                  )}
                </div>

                {selectedFile && (
                  <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginTop: 6 }}>
                    <strong>{selectedFile.name}</strong> ({(selectedFile.size / 1024).toFixed(1)} Ko)
                  </div>
                )}
                {!selectedFile && existingPhotoKey && (
                  <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginTop: 6 }}>
                    Photo existante : <code>{existingPhotoKey}</code>
                  </div>
                )}
                {previewUrl && (
                  <div style={{ marginTop: 10, borderRadius: 8, overflow: "hidden", border: "1px solid var(--color-border)", background: "#0f172a" }}>
                    <img
                      src={previewUrl}
                      alt="Aperçu"
                      style={{ maxHeight: 160, width: "100%", objectFit: "contain", display: "block" }}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-default" onClick={onClose}>
              Annuler
            </button>
            <button type="submit" className="btn btn-primary" disabled={mutation.isPending}>
              <Save size={13} />
              {mutation.isPending ? "Enregistrement…" : isEditing ? "Enregistrer" : "Créer"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
