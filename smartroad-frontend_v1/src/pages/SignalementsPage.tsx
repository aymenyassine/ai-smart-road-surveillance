/**
 * Signalements — liste, recherche, création, modification, clôture.
 * Formulaire dans un slide-over latéral.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Search, Archive, Pencil, X, ChevronLeft, ChevronRight } from "lucide-react";
import { closeSignalement, fetchSignalements, createSignalement, updateSignalement } from "../api/signalements";
import { uploadSignalementPhoto } from "../api/media";
import { useAuth } from "../auth/AuthContext";
import { SmartRoadRole } from "../auth/roles";
import { extractApiErrorMessage, formatDateTime } from "../lib/formatters";
import { SIGNALEMENT_STATUS_LABELS } from "../lib/labels";
import { SignalementStatus, type PageResponse, type SignalementResponse, type SignalementCreateRequest } from "../types/domain";
import { PlateDisplay } from "../components/PlateDisplay";
import { StatusBadge } from "../components/ui/StatusBadge";

const PAGE_SIZE = 15;
type StatusFilter = SignalementStatus | "ALL";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

function toNullTrimmed(v: string): string | null {
  const t = v.trim();
  return t.length > 0 ? t : null;
}

// ── Slide-over formulaire ────────────────────────────────────
function SignalementSlideOver({
  open, initial, onSaved, onClose,
}: {
  open: boolean;
  initial: SignalementResponse | null;
  onSaved: () => void;
  onClose: () => void;
}) {
  const isEditing = initial !== null;
  const [matricule, setMatricule] = useState(initial?.matricule ?? "");
  const [marque,    setMarque]    = useState(initial?.marque    ?? "");
  const [modele,    setModele]    = useState(initial?.modele    ?? "");
  const [couleur,   setCouleur]   = useState(initial?.couleur   ?? "");
  const [categorie, setCategorie] = useState(initial?.categorie ?? "");
  const [motif,     setMotif]     = useState(initial?.motif     ?? "");
  const [existingKey, setExistingKey] = useState<string | null>(initial?.photoRefKey ?? null);
  const [file,      setFile]      = useState<File | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async (base: Omit<SignalementCreateRequest, "photoRefKey">) => {
      let photoKey = existingKey;
      if (file) { const up = await uploadSignalementPhoto(file); photoKey = up.objectKey; }
      const payload: SignalementCreateRequest = { ...base, photoRefKey: photoKey };
      if (initial) return updateSignalement(initial.id, payload);
      return createSignalement(payload);
    },
    onSuccess: () => { setFormError(null); onSaved(); onClose(); },
    onError: (err: unknown) => setFormError(extractApiErrorMessage(err, "Erreur lors de l'enregistrement.")),
  });

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0] ?? null;
    if (!f) return;
    if (!ALLOWED_MIME.has(f.type)) { setFormError("Format non supporté (JPEG, PNG, WEBP)."); e.target.value = ""; return; }
    if (f.size > MAX_IMAGE_BYTES)  { setFormError("Image trop grande (max 5 Mo)."); e.target.value = ""; return; }
    setFormError(null);
    setFile(f);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const plate = matricule.trim();
    const reason = motif.trim();
    if (!plate)  { setFormError("Le matricule est obligatoire."); return; }
    if (!reason) { setFormError("Le motif est obligatoire."); return; }
    setFormError(null);
    mutation.mutate({ matricule: plate, marque: toNullTrimmed(marque), modele: toNullTrimmed(modele), couleur: toNullTrimmed(couleur), categorie: toNullTrimmed(categorie), motif: reason });
  }

  const fieldStyle: React.CSSProperties = { display: "grid", gap: 5, fontSize: 11, fontWeight: 600, color: "var(--text-secondary)" };
  const inputStyle: React.CSSProperties = { padding: "8px 10px", border: "1px solid var(--border)", borderRadius: "var(--radius)", fontSize: 13, color: "var(--text)", background: "var(--surface)" };

  return (
    <>
      {open && (
        <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 50, background: "rgba(21,37,26,.35)", backdropFilter: "blur(2px)" }} />
      )}
      <aside style={{
        position: "fixed", top: 0, right: 0, bottom: 0,
        width: "min(460px, 95vw)",
        zIndex: 60,
        background: "var(--surface)",
        borderLeft: "1px solid var(--border)",
        boxShadow: "-8px 0 32px rgba(0,0,0,.12)",
        transform: open ? "translateX(0)" : "translateX(100%)",
        transition: "transform .22s ease",
        display: "flex", flexDirection: "column",
        overflowY: "auto",
      }}>
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 18px", borderBottom: "1px solid var(--border)", position: "sticky", top: 0, background: "var(--surface)", zIndex: 1 }}>
          <span style={{ fontSize: 14, fontWeight: 650, color: "var(--text)" }}>
            {isEditing ? `Modifier le signalement #${initial.id}` : "Nouveau signalement"}
          </span>
          <button onClick={onClose} className="sr-menu-button" aria-label="Fermer"><X size={18} strokeWidth={1.8} /></button>
        </div>

        {/* Formulaire */}
        <form onSubmit={submit} style={{ padding: 18, display: "grid", gap: 14, flex: 1 }}>
          {formError && <p className="inline-error">{formError}</p>}

          <label style={fieldStyle}>
            Matricule *
            <input required maxLength={64} style={{ ...inputStyle, fontFamily: "monospace", fontWeight: 700 }}
              value={matricule} onChange={e => setMatricule(e.target.value)} placeholder="Ex. 48021|ب|6" />
          </label>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <label style={fieldStyle}>Marque<input maxLength={64} style={inputStyle} value={marque} onChange={e => setMarque(e.target.value)} placeholder="Dacia" /></label>
            <label style={fieldStyle}>Modèle<input maxLength={64} style={inputStyle} value={modele} onChange={e => setModele(e.target.value)} placeholder="Logan" /></label>
            <label style={fieldStyle}>Couleur<input maxLength={32} style={inputStyle} value={couleur} onChange={e => setCouleur(e.target.value)} placeholder="BLANC" /></label>
            <label style={fieldStyle}>Catégorie<input maxLength={32} style={inputStyle} value={categorie} onChange={e => setCategorie(e.target.value)} placeholder="VOITURE" /></label>
          </div>

          <label style={fieldStyle}>
            Motif *
            <textarea required maxLength={2000} rows={3}
              style={{ ...inputStyle, resize: "vertical", lineHeight: 1.5 }}
              value={motif} onChange={e => setMotif(e.target.value)}
              placeholder="Ex. Véhicule déclaré volé le…" />
          </label>

          <label style={fieldStyle}>
            Photo de référence (JPEG/PNG/WEBP, 5 Mo max)
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFile} style={{ fontSize: 12 }} />
          </label>
          {!file && existingKey && (
            <div style={{ fontSize: 11, color: "var(--text-muted)", display: "flex", justifyContent: "space-between" }}>
              <span>Photo actuelle : <code>{existingKey}</code></span>
              <button type="button" style={{ fontSize: 11, color: "var(--danger)", background: "none", border: "none", cursor: "pointer" }} onClick={() => setExistingKey(null)}>Retirer</button>
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, paddingTop: 4, borderTop: "1px solid var(--border)" }}>
            <button type="button" className="button secondary" onClick={onClose}>Annuler</button>
            <button type="submit" className="button primary" disabled={mutation.isPending}>
              {mutation.isPending ? "Enregistrement…" : isEditing ? "Enregistrer" : "Créer"}
            </button>
          </div>
        </form>
      </aside>
    </>
  );
}

