import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ChevronLeft,
  ChevronRight,
  FileWarning,
  Pencil,
  Plus,
  Search,
} from "lucide-react";
import { closeSignalement, fetchSignalements } from "../api/signalements";
import { useAuth } from "../auth/AuthContext";
import { SmartRoadRole } from "../auth/roles";
import { extractApiErrorMessage, formatDateTime } from "../lib/formatters";
import {
  SIGNALEMENT_STATUS_LABELS,
} from "../lib/labels";
import {
  SignalementStatus,
  type PageResponse,
  type SignalementResponse,
} from "../types/domain";
import { SignalementFormModal } from "./SignalementFormModal";

const PAGE_SIZE = 10;
type StatusFilter = SignalementStatus | "ALL";

const SIG_BADGE: Record<SignalementStatus, string> = {
  [SignalementStatus.ACTIF]: "badge badge-actif",
  [SignalementStatus.CLOS]: "badge badge-clos",
};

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

  const { data, isLoading, isError } = useQuery<PageResponse<SignalementResponse>>({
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
    onSuccess: () => { setActionError(null); invalidateRelated(); },
    onError: (err: unknown) => {
      setActionError(extractApiErrorMessage(err, "Impossible de clôturer le signalement."));
    },
  });

  const items = data?.content ?? [];

  return (
    <>
      <div className="card">
        <div className="card-header">
          <div className="card-title">
            <FileWarning size={15} />
            Véhicules recherchés
            <span style={{ fontSize: 11, fontWeight: 500, color: "var(--color-text-secondary)" }}>
              ({data?.totalElements ?? 0})
            </span>
            {!canManage && (
              <span className="badge" style={{ background: "#f3f4f6", color: "#6b7280", marginLeft: 4 }}>
                Lecture seule
              </span>
            )}
          </div>

          {canManage && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setModalState({ open: true, editing: null })}
            >
              <Plus size={12} />
              Nouveau
            </button>
          )}
        </div>

        <div className="card-body">
          <div className="filters-bar">
            <div className="input-with-icon" style={{ flex: 1, minWidth: 200 }}>
              <span className="icon"><Search size={13} /></span>
              <input
                type="text"
                className="input"
                style={{ width: "100%" }}
                value={matriculeFilter}
                onChange={(e) => { setMatriculeFilter(e.target.value); setPage(0); }}
                placeholder="Rechercher par matricule…"
              />
            </div>

            <select
              className="select"
              aria-label="Filtrer par statut"
              value={statusFilter}
              onChange={(e) => {
                const v = e.target.value;
                if (v === SignalementStatus.ACTIF || v === SignalementStatus.CLOS) {
                  setStatusFilter(v);
                } else {
                  setStatusFilter("ALL");
                }
                setPage(0);
              }}
            >
              <option value="ALL">Tous les statuts</option>
              <option value={SignalementStatus.ACTIF}>Actifs</option>
              <option value={SignalementStatus.CLOS}>Clos</option>
            </select>
          </div>

          {actionError && <div className="msg msg-error">{actionError}</div>}
          {isError && (
            <div className="msg msg-error">
              Impossible de charger les véhicules recherchés. Réessayez dans un instant.
            </div>
          )}

          {isLoading ? (
            <div style={{ textAlign: "center", padding: "32px 0", color: "var(--color-text-secondary)", fontSize: 13 }}>
              Chargement…
            </div>
          ) : items.length === 0 ? (
            <div style={{ textAlign: "center", padding: "32px 0", color: "var(--color-text-secondary)", fontSize: 13 }}>
              Aucun signalement ne correspond aux critères.
            </div>
          ) : (
            <>
              <div className="overflow-x">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Matricule</th>
                      <th>Statut</th>
                      <th>Véhicule</th>
                      <th>Couleur / Cat.</th>
                      <th>Motif</th>
                      <th>Créé le</th>
                      {canManage && <th style={{ textAlign: "right" }}>Actions</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((sig) => (
                      <tr key={sig.id}>
                        <td>
                          <span className="plate-text">{sig.matricule}</span>
                        </td>
                        <td>
                          <span className={SIG_BADGE[sig.statut] ?? "badge badge-clos"}>
                            {SIGNALEMENT_STATUS_LABELS[sig.statut]}
                          </span>
                        </td>
                        <td>
                          {[sig.marque, sig.modele].filter(Boolean).join(" ") || "—"}
                        </td>
                        <td style={{ color: "var(--color-text-secondary)" }}>
                          {[sig.couleur, sig.categorie].filter(Boolean).join(" / ") || "—"}
                        </td>
                        <td
                          style={{
                            maxWidth: 200,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            color: "var(--color-text-secondary)",
                          }}
                          title={sig.motif}
                        >
                          {sig.motif}
                        </td>
                        <td style={{ whiteSpace: "nowrap", color: "var(--color-text-secondary)" }}>
                          {formatDateTime(sig.createdAt)}
                        </td>
                        {canManage && (
                          <td style={{ textAlign: "right" }}>
                            {sig.statut === SignalementStatus.ACTIF ? (
                              <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                                <button
                                  type="button"
                                  className="btn btn-default btn-sm"
                                  onClick={() => setModalState({ open: true, editing: sig })}
                                >
                                  <Pencil size={11} />
                                  Modifier
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  style={{ background: "#fef2f2", color: "#991b1b", border: "1px solid #fecaca" }}
                                  disabled={closeMutation.isPending}
                                  onClick={() => closeMutation.mutate(sig.id)}
                                >
                                  <Archive size={11} />
                                  Clôturer
                                </button>
                              </div>
                            ) : (
                              <span style={{ color: "var(--color-text-muted)", fontSize: 12 }}>Clos</span>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {data && data.totalPages > 1 && (
                <div className="pagination">
                  <span>Page {data.page + 1} / {data.totalPages}</span>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-default btn-sm"
                      disabled={data.first}
                      onClick={() => setPage((p) => Math.max(0, p - 1))}
                    >
                      <ChevronLeft size={12} />
                      Précédent
                    </button>
                    <button
                      type="button"
                      className="btn btn-default btn-sm"
                      disabled={data.last}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Suivant
                      <ChevronRight size={12} />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {modalState.open && (
        <SignalementFormModal
          initialSignalement={modalState.editing}
          onSaved={invalidateRelated}
          onClose={() => setModalState({ open: false, editing: null })}
        />
      )}
    </>
  );
}
