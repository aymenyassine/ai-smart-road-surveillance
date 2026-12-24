import { useEffect, useId, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Save } from "lucide-react";
import { uploadSignalementPhoto } from "../../api/media";
import { createSignalement } from "../../api/signalements";
import {
  SignalementFormFields,
  SignalementPhotoUploader,
  toNullableTrimmed,
  type SignalementFormErrors,
  type SignalementFormValues,
} from "../../components/SignalementFormFields";
import { Button } from "../../components/ui/Button";
import { ErrorAlert } from "../../components/ui/FeedbackStates";
import {
  Panel,
  PanelBody,
  PanelDescription,
  PanelFooter,
  PanelHeader,
  PanelTitle,
} from "../../components/ui/Panel";
import { extractApiErrorMessage } from "../../lib/formatters";
import type { SignalementCreateRequest } from "../../types/domain";

export function ManagerNouveauSignalementPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const photoHintId = useId();

  const [values, setValues] = useState<SignalementFormValues>({
    matricule: "",
    marque: "",
    modele: "",
    couleur: "",
    categorie: "",
    motif: "",
  });
  const [errors, setErrors] = useState<SignalementFormErrors>({});
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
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
      void queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      navigate("/manager/signalements");
    },
    onError: (err: unknown) => {
      setFormError(
        extractApiErrorMessage(err, "Impossible de créer le signalement."),
      );
    },
  });

  const handleFieldChange = <K extends keyof SignalementFormValues>(
    field: K,
    value: SignalementFormValues[K],
  ) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (field === "matricule" && errors.matricule && value.trim().length > 0) {
      setErrors((prev) => ({ ...prev, matricule: undefined }));
    }
    if (field === "motif" && errors.motif && value.trim().length > 0) {
      setErrors((prev) => ({ ...prev, motif: undefined }));
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedPlate = values.matricule.trim();
    const trimmedMotif = values.motif.trim();

    const nextErrors: SignalementFormErrors = {
      matricule:
        trimmedPlate.length === 0 ? "Le matricule est obligatoire." : undefined,
      motif:
        trimmedMotif.length === 0 ? "Le motif est obligatoire." : undefined,
    };
    setErrors(nextErrors);

    if (nextErrors.matricule || nextErrors.motif) {
      setFormError("Veuillez corriger les champs obligatoires signalés.");
      return;
    }

    setFormError(null);
    mutation.mutate({
      matricule: trimmedPlate,
      marque: toNullableTrimmed(values.marque),
      modele: toNullableTrimmed(values.modele),
      couleur: toNullableTrimmed(values.couleur),
      categorie: toNullableTrimmed(values.categorie),
      motif: trimmedMotif,
    });
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div className="min-w-0 space-y-1">
          <p className="type-eyebrow text-muted-foreground">
            GESTIONNAIRE · NOUVEAU
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground text-balance">
            Nouveau signalement
          </h1>
          <p className="text-sm text-muted-foreground text-pretty">
            Enregistrez un véhicule fictif recherché avec sa photo de référence.
          </p>
        </div>

        <Button
          variant="secondary"
          onClick={() => navigate("/manager/signalements")}
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          Retour au registre
        </Button>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <Panel>
          <PanelHeader>
            <PanelTitle>Informations du véhicule</PanelTitle>
            <PanelDescription>
              Renseignez le matricule et les caractéristiques connues du
              véhicule.
            </PanelDescription>
          </PanelHeader>

          <form onSubmit={handleSubmit} noValidate>
            <PanelBody className="space-y-5">
              {formError !== null && <ErrorAlert message={formError} />}

              <SignalementFormFields
                values={values}
                errors={errors}
                onChange={handleFieldChange}
                attributeInputMode="select"
                motifRows={4}
                modelePlaceholder="Ex. 3 Series Sedan 2012"
                motifPlaceholder="Ex. Véhicule signalé volé le 12/12/2026, propriétaire : M. Benali..."
              />
            </PanelBody>

            <PanelFooter className="justify-end">
              <Button
                variant="secondary"
                onClick={() => navigate("/manager/signalements")}
              >
                Annuler
              </Button>
              <Button
                type="submit"
                variant="primary"
                loading={mutation.isPending}
              >
                {!mutation.isPending && (
                  <Save className="size-3.5" aria-hidden="true" />
                )}
                {mutation.isPending
                  ? "Enregistrement..."
                  : "Créer le signalement"}
              </Button>
            </PanelFooter>
          </form>
        </Panel>

        <Panel className="self-start">
          <PanelHeader>
            <PanelTitle>Photo de référence</PanelTitle>
            <PanelDescription id={photoHintId}>
              Optionnel — JPEG, PNG ou WEBP, 5 Mo max.
            </PanelDescription>
          </PanelHeader>

          <PanelBody>
            <SignalementPhotoUploader
              previewUrl={previewUrl}
              selectedFile={selectedFile}
              error={photoError}
              aspect="4/3"
              layout="stacked"
              hintId={photoHintId}
              onFileSelected={(file) => {
                setPhotoError(null);
                setFormError(null);
                setSelectedFile(file);
              }}
              onFileError={(message) => setPhotoError(message)}
              onRemove={() => {
                setSelectedFile(null);
                setPhotoError(null);
              }}
            />
          </PanelBody>
        </Panel>
      </div>
    </div>
  );
}
