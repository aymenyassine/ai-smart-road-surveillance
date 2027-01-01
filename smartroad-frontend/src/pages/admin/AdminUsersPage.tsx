import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Eye, EyeOff, Plus, Users, X } from "lucide-react";
import {
  createAdminUser,
  fetchAdminUsers,
  type AdminUserCreateRequest,
  type AdminUserResponse,
  type CreatableUserRole,
} from "../../api/users";
import { Button } from "../../components/ui/Button";
import {
  EmptyState,
  ErrorAlert,
  TableSkeleton,
} from "../../components/ui/FeedbackStates";
import { FormField, Input, Select } from "../../components/ui/FormField";
import {
  ModalBody,
  ModalDescription,
  ModalDialog,
  ModalFooter,
  ModalHeader,
  ModalTitle,
} from "../../components/ui/ModalDialog";
import {
  Panel,
  PanelAction,
  PanelBody,
  PanelDescription,
  PanelHeader,
  PanelTitle,
} from "../../components/ui/Panel";
import { StatusBadge, type StatusBadgeTone } from "../../components/ui/StatusBadge";
import { extractApiErrorMessage, formatDateTime } from "../../lib/formatters";

interface UserFormState {
  login: string;
  prenom: string;
  nom: string;
  email: string;
  role: CreatableUserRole;
  password: string;
  temporaryPassword: boolean;
}

type ValidatedField = keyof Omit<UserFormState, "temporaryPassword">;
type FieldErrors = Partial<Record<ValidatedField, string>>;

interface RoleDisplayMeta {
  label: string;
  tone: StatusBadgeTone;
}

const ROLE_DISPLAY: Record<CreatableUserRole, RoleDisplayMeta> = {
  ADMIN: { label: "Administrateur", tone: "danger" },
  REPORT_MANAGER: { label: "Gestionnaire", tone: "info" },
  OPERATOR: { label: "Opérateur", tone: "neutral" },
};

const ROLE_OPTIONS: ReadonlyArray<{ value: CreatableUserRole; label: string }> = [
  { value: "OPERATOR", label: "Opérateur (OPERATOR)" },
  { value: "REPORT_MANAGER", label: "Gestionnaire de signalements (REPORT_MANAGER)" },
  { value: "ADMIN", label: "Administrateur (ADMIN)" },
];

const INITIAL_FORM_STATE: UserFormState = {
  login: "",
  prenom: "",
  nom: "",
  email: "",
  role: "OPERATOR",
  password: "",
  temporaryPassword: true,
};

const LOGIN_PATTERN = /^[A-Za-z0-9._-]+$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getRoleDisplay(role: string): RoleDisplayMeta {
  if (role === "ADMIN" || role === "REPORT_MANAGER" || role === "OPERATOR") {
    return ROLE_DISPLAY[role];
  }
  return { label: role, tone: "neutral" };
}

function validateField(
  field: ValidatedField,
  value: string,
): string | undefined {
  const trimmed = value.trim();

  switch (field) {
    case "login": {
      if (trimmed.length === 0) {
        return "L'identifiant est requis.";
      }
      if (trimmed.length < 3) {
        return "L'identifiant doit contenir au moins 3 caractères.";
      }
      if (!LOGIN_PATTERN.test(trimmed)) {
        return "Utilisez uniquement des lettres, chiffres, points (.), tirets (-) ou underscores (_).";
      }
      return undefined;
    }
    case "prenom": {
      if (trimmed.length === 0) {
        return "Le prénom est requis.";
      }
      return undefined;
    }
    case "nom": {
      if (trimmed.length === 0) {
        return "Le nom est requis.";
      }
      return undefined;
    }
    case "email": {
      if (trimmed.length > 0 && !EMAIL_PATTERN.test(trimmed)) {
        return "Saisissez une adresse e-mail valide.";
      }
      return undefined;
    }
    case "role": {
      if (
        value !== "OPERATOR" &&
        value !== "REPORT_MANAGER" &&
        value !== "ADMIN"
      ) {
        return "Sélectionnez un rôle valide.";
      }
      return undefined;
    }
    case "password": {
      if (value.length === 0) {
        return "Le mot de passe est requis.";
      }
      if (value.length < 8) {
        return "Le mot de passe doit contenir au moins 8 caractères.";
      }
      return undefined;
    }
  }
}

