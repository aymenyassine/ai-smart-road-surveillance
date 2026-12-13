/**
 * PlateDisplay
 * Affiche une plaque marocaine au format "XXXXX|lettre|6"
 * en garantissant l'ordre LTR même quand la lettre centrale est arabe.
 *
 * Sans ce composant, le navigateur inverse l'ordre des champs
 * à cause de l'algorithme Unicode bidirectionnel (bidi).
 */
export function PlateDisplay({
  value,
  className = "",
}: {
  value: string | null;
  className?: string;
}) {
  if (!value) return <span className={className}>—</span>;

  // Format attendu : "86325|ه|6"
  const parts = value.split("|");

  if (parts.length !== 3) {
    // Format inconnu — affichage brut avec isolation bidi
    return (
      <span
        className={className}
        style={{
          fontFamily: '"Segoe UI", Arial, "Noto Sans Arabic", sans-serif',
          fontWeight: 700,
          direction: "ltr",
          unicodeBidi: "isolate",
          display: "inline-block",
        }}
      >
        {value}
      </span>
    );
  }

  const [serial, letter, region] = parts;

  return (
    <span
      className={className}
      style={{
        fontFamily: '"Segoe UI", Arial, "Noto Sans Arabic", sans-serif',
        fontWeight: 700,
        display: "inline-flex",
        alignItems: "center",
        gap: "1px",
        direction: "ltr",
      }}
    >
      {/* Chaque partie est isolée — le navigateur ne peut pas réordonner */}
      <bdi style={{ unicodeBidi: "isolate", direction: "ltr" }}>{serial}</bdi>
      <span style={{ color: "inherit", opacity: 0.5 }}>|</span>
      <bdi style={{ unicodeBidi: "isolate" }}>{letter}</bdi>
      <span style={{ color: "inherit", opacity: 0.5 }}>|</span>
      <bdi style={{ unicodeBidi: "isolate", direction: "ltr" }}>{region}</bdi>
    </span>
  );
}
