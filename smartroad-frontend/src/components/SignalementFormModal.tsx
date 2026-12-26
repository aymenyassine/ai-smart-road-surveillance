import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { uploadSignalementPhoto } from "../api/media";
import { createSignalement, updateSignalement } from "../api/signalements";
import { extractApiErrorMessage } from "../lib/formatters";
import type {
  SignalementCreateRequest,
  SignalementResponse,
} from "../types/domain";
import {
  SignalementFormFields,
  SignalementPhotoUploader,
  toNullableTrimmed,
  type SignalementFormErrors,
  type SignalementFormValues,
} from "./SignalementFormFields";
import { Button } from "./ui/Button";
import { ErrorAlert } from "./ui/FeedbackStates";
import {
  ModalBody,
  ModalDescription,
  ModalDialog,
  ModalFooter,
  ModalHeader,
  ModalTitle,
} from "./ui/ModalDialog";

export interface SignalementFormModalProps {
  initialSignalement: SignalementResponse | null;
  onSaved: () => void;
  onClose: () => void;
}

export function SignalementFormModal({
  initialSignalement,
  onSaved,
  onClose,
}: SignalementFormModalProps) {
  const isEditing = initialSignalement !== null;
  const formId = useId();

  const [values, setValues] = useState<SignalementFormValues>({
    matricule: initialSignalement?.matricule ?? "",
    marque: initialSignalement?.marque ?? "",
    modele: initialSignalement?.modele ?? "",
    couleur: initialSignalement?.couleur ?? "",
    categorie: initialSignalement?.categorie ?? "",
    motif: initialSignalement?.motif ?? "",
  });
  const [errors, setErrors] = useState<SignalementFormErrors>({});
  const [existingPhotoKey, setExistingPhotoKey] = useState<string | null>(
    initialSignalement?.photoRefKey ?? null,
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const initialValues = useRef(values);
  const isDirty =
    JSON.stringify(values) !== JSON.stringify(initialValues.current) ||
    selectedFile !== null ||
    existingPhotoKey !== (initialSignalement?.photoRefKey ?? null);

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
    mutationFn: async (
      basePayload: Omit<SignalementCreateRequest, "photoRefKey">,
    ) => {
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
            : "Impossible de créer le signalement.",
        ),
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

  const requestClose = () => {
    if (mutation.isPending) return;
    if (isDirty) setConfirmDiscard(true);
    else onClose();
  };

  return (
    <>
    <ModalDialog
      open
      dismissible={!mutation.isPending}
      onOpenChange={(isOpen) => {
        if (!isOpen) requestClose();
      }}
      size="lg"
      closeLabel="Fermer le formulaire"
    >
      <ModalHeader>
        <ModalTitle>
          {isEditing
            ? `Modifier le signalement #${initialSignalement.id}`
            : "Nouveau signalement"}
        </ModalTitle>
      </ModalHeader>

      <ModalBody>
        <form
          id={formId}
          onSubmit={handleSubmit}
          noValidate
          className="space-y-4"
        >
          {formError !== null && <ErrorAlert message={formError} />}

          <SignalementFormFields
            values={values}
            errors={errors}
            onChange={handleFieldChange}
            attributeInputMode="text"
            motifRows={3}
          />

          <div className="rounded-lg border border-border bg-muted/15 p-3">
            <SignalementPhotoUploader
              previewUrl={previewUrl}
              selectedFile={selectedFile}
              existingPhotoKey={existingPhotoKey}
              error={photoError}
              aspect="video"
              layout="inline"
              onFileSelected={(file) => {
                setPhotoError(null);
                setFormError(null);
                setSelectedFile(file);
              }}
              onFileError={(message) => setPhotoError(message)}
              onRemove={() => {
                setSelectedFile(null);
                setExistingPhotoKey(null);
                setPhotoError(null);
              }}
            />
          </div>
        </form>
      </ModalBody>

      <ModalFooter>
        <Button variant="secondary" disabled={mutation.isPending} onClick={requestClose}>
          Annuler
        </Button>
        <Button
          type="submit"
          form={formId}
          variant="primary"
          loading={mutation.isPending}
        >
          {!mutation.isPending && (
            <Save className="size-3.5" aria-hidden="true" />
          )}
          {mutation.isPending
            ? "Enregistrement..."
            : isEditing
              ? "Enregistrer"
              : "Créer"}
        </Button>
      </ModalFooter>
    </ModalDialog>
    {confirmDiscard && (
      <ModalDialog
        open
        size="sm"
        closeLabel="Fermer la confirmation"
        onOpenChange={(open) => { if (!open) setConfirmDiscard(false); }}
      >
        <ModalHeader>
          <ModalTitle>Abandonner les modifications ?</ModalTitle>
          <ModalDescription>Les informations non enregistrées seront perdues.</ModalDescription>
        </ModalHeader>
        <ModalFooter>
          <Button variant="secondary" onClick={() => setConfirmDiscard(false)}>Continuer la saisie</Button>
          <Button variant="danger" onClick={onClose}>Abandonner</Button>
        </ModalFooter>
      </ModalDialog>
    )}
    </>
  );
}
