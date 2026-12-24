import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ChevronLeft,
  ChevronRight,
  FileWarning,
  Pencil,
  Plus,
  RotateCcw,
  Search,
} from "lucide-react";
import { closeSignalement, fetchSignalements } from "../api/signalements";
import { useAuth } from "../auth/AuthContext";
import { SmartRoadRole } from "../auth/roles";
import { extractApiErrorMessage, formatDateTime } from "../lib/formatters";
import { SIGNALEMENT_STATUS_LABELS } from "../lib/labels";
import {
  SignalementStatus,
  type PageResponse,
  type SignalementResponse,
} from "../types/domain";
import { PlateDisplay } from "./PlateDisplay";
import { SignalementFormModal } from "./SignalementFormModal";
import { Button } from "./ui/Button";
import { EmptyState, ErrorAlert, TableSkeleton } from "./ui/FeedbackStates";
import { Input, Select } from "./ui/FormField";
import {
  Panel,
  PanelAction,
  PanelBody,
  PanelFooter,
  PanelHeader,
  PanelTitle,
} from "./ui/Panel";
import { StatusBadge } from "./ui/StatusBadge";

const PAGE_SIZE = 10;

type StatusFilter = SignalementStatus | "ALL";

export function SignalementsPanel() {
  const queryClient = useQueryClient();
  const { hasRole } = useAuth();
  const canManage =
    hasRole(SmartRoadRole.REPORT_MANAGER) || hasRole(SmartRoadRole.ADMIN);

  const [matriculeFilter, setMatriculeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [page, setPage] = useState(0);
  const [actionError, setActionError] = useState<string | null>(null);
  const [modalState, setModalState] = useState<{
    open: boolean;
    editing: SignalementResponse | null;
  }>({ open: false, editing: null });

  const trimmedMatricule = matriculeFilter.trim();
  const hasActiveFilters =
    trimmedMatricule.length > 0 || statusFilter !== "ALL";

  const { data, isLoading, isError, refetch } = useQuery<
    PageResponse<SignalementResponse>
  >({
    queryKey: ["signalements", statusFilter, trimmedMatricule, page],
    queryFn: () =>
      fetchSignalements({
        statut: statusFilter === "ALL" ? undefined : statusFilter,
        matricule: trimmedMatricule.length > 0 ? trimmedMatricule : undefined,
        page,
        size: PAGE_SIZE,
      }),
  });

  const invalidateRelated = () => {
    void queryClient.invalidateQueries({ queryKey: ["signalements"] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
  };

  const closeMutation = useMutation({
    mutationFn: (id: number) => closeSignalement(id),
    onSuccess: () => {
      setActionError(null);
      invalidateRelated();
    },
    onError: (err: unknown) => {
      setActionError(
        extractApiErrorMessage(err, "Impossible de clôturer le signalement."),
      );
    },
  });

  const resetFilters = () => {
    setMatriculeFilter("");
    setStatusFilter("ALL");
    setPage(0);
  };

  const items = data?.content ?? [];
  const totalElements = data?.totalElements ?? 0;

  return (
    <Panel>
      <PanelHeader>
        <div className="flex flex-wrap items-center gap-2.5">
          <FileWarning
            className="size-4 shrink-0 text-destructive"
            aria-hidden="true"
          />
          <PanelTitle className="tabular-nums">
            Signalements véhicules ({totalElements})
          </PanelTitle>
          {!canManage && <StatusBadge tone="neutral">Lecture seule</StatusBadge>}
        </div>

        {canManage && (
          <PanelAction>
            <Button
              variant="primary"
              size="sm"
              onClick={() => setModalState({ open: true, editing: null })}
            >
              <Plus className="size-3.5" aria-hidden="true" />
              Nouveau signalement
            </Button>
          </PanelAction>
        )}
      </PanelHeader>

      <PanelBody className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-56 flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              aria-label="Rechercher par matricule"
              value={matriculeFilter}
              onChange={(event) => {
                setMatriculeFilter(event.target.value);
                setPage(0);
              }}
              placeholder="Rechercher par matricule..."
              className="pl-8"
            />
          </div>

          <Select
            aria-label="Filtrer par statut"
            value={statusFilter}
            onChange={(event) => {
              const value = event.target.value;
              if (
                value === SignalementStatus.ACTIF ||
                value === SignalementStatus.CLOS
              ) {
                setStatusFilter(value);
              } else {
                setStatusFilter("ALL");
              }
              setPage(0);
            }}
            className="w-full sm:w-44"
          >
            <option value="ALL">Tous les statuts</option>
            <option value={SignalementStatus.ACTIF}>Actifs</option>
            <option value={SignalementStatus.CLOS}>Clos</option>
          </Select>

          {hasActiveFilters && (
            <Button variant="ghost" size="sm" onClick={resetFilters}>
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Réinitialiser
            </Button>
          )}
        </div>

        {actionError !== null && <ErrorAlert message={actionError} />}

        {isError && (
          <ErrorAlert
            title="Erreur de chargement"
            message="Impossible de charger les signalements (GET /api/v1/signalements)."
            retryAction={
              <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                Réessayer
              </Button>
            }
          />
        )}

        {isLoading ? (
          <TableSkeleton rows={5} columns={canManage ? 7 : 6} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<FileWarning className="size-5" />}
            title={
              hasActiveFilters
                ? "Aucun signalement ne correspond aux critères"
                : "Aucun signalement enregistré"
            }
            description={
              hasActiveFilters
                ? "Modifiez ou réinitialisez les filtres pour afficher l'ensemble du registre."
                : "Les véhicules fictifs signalés apparaîtront ici dès leur création."
            }
            action={
              hasActiveFilters ? (
                <Button variant="secondary" size="sm" onClick={resetFilters}>
                  Réinitialiser les filtres
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div
            role="region"
            aria-label="Liste des signalements"
            tabIndex={0}
            className="overflow-x-auto rounded-lg border border-border focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-muted-foreground">
                  <th
                    scope="col"
                    className="sticky start-0 z-10 border-e border-border bg-muted/95 px-3 py-2.5 font-semibold backdrop-blur-xs"
                  >
                    Matricule
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">
                    Statut
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">
                    Véhicule
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">
                    Couleur / Cat.
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">
                    Motif
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">
                    Créé le
                  </th>
                  {canManage && (
                    <th
                      scope="col"
                      className="px-3 py-2.5 text-right font-semibold"
                    >
                      Actions
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((sig) => {
                  const isActive = sig.statut === SignalementStatus.ACTIF;
                  const isClosingRow =
                    closeMutation.isPending &&
                    closeMutation.variables === sig.id;

                  return (
                    <tr
                      key={sig.id}
                      className="group text-foreground transition-colors hover:bg-muted/30 motion-reduce:transition-none"
                    >
                      <td className="sticky start-0 z-10 border-e border-border bg-card px-3 py-2.5 group-hover:bg-muted/30">
                        <PlateDisplay value={sig.matricule} />
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <StatusBadge
                          tone={isActive ? "danger" : "neutral"}
                          dot
                        >
                          {SIGNALEMENT_STATUS_LABELS[sig.statut]}
                        </StatusBadge>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {[sig.marque, sig.modele].filter(Boolean).join(" ") ||
                          "—"}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">
                        {[sig.couleur, sig.categorie]
                          .filter(Boolean)
                          .join(" / ") || "—"}
                      </td>
                      <td
                        className="max-w-xs truncate px-3 py-2.5"
                        title={sig.motif}
                      >
                        {sig.motif}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground tabular-nums">
                        {formatDateTime(sig.createdAt)}
                      </td>
                      {canManage && (
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          {isActive ? (
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() =>
                                  setModalState({ open: true, editing: sig })
                                }
                              >
                                <Pencil
                                  className="size-3"
                                  aria-hidden="true"
                                />
                                Modifier
                              </Button>
                              <Button
                                variant="danger"
                                size="sm"
                                loading={isClosingRow}
                                disabled={closeMutation.isPending}
                                onClick={() => closeMutation.mutate(sig.id)}
                              >
                                {!isClosingRow && (
                                  <Archive
                                    className="size-3"
                                    aria-hidden="true"
                                  />
                                )}
                                Clôturer
                              </Button>
                            </div>
                          ) : (
                            <span className="text-muted-foreground">Clos</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </PanelBody>

      {data && data.totalPages > 1 && (
        <PanelFooter className="text-xs text-muted-foreground">
          <span className="tabular-nums">
            Page {data.page + 1} sur {data.totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              disabled={data.first}
              onClick={() => setPage((current) => Math.max(0, current - 1))}
            >
              <ChevronLeft className="size-3.5" aria-hidden="true" />
              Précédent
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={data.last}
              onClick={() => setPage((current) => current + 1)}
            >
              Suivant
              <ChevronRight className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        </PanelFooter>
      )}

      {modalState.open && (
        <SignalementFormModal
          initialSignalement={modalState.editing}
          onSaved={invalidateRelated}
          onClose={() => setModalState({ open: false, editing: null })}
        />
      )}
    </Panel>
  );
}
