import { useId, type ChangeEvent } from "react";
import { ImageIcon, Trash2, Upload } from "lucide-react";
import { cn } from "../lib/cn";
import { Button } from "./ui/Button";
import { ErrorAlert } from "./ui/FeedbackStates";
import { FormField, Input, Select, Textarea } from "./ui/FormField";

export const MAX_SIGNALEMENT_IMAGE_BYTES = 5 * 1024 * 1024;

export const ALLOWED_SIGNALEMENT_IMAGE_MIME_TYPES = new Set<string>([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const SIGNALEMENT_COULEURS = [
  "BLANC",
  "NOIR",
  "GRIS",
  "ROUGE",
  "BLEU",
  "VERT",
  "JAUNE",
  "ORANGE",
] as const;

export const SIGNALEMENT_CATEGORIES = [
  "VOITURE",
  "CAMION",
  "BUS",
  "MOTO",
] as const;

export interface SignalementFormValues {
  matricule: string;
  marque: string;
  modele: string;
  couleur: string;
  categorie: string;
  motif: string;
}

export interface SignalementFormErrors {
  matricule?: string;
  motif?: string;
}

export function toNullableTrimmed(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function validateSignalementImageFile(file: File): string | null {
  if (!ALLOWED_SIGNALEMENT_IMAGE_MIME_TYPES.has(file.type)) {
    return "Format d'image non supporté (JPEG, PNG ou WEBP uniquement).";
  }
  if (file.size > MAX_SIGNALEMENT_IMAGE_BYTES) {
    return "L'image dépasse la taille maximale autorisée (5 Mo).";
  }
  return null;
}

export interface SignalementFormFieldsProps {
  values: SignalementFormValues;
  errors: SignalementFormErrors;
  onChange: <K extends keyof SignalementFormValues>(
    field: K,
    value: SignalementFormValues[K],
  ) => void;
  /** Uses constrained dropdowns when "select", or free text inputs when "text" (useful when editing arbitrary legacy values). */
  attributeInputMode?: "select" | "text";
  motifRows?: number;
  motifPlaceholder?: string;
  modelePlaceholder?: string;
}

export function SignalementFormFields({
  values,
  errors,
  onChange,
  attributeInputMode = "text",
  motifRows = 3,
  motifPlaceholder = "Ex. Véhicule déclaré volé...",
  modelePlaceholder = "Ex. 3 Series",
}: SignalementFormFieldsProps) {
  return (
    <div className="space-y-4">
      <FormField
        label="Matricule"
        required
        error={errors.matricule}
        hint="Format marocain : numéro|lettre|région (ex. 48021|ب|6)"
      >
        <Input
          type="text"
          maxLength={64}
          value={values.matricule}
          onChange={(event) => onChange("matricule", event.target.value)}
          placeholder="Ex. 48021|ب|6"
          className="plate"
        />
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Marque">
          <Input
            type="text"
            maxLength={64}
            value={values.marque}
            onChange={(event) => onChange("marque", event.target.value)}
            placeholder="Ex. BMW"
          />
        </FormField>

        <FormField label="Modèle">
          <Input
            type="text"
            maxLength={64}
            value={values.modele}
            onChange={(event) => onChange("modele", event.target.value)}
            placeholder={modelePlaceholder}
          />
        </FormField>

        {attributeInputMode === "select" ? (
          <>
            <FormField label="Couleur">
              <Select
                value={values.couleur}
                onChange={(event) => onChange("couleur", event.target.value)}
              >
                <option value="">— Sélectionner —</option>
                {SIGNALEMENT_COULEURS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label="Catégorie">
              <Select
                value={values.categorie}
                onChange={(event) => onChange("categorie", event.target.value)}
              >
                <option value="">— Sélectionner —</option>
                {SIGNALEMENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </FormField>
          </>
        ) : (
          <>
            <FormField label="Couleur">
              <Input
                type="text"
                maxLength={32}
                value={values.couleur}
                onChange={(event) => onChange("couleur", event.target.value)}
                placeholder="Ex. GRIS"
              />
            </FormField>

            <FormField label="Catégorie">
              <Input
                type="text"
                maxLength={32}
                value={values.categorie}
                onChange={(event) => onChange("categorie", event.target.value)}
                placeholder="Ex. VOITURE"
              />
            </FormField>
          </>
        )}
      </div>

      <FormField
        label="Motif du signalement"
        required
        error={errors.motif}
        hint={`${values.motif.length} / 2000 caractères`}
      >
        <Textarea
          rows={motifRows}
          maxLength={2000}
          value={values.motif}
          onChange={(event) => onChange("motif", event.target.value)}
          placeholder={motifPlaceholder}
        />
      </FormField>
    </div>
  );
}

export interface SignalementPhotoUploaderProps {
  previewUrl: string | null;
  selectedFile: File | null;
  existingPhotoKey?: string | null;
  error: string | null;
  aspect?: "video" | "4/3";
  layout?: "inline" | "stacked";
  hintId?: string;
  onFileSelected: (file: File) => void;
  onFileError: (message: string) => void;
  onRemove: () => void;
}

export function SignalementPhotoUploader({
  previewUrl,
  selectedFile,
  existingPhotoKey = null,
  error,
  aspect = "video",
  layout = "inline",
  hintId,
  onFileSelected,
  onFileError,
  onRemove,
}: SignalementPhotoUploaderProps) {
  const inputId = useId();
  const internalHintId = useId();
  const resolvedHintId = hintId ?? internalHintId;
  const aspectClass = aspect === "4/3" ? "aspect-4/3" : "aspect-video";

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    if (file === null) {
      return;
    }
    const validationError = validateSignalementImageFile(file);
    if (validationError !== null) {
      onFileError(validationError);
      event.target.value = "";
      return;
    }
    onFileSelected(file);
  };

  return (
    <div className="grid gap-3">
      {hintId === undefined && (
        <div className="space-y-0.5">
          <span className="block text-xs font-medium text-foreground">
            Photo de référence du véhicule
          </span>
          <p id={resolvedHintId} className="text-xs text-muted-foreground">
            Optionnel — JPEG, PNG ou WEBP, 5 Mo max.
          </p>
        </div>
      )}

      {previewUrl !== null ? (
        <div
          className={cn(
            aspectClass,
            "overflow-hidden rounded-lg border border-border bg-surface-subtle",
          )}
        >
          <img
            src={previewUrl}
            alt="Aperçu de la photo de référence"
            className="h-full w-full object-contain"
          />
        </div>
      ) : (
        <div
          className={cn(
            aspectClass,
            "flex items-center justify-center rounded-lg border border-dashed border-border bg-muted/30 text-muted-foreground",
          )}
        >
          <div className="flex flex-col items-center gap-1.5 px-4 text-center">
            <ImageIcon className="size-6" aria-hidden="true" />
            <span className="text-xs">
              {existingPhotoKey !== null
                ? "Photo existante conservée"
                : "Aucune image sélectionnée"}
            </span>
          </div>
        </div>
      )}

      <div
        className={cn(
          layout === "stacked"
            ? "flex flex-col gap-2"
            : "flex flex-wrap items-center gap-2",
        )}
      >
        <label
          htmlFor={inputId}
          className={cn(
            "inline-flex min-h-9 pointer-coarse:min-h-11 cursor-pointer items-center justify-center gap-2 rounded-md border border-border-strong bg-secondary px-3 py-1.5 text-xs font-semibold text-secondary-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background motion-reduce:transition-none",
            layout === "stacked" && "w-full py-2",
          )}
        >
          <Upload className="size-3.5" aria-hidden="true" />
          <span>
            {selectedFile !== null ? "Changer d'image" : "Choisir une image"}
          </span>
          <input
            id={inputId}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-describedby={resolvedHintId}
            aria-invalid={error ? true : undefined}
            onChange={handleFileChange}
            className="sr-only"
          />
        </label>

        {(selectedFile !== null || existingPhotoKey !== null) && (
          <Button
            variant="danger"
            size={layout === "stacked" ? "md" : "sm"}
            onClick={onRemove}
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            Retirer
          </Button>
        )}
      </div>

      {selectedFile !== null && (
        <p className="text-xs text-muted-foreground tabular-nums break-all">
          Fichier sélectionné :{" "}
          <strong className="font-medium text-foreground">
            {selectedFile.name}
          </strong>{" "}
          ({(selectedFile.size / 1024).toFixed(1)} Ko)
        </p>
      )}

      {selectedFile === null && existingPhotoKey !== null && (
        <p className="text-xs text-muted-foreground break-all">
          Clé MinIO :{" "}
          <code className="rounded bg-muted px-1 py-0.5 text-foreground">
            {existingPhotoKey}
          </code>
        </p>
      )}

      {error !== null && <ErrorAlert message={error} />}
    </div>
  );
}