// ═══════════════════════════════════════════════════════════
export function SignalementsPage() {
  const qc = useQueryClient();
  const { hasRole } = useAuth();
  const canManage = hasRole(SmartRoadRole.ADMIN) || hasRole(SmartRoadRole.REPORT_MANAGER);

  const [matriculeFilter, setMatriculeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [page, setPage] = useState(0);
  const [actionError, setActionError] = useState<string | null>(null);
  const [slideOver, setSlideOver] = useState<{ open: boolean; editing: SignalementResponse | null }>({ open: false, editing: null });

  const trimmed = matriculeFilter.trim();

  const { data, isLoading, isError } = useQuery<PageResponse<SignalementResponse>>({
    queryKey: ["signalements", statusFilter, trimmed, page],
    queryFn: () => fetchSignalements({
      statut: statusFilter === "ALL" ? undefined : statusFilter,
      matricule: trimmed.length > 0 ? trimmed : undefined,
      page, size: PAGE_SIZE,
    }),
  });

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["signalements"] });
    void qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
  };

  const closeMutation = useMutation({
    mutationFn: (id: number) => closeSignalement(id),
    onSuccess: () => { setActionError(null); invalidate(); },
    onError: (err: unknown) => setActionError(extractApiErrorMessage(err, "Impossible de clôturer.")),
  });

  const items = data?.content ?? [];

  return (
    <>
      {/* En-tête */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 16, marginBottom: 20, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: ".1em", textTransform: "uppercase", color: "var(--text-muted)", marginBottom: 5 }}>
            {hasRole(SmartRoadRole.ADMIN) ? "Administration" : "Gestionnaire"} · Registre
          </div>
          <h1 style={{ margin: 0, fontSize: "clamp(22px,2.5vw,32px)", fontWeight: 750, letterSpacing: "-.045em", color: "var(--text)", lineHeight: 1.1 }}>
            Signalements
          </h1>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-secondary)" }}>
            {data?.totalElements ?? 0} signalement(s) · {data?.content.filter(s => s.statut === SignalementStatus.ACTIF).length ?? 0} actif(s)
          </p>
        </div>
        {canManage && (
          <button className="button primary" onClick={() => setSlideOver({ open: true, editing: null })}>
            <Plus size={15} /> Nouveau signalement
          </button>
        )}
      </div>

      {/* Filtres */}
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 16, flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: 1, minWidth: 200 }}>
          <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)", pointerEvents: "none" }} />
          <input
            type="text"
            value={matriculeFilter}
            onChange={e => { setMatriculeFilter(e.target.value); setPage(0); }}
            placeholder="Rechercher par matricule…"
            style={{ width: "100%", padding: "8px 10px 8px 32px", border: "1px solid var(--border)", borderRadius: "var(--radius)", fontSize: 13, color: "var(--text)", background: "var(--surface)" }}
          />
        </div>
        <select
          value={statusFilter}
          onChange={e => { setStatusFilter(e.target.value as StatusFilter); setPage(0); }}
          style={{ padding: "8px 10px", border: "1px solid var(--border)", borderRadius: "var(--radius)", fontSize: 13, color: "var(--text)", background: "var(--surface)" }}
        >
          <option value="ALL">Tous les statuts</option>
          <option value={SignalementStatus.ACTIF}>Actifs</option>
          <option value={SignalementStatus.CLOS}>Clos</option>
        </select>
      </div>

      {/* Erreurs */}
      {actionError && <p className="inline-error">{actionError}</p>}
      {isError && <p className="inline-error">Impossible de charger les signalements (<code>GET /api/v1/signalements</code>).</p>}

      {/* Tableau */}
      <div className="panel">
        {isLoading ? (
          <p style={{ textAlign: "center", padding: "32px 0", color: "var(--text-muted)", fontSize: 13 }}>Chargement…</p>
        ) : items.length === 0 ? (
          <p style={{ textAlign: "center", padding: "40px 0", color: "var(--text-muted)", fontSize: 13 }}>
            Aucun signalement ne correspond aux critères.
          </p>
        ) : (
          <div className="table-scroll">
            <table>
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
                {items.map(sig => (
                  <tr key={sig.id}>
                    <td><PlateDisplay value={sig.matricule} /></td>
                    <td>
                      <StatusBadge tone={sig.statut === SignalementStatus.ACTIF ? "warning" : "neutral"}>
                        {SIGNALEMENT_STATUS_LABELS[sig.statut]}
                      </StatusBadge>
                    </td>
                    <td>{[sig.marque, sig.modele].filter(Boolean).join(" ") || "—"}</td>
                    <td style={{ color: "var(--text-secondary)" }}>{[sig.couleur, sig.categorie].filter(Boolean).join(" / ") || "—"}</td>
                    <td style={{ maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", color: "var(--text-secondary)" }} title={sig.motif}>{sig.motif}</td>
                    <td style={{ color: "var(--text-muted)", whiteSpace: "nowrap" }}>{formatDateTime(sig.createdAt)}</td>
                    {canManage && (
                      <td style={{ textAlign: "right" }}>
                        {sig.statut === SignalementStatus.ACTIF ? (
                          <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                            <button className="button secondary" style={{ padding: "4px 10px", fontSize: 11 }}
                              onClick={() => setSlideOver({ open: true, editing: sig })}>
                              <Pencil size={12} /> Modifier
                            </button>
                            <button
                              style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "4px 10px", fontSize: 11, fontWeight: 600, background: "#fef2f2", border: "1px solid #fecaca", borderRadius: "var(--radius)", color: "#991b1b", cursor: "pointer" }}
                              disabled={closeMutation.isPending}
                              onClick={() => closeMutation.mutate(sig.id)}
                            >
                              <Archive size={12} /> Clôturer
                            </button>
                          </div>
                        ) : (
                          <span style={{ color: "var(--text-muted)", fontSize: 12 }}>Clos</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {data && data.totalPages > 1 && (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 16px", borderTop: "1px solid var(--border)", fontSize: 12, color: "var(--text-secondary)" }}>
            <span>Page {data.page + 1} / {data.totalPages}</span>
            <div style={{ display: "flex", gap: 6 }}>
              <button className="button secondary" style={{ padding: "4px 10px", fontSize: 11 }} disabled={data.first} onClick={() => setPage(p => Math.max(0, p - 1))}>
                <ChevronLeft size={12} /> Précédent
              </button>
              <button className="button secondary" style={{ padding: "4px 10px", fontSize: 11 }} disabled={data.last} onClick={() => setPage(p => p + 1)}>
                Suivant <ChevronRight size={12} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Slide-over formulaire */}
      <SignalementSlideOver
        open={slideOver.open}
        initial={slideOver.editing}
        onSaved={invalidate}
        onClose={() => setSlideOver({ open: false, editing: null })}
      />
    </>
  );
}
