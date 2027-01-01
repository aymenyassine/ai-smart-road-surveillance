/**
 * PlateDisplay
 * Affiche une plaque marocaine au format "XXXXX|lettre|6"
 * en garantissant l'ordre LTR même quand la lettre centrale est arabe.
 */

const plateFont: React.CSSProperties = {
  fontFamily: '"Segoe UI", Arial, "Noto Sans Arabic", sans-serif',
  fontWeight: 700,
};

const ltrIsolate: React.CSSProperties = {
  display: "inline-block",
  direction: "ltr",
  unicodeBidi: "isolate",
};

const neutralIsolate: React.CSSProperties = {
  display: "inline-block",
  unicodeBidi: "isolate",
};

export function PlateDisplay({
  value,
  className = "",
}: {
  value: string | null;
  className?: string;
}) {
  if (!value) {
    return <span className={className} style={plateFont}>—</span>;
  }

  const parts = value.split("|");

  if (parts.length !== 3) {
    return (
      <span
        className={className}
        style={{ ...plateFont, ...ltrIsolate }}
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
        ...plateFont,
        display: "inline-flex",
        alignItems: "center",
        direction: "ltr",
        gap: "1px",
      }}
    >
      <span style={ltrIsolate}>{serial}</span>
      <span style={{ opacity: 0.5 }}>|</span>
      <span style={neutralIsolate}>{letter}</span>
      <span style={{ opacity: 0.5 }}>|</span>
      <span style={ltrIsolate}>{region}</span>
    </span>
  );
}
