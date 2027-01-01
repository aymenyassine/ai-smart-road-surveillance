import {
  useEffect,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Save, Trash2, Upload } from "lucide-react";
import { uploadSignalementPhoto } from "../../api/media";
import { createSignalement } from "../../api/signalements";
import { extractApiErrorMessage } from "../../lib/formatters";
import type { SignalementCreateRequest } from "../../types/domain";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function toNullableTrimmed(value: string): string | null {
  const t = value.trim();
  return t.length > 0 ? t : null;
}

const COULEURS = ["BLANC", "NOIR", "GRIS", "ROUGE", "BLEU", "VERT", "JAUNE", "ORANGE"];
const CATEGORIES = ["VOITURE", "CAMION", "BUS", "MOTO"];

export function ManagerNouveauSignalementPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [matricule, setMatricule] = useState("");
  const [marque, setMarque] = useState("");
  const [modele, setModele] = useState("");
  const [couleur, setCouleur] = useState("");
  const [categorie, setCategorie] = useState("");
  const [motif, setMotif] = useState("");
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
      let photoRefKey: string | null = null;
      if (selectedFile) {
        const uploaded = await uploadSignalementPhoto(selectedFile);
        photoRefKey = uploaded.objectKey;
      }
      return createSignalement({ ...base, photoRefKey });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["signalements"] });
      navigate("/manager/signalements");
    },
    onError: (err: unknown) => {
      setFormError(extractApiErrorMessage(err, "Impossible de créer le signalement."));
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

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!matricule.trim()) { setFormError("Le matricule est obligatoire."); return; }
    if (!motif.trim()) { setFormError("Le motif est obligatoire."); return; }
    setFormError(null);
    mutation.mutate({
      matricule: matricule.trim(),
      marque: toNullableTrimmed(marque),
      modele: toNullableTrimmed(modele),
      couleur: toNullableTrimmed(couleur),
      categorie: toNullableTrimmed(categorie),
      motif: motif.trim(),
    });
  };

  return (
    <>
      <header className="page-heading">
        <div>
          <span className="eyebrow">GESTIONNAIRE · NOUVEAU</span>
          <h1>Nouveau signalement</h1>
          <p>Enregistrez un véhicule fictif recherché avec sa photo de référence.</p>
        </div>
        <button
          type="button"
          onClick={() => navigate("/manager/signalements")}
          className="button secondary inline-flex items-center gap-2"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Retour au registre
        </button>
      </header>

      <div className="grid gap-6 md:grid-cols-[1fr_320px]">

        {/* Formulaire principal */}
        <form onSubmit={handleSubmit} className="panel p-5 space-y-5">

          {formError && (
            <div
              className="flex items-start gap-2 rounded-lg p-3 text-sm"
              style={{ background: "color-mix(in srgb,#b9364a 20%,var(--surface))", border: "1px solid color-mix(in srgb,#d74b5e 40%,var(--border))", color: "#ffd1d5" }}
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{formError}</p>
            </div>
          )}

          {/* Matricule */}
          <div>
            <label className="eyebrow mb-2 block">Matricule *</label>
            <input
              type="text"
              required
              maxLength={64}
              value={matricule}
              onChange={(e) => setMatricule(e.target.value)}
              placeholder="Ex. 48021|ب|6"
              className="w-full rounded-lg px-3 py-2.5 plate text-sm focus:outline-none"
              style={{ background: "var(--raised)", border: "1px solid var(--border)", color: "var(--text)" }}
            />
            <p className="mt-1 text-[11px]" style={{ color: "var(--muted)" }}>
              Format marocain : numéro|lettre|région (ex. 48021|ب|6)
            </p>
          </div>

          {/* Marque / Modèle */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="eyebrow mb-2 block">Marque</label>
              <input type="text" maxLength={64} value={marque}
                onChange={(e) => setMarque(e.target.value)}
                placeholder="Ex. BMW"
                className="w-full rounded-lg px-3 py-2.5 text-sm focus:outline-none"
                style={{ background: "var(--raised)", border: "1px solid var(--border)", color: "var(--text)" }} />
            </div>
            <div>
              <label className="eyebrow mb-2 block">Modèle</label>
              <input type="text" maxLength={64} value={modele}
                onChange={(e) => setModele(e.target.value)}
                placeholder="Ex. 3 Series Sedan 2012"
                className="w-full rounded-lg px-3 py-2.5 text-sm focus:outline-none"
                style={{ background: "var(--raised)", border: "1px solid var(--border)", color: "var(--text)" }} />
            </div>
          </div>

          {/* Couleur / Catégorie */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="eyebrow mb-2 block">Couleur</label>
              <select value={couleur} onChange={(e) => setCouleur(e.target.value)}
                className="w-full rounded-lg px-3 py-2.5 text-sm focus:outline-none"
                style={{ background: "var(--raised)", border: "1px solid var(--border)", color: "var(--text)" }}>
                <option value="">— Sélectionner —</option>
                {COULEURS.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="eyebrow mb-2 block">Catégorie</label>
              <select value={categorie} onChange={(e) => setCategorie(e.target.value)}
                className="w-full rounded-lg px-3 py-2.5 text-sm focus:outline-none"
                style={{ background: "var(--raised)", border: "1px solid var(--border)", color: "var(--text)" }}>
                <option value="">— Sélectionner —</option>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>

          {/* Motif */}
          <div>
            <label className="eyebrow mb-2 block">Motif du signalement *</label>
            <textarea rows={4} required maxLength={2000} value={motif}
              onChange={(e) => setMotif(e.target.value)}
              placeholder="Ex. Véhicule signalé volé le 12/12/2026, propriétaire : M. Benali..."
              className="w-full rounded-lg px-3 py-2.5 text-sm focus:outline-none"
              style={{ background: "var(--raised)", border: "1px solid var(--border)", color: "var(--text)" }} />
            <p className="mt-1 text-right text-[11px]" style={{ color: "var(--muted)" }}>
              {motif.length} / 2000
            </p>
          </div>

          {/* Boutons */}
          <div className="flex justify-end gap-3 pt-2" style={{ borderTop: "1px solid var(--border)" }}>
            <button type="button" onClick={() => navigate("/manager/signalements")}
              className="button secondary">
              Annuler
            </button>
            <button type="submit" disabled={mutation.isPending}
              className="button primary inline-flex items-center gap-2 disabled:opacity-50">
              <Save className="h-3.5 w-3.5" />
              {mutation.isPending ? "Enregistrement..." : "Créer le signalement"}
            </button>
          </div>
        </form>

        {/* Panneau photo */}
        <div className="panel p-5 space-y-4">
          <h2 className="text-sm font-semibold" style={{ color: "var(--text)" }}>
            Photo de référence
          </h2>
          <p className="text-xs" style={{ color: "var(--muted)" }}>
            Optionnel — JPEG, PNG ou WEBP, 5 Mo max.
          </p>

          {previewUrl ? (
            <div className="overflow-hidden rounded-lg" style={{ border: "1px solid var(--border)" }}>
              <img src={previewUrl} alt="Aperçu" className="w-full object-contain max-h-48" style={{ background: "#080d12" }} />
            </div>
          ) : (
            <div className="flex h-40 items-center justify-center rounded-lg"
              style={{ border: "2px dashed var(--border)", background: "var(--raised)" }}>
              <p className="text-xs" style={{ color: "var(--muted)" }}>Aucune image sélectionnée</p>
            </div>
          )}

          <div className="flex flex-col gap-2">
            <label htmlFor="photo-file"
              className="button secondary inline-flex cursor-pointer items-center justify-center gap-2">
              <Upload className="h-3.5 w-3.5" />
              {selectedFile ? "Changer l'image" : "Choisir une image"}
            </label>
            <input id="photo-file" type="file" accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange} className="sr-only" />

            {selectedFile && (
              <button type="button" onClick={() => setSelectedFile(null)}
                className="button inline-flex items-center justify-center gap-2"
                style={{ borderColor: "color-mix(in srgb,#d74b5e 40%,var(--border))", color: "#ffd1d5" }}>
                <Trash2 className="h-3.5 w-3.5" />
                Retirer
              </button>
            )}
          </div>

          {selectedFile && (
            <p className="text-[11px]" style={{ color: "var(--muted)" }}>
              {selectedFile.name} ({(selectedFile.size / 1024).toFixed(1)} Ko)
            </p>
          )}
        </div>
      </div>
    </>
  );
}
