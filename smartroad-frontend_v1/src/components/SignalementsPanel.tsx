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
import { PlateDisplay } from "./PlateDisplay";
import { closeSignalement, fetchSignalements } from "../api/signalements";
import { useAuth } from "../auth/AuthContext";
import { SmartRoadRole } from "../auth/roles";
import { extractApiErrorMessage, formatDateTime } from "../lib/formatters";
import {
  SIGNALEMENT_STATUS_LABELS,
  SIGNALEMENT_STATUS_STYLES,
} from "../lib/labels";
import {
  SignalementStatus,
  type PageResponse,
  type SignalementResponse,
} from "../types/domain";
import { SignalementFormModal } from "./SignalementFormModal";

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

  const { data, isLoading, isError } = useQuery<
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
        extractApiErrorMessage(err, "Impossible de clôturer le signalement.")
      );
    },
  });

  const items = data?.content ?? [];

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <FileWarning className="h-4 w-4 text-rose-700" />
          <h2 className="text-sm font-semibold text-slate-800">
            Signalements véhicules ({data?.totalElements ?? 0})
          </h2>
          {!canManage && (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
              Lecture seule
            </span>
          )}
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => setModalState({ open: true, editing: null })}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Nouveau signalement
          </button>
        )}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3 text-xs">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={matriculeFilter}
            onChange={(event) => {
              setMatriculeFilter(event.target.value);
              setPage(0);
            }}
            placeholder="Rechercher par matricule..."
            className="w-full rounded-lg border border-slate-300 py-1.5 pr-3 pl-8 text-slate-900 focus:border-slate-500 focus:outline-none"
          />
        </div>

        <select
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
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-700 focus:border-slate-500 focus:outline-none"
        >
          <option value="ALL">Tous les statuts</option>
          <option value={SignalementStatus.ACTIF}>Actifs</option>
          <option value={SignalementStatus.CLOS}>Clos</option>
        </select>
      </div>

      {actionError && (
        <p className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {actionError}
        </p>
      )}

      {isError && (
        <p className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          Impossible de charger les signalements (
          <code>GET /api/v1/signalements</code>).
        </p>
      )}

      {isLoading ? (
        <p className="py-6 text-center text-sm text-slate-500">
          Chargement des signalements...
        </p>
      ) : items.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">
          Aucun signalement ne correspond aux critères.
        </p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Matricule</th>
                  <th className="py-2 pr-3 font-medium">Statut</th>
                  <th className="py-2 pr-3 font-medium">Véhicule</th>
                  <th className="py-2 pr-3 font-medium">Couleur / Cat.</th>
                  <th className="py-2 pr-3 font-medium">Motif</th>
                  <th className="py-2 pr-3 font-medium">Créé le</th>
                  {canManage && (
                    <th className="py-2 text-right font-medium">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((sig) => (
                  <tr key={sig.id} className="text-slate-700">
                    <td className="py-2.5 pr-3">
                      <PlateDisplay value={sig.matricule} />
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${SIGNALEMENT_STATUS_STYLES[sig.statut]}`}
                      >
                        {SIGNALEMENT_STATUS_LABELS[sig.statut]}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3">
                      {[sig.marque, sig.modele].filter(Boolean).join(" ") ||
                        "—"}
                    </td>
                    <td className="py-2.5 pr-3">
                      {[sig.couleur, sig.categorie]
                        .filter(Boolean)
                        .join(" / ") || "—"}
                    </td>
                    <td className="max-w-xs truncate py-2.5 pr-3" title={sig.motif}>
                      {sig.motif}
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap text-slate-500">
                      {formatDateTime(sig.createdAt)}
                    </td>
                    {canManage && (
                      <td className="py-2.5 text-right">
                        {sig.statut === SignalementStatus.ACTIF ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setModalState({ open: true, editing: sig })
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Pencil className="h-3 w-3" />
                              Modifier
                            </button>
                            <button
                              type="button"
                              disabled={closeMutation.isPending}
                              onClick={() => closeMutation.mutate(sig.id)}
                              className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-2 py-1 text-xs font-medium text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                            >
                              <Archive className="h-3 w-3" />
                              Clôturer
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-400">Clos</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data && data.totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-600">
              <span>
                Page {data.page + 1} sur {data.totalPages}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={data.first}
                  onClick={() => setPage((current) => Math.max(0, current - 1))}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Précédent
                </button>
                <button
                  type="button"
                  disabled={data.last}
                  onClick={() => setPage((current) => current + 1)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-40"
                >
                  Suivant
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {modalState.open && (
        <SignalementFormModal
          initialSignalement={modalState.editing}
          onSaved={invalidateRelated}
          onClose={() => setModalState({ open: false, editing: null })}
        />
      )}
    </section>
  );
}