function validateForm(form: UserFormState): FieldErrors {
  const errors: FieldErrors = {};
  const fields: ValidatedField[] = [
    "login",
    "prenom",
    "nom",
    "email",
    "role",
    "password",
  ];

  for (const field of fields) {
    const error = validateField(field, form[field]);
    if (error) {
      errors[field] = error;
    }
  }

  return errors;
}

export function AdminUsersPage() {
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<UserFormState>(INITIAL_FORM_STATE);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [apiError, setApiError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [createdBanner, setCreatedBanner] = useState<AdminUserResponse | null>(
    null,
  );

  const usersQuery = useQuery({
    queryKey: ["admin-users"],
    queryFn: fetchAdminUsers,
  });

  const createMutation = useMutation({
    mutationFn: (payload: AdminUserCreateRequest) => createAdminUser(payload),
    onSuccess: (createdUser) => {
      void queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      setCreatedBanner(createdUser);
      setModalOpen(false);
      setForm(INITIAL_FORM_STATE);
      setFieldErrors({});
      setApiError("");
      setShowPassword(false);
    },
    onError: (error) => {
      setApiError(
        extractApiErrorMessage(
          error,
          "Impossible de créer le compte utilisateur.",
        ),
      );
    },
  });

  const users = usersQuery.data ?? [];

  function openCreateModal() {
    setForm(INITIAL_FORM_STATE);
    setFieldErrors({});
    setApiError("");
    setShowPassword(false);
    setModalOpen(true);
  }

  function handleModalOpenChange(nextOpen: boolean) {
    if (!nextOpen && createMutation.isPending) {
      return;
    }
    setModalOpen(nextOpen);
    if (!nextOpen) {
      setApiError("");
      setFieldErrors({});
      setShowPassword(false);
    }
  }

  function updateField<K extends ValidatedField>(
    field: K,
    value: UserFormState[K],
  ) {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      const nextError = validateField(field, value);
      setFieldErrors((prev) => ({ ...prev, [field]: nextError }));
    }
  }

  function handleBlur(field: ValidatedField) {
    const error = validateField(field, form[field]);
    setFieldErrors((prev) => ({ ...prev, [field]: error }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setApiError("");

    const errors = validateForm(form);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    const trimmedEmail = form.email.trim();
    const payload: AdminUserCreateRequest = {
      login: form.login.trim(),
      prenom: form.prenom.trim(),
      nom: form.nom.trim(),
      email: trimmedEmail.length > 0 ? trimmedEmail : undefined,
      password: form.password,
      role: form.role,
      temporaryPassword: form.temporaryPassword,
    };

    createMutation.mutate(payload);
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div className="space-y-1">
          <span className="type-eyebrow text-muted-foreground">
            ADMINISTRATEUR · COMPTES
          </span>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground text-balance">
            Gestion des comptes
          </h1>
          <p className="text-sm text-muted-foreground text-pretty">
            Créez et consultez les comptes synchronisés avec le realm Keycloak{" "}
            <code className="font-mono text-foreground">smartroad</code> et tracés dans le journal d&apos;audit.
          </p>
        </div>
        <Button type="button" variant="primary" onClick={openCreateModal}>
          <Plus className="size-3.5" aria-hidden="true" />
          Nouveau compte
        </Button>
      </header>

      {createdBanner && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start justify-between gap-3 rounded-xl border border-success/35 bg-success-surface px-4 py-3.5 text-success-foreground"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2
              className="mt-0.5 size-4 shrink-0 text-success"
              aria-hidden="true"
            />
            <div className="space-y-0.5">
              <p className="text-sm font-semibold leading-snug">
                Compte créé et synchronisé avec Keycloak
              </p>
              <p className="text-xs leading-relaxed opacity-90">
                L&apos;utilisateur{" "}
                <span className="font-mono font-semibold">
                  {createdBanner.login}
                </span>{" "}
                ({getRoleDisplay(createdBanner.role).label}) est désormais actif.
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setCreatedBanner(null)}
            aria-label="Fermer la notification de création"
            className="shrink-0 text-success-foreground hover:bg-success/15"
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>
      )}

      <Panel>
        <PanelHeader>
          <PanelTitle>Comptes enregistrés</PanelTitle>
          <PanelDescription>
            BACKEND · <code className="font-mono">GET /api/v1/admin/users</code>
          </PanelDescription>
          <PanelAction>
            <StatusBadge tone="neutral" dot>
              {users.length} compte(s)
            </StatusBadge>
          </PanelAction>
        </PanelHeader>

        <PanelBody className="space-y-4">
          {usersQuery.isLoading && <TableSkeleton rows={5} columns={5} />}

          {usersQuery.isError && (
            <ErrorAlert
              title="Chargement impossible"
              message={extractApiErrorMessage(
                usersQuery.error,
                "Impossible de charger les comptes utilisateurs. Vérifiez le backend et votre rôle ADMIN.",
              )}
              retryAction={
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void usersQuery.refetch()}
                >
                  Réessayer
                </Button>
              }
            />
          )}

          {usersQuery.data && users.length === 0 && (
            <EmptyState
              icon={<Users className="size-5" />}
              title="Aucun compte enregistré"
              description="Créez un premier compte opérateur, gestionnaire ou administrateur pour ouvrir l'accès à SmartRoad."
              action={
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={openCreateModal}
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  Nouveau compte
                </Button>
              }
            />
          )}

          {usersQuery.data && users.length > 0 && (
            <div
              tabIndex={0}
              role="region"
              aria-label="Liste des comptes utilisateurs"
              className="responsive-records overflow-x-auto rounded-lg border border-border focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            >
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-muted-foreground">
                    <th className="px-3 py-2.5 font-medium">Identifiant</th>
                    <th className="px-3 py-2.5 font-medium">Nom complet</th>
                    <th className="px-3 py-2.5 font-medium">Rôle</th>
                    <th className="px-3 py-2.5 font-medium">Statut</th>
                    <th className="px-3 py-2.5 font-medium">Créé le</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {users.map((user) => {
                    const roleMeta = getRoleDisplay(user.role);
                    return (
                      <tr
                        key={user.id}
                        className="text-foreground transition-colors hover:bg-muted/25 motion-reduce:transition-none"
                      >
                        <td data-label="Identifiant" className="px-3 py-2.5 font-mono font-medium text-foreground">
                          {user.login}
                        </td>
                        <td data-label="Nom complet" className="px-3 py-2.5 text-foreground">
                          {user.prenom} {user.nom}
                        </td>
                        <td data-label="Rôle" className="px-3 py-2.5">
                          <StatusBadge tone={roleMeta.tone}>
                            {roleMeta.label}
                          </StatusBadge>
                        </td>
                        <td data-label="Statut" className="px-3 py-2.5">
                          <StatusBadge
                            tone={user.actif ? "success" : "neutral"}
                            dot
                          >
                            {user.actif ? "Actif" : "Inactif"}
                          </StatusBadge>
                        </td>
                        <td data-label="Créé le" className="px-3 py-2.5 font-mono text-muted-foreground tabular-nums">
                          {formatDateTime(user.createdAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </PanelBody>
      </Panel>

      <ModalDialog
        open={modalOpen}
        onOpenChange={handleModalOpenChange}
        dismissible={!createMutation.isPending}
        size="md"
        closeLabel="Fermer la fenêtre de création de compte"
      >
        <ModalHeader>
          <span className="type-eyebrow text-muted-foreground">
            KEYCLOAK · REALM SMARTROAD
          </span>
          <ModalTitle>Nouveau compte</ModalTitle>
          <ModalDescription>
            Le compte est créé dans Keycloak et enregistré dans l&apos;audit SmartRoad.
          </ModalDescription>
        </ModalHeader>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          <ModalBody className="space-y-4">
            <FormField
              label="Identifiant"
              required
              hint="Minimum 3 caractères : lettres, chiffres, ., _ ou -"
              error={fieldErrors.login}
            >
              <Input
                name="login"
                autoComplete="username"
                placeholder="ex. oper.maarif"
                value={form.login}
                onChange={(event) => updateField("login", event.target.value)}
                onBlur={() => handleBlur("login")}
                className="font-mono"
              />
            </FormField>

            <div className="grid gap-3 sm:grid-cols-2">
              <FormField
                label="Prénom"
                required
                error={fieldErrors.prenom}
              >
                <Input
                  name="prenom"
                  autoComplete="given-name"
                  placeholder="Yassine"
                  value={form.prenom}
                  onChange={(event) => updateField("prenom", event.target.value)}
                  onBlur={() => handleBlur("prenom")}
                />
              </FormField>

              <FormField label="Nom" required error={fieldErrors.nom}>
                <Input
                  name="nom"
                  autoComplete="family-name"
                  placeholder="El Amrani"
                  value={form.nom}
                  onChange={(event) => updateField("nom", event.target.value)}
                  onBlur={() => handleBlur("nom")}
                />
              </FormField>
            </div>

            <FormField
              label="Adresse e-mail"
              hint="Optionnel"
              error={fieldErrors.email}
            >
              <Input
                type="email"
                name="email"
                autoComplete="email"
                placeholder="prenom.nom@smartroad.local"
                value={form.email}
                onChange={(event) => updateField("email", event.target.value)}
                onBlur={() => handleBlur("email")}
              />
            </FormField>

            <FormField label="Rôle" required error={fieldErrors.role}>
              <Select
                name="role"
                value={form.role}
                onChange={(event) =>
                  updateField("role", event.target.value as CreatableUserRole)
                }
                onBlur={() => handleBlur("role")}
              >
                {ROLE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField
              label="Mot de passe"
              required
              hint="Minimum 8 caractères"
              error={fieldErrors.password}
            >
              <div className="relative">
                <Input
                  type={showPassword ? "text" : "password"}
                  name="password"
                  autoComplete="new-password"
                  value={form.password}
                  onChange={(event) =>
                    updateField("password", event.target.value)
                  }
                  onBlur={() => handleBlur("password")}
                  className="pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={
                    showPassword
                      ? "Masquer le mot de passe"
                      : "Afficher le mot de passe"
                  }
                  aria-pressed={showPassword}
                  className="absolute end-1 top-1/2 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                >
                  {showPassword ? (
                    <EyeOff className="size-4" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </FormField>

            <label className="inline-flex min-h-10 pointer-coarse:min-h-11 cursor-pointer items-center gap-2.5 text-xs font-medium text-foreground">
              <input
                type="checkbox"
                checked={form.temporaryPassword}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    temporaryPassword: event.target.checked,
                  }))
                }
                className="size-4 rounded border border-border accent-primary focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
              />
              Exiger un changement de mot de passe à la première connexion
            </label>

            {apiError && <ErrorAlert message={apiError} />}
          </ModalBody>

          <ModalFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={createMutation.isPending}
              onClick={() => handleModalOpenChange(false)}
            >
              Annuler
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={createMutation.isPending}
            >
              {createMutation.isPending ? "Création…" : "Créer le compte"}
            </Button>
          </ModalFooter>
        </form>
      </ModalDialog>
    </div>
  );
}
