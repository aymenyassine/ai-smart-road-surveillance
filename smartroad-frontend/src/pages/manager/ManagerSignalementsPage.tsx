import { SignalementsPanel } from "../../components/SignalementsPanel";

export function ManagerSignalementsPage() {
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div className="min-w-0 space-y-1">
          <p className="type-eyebrow text-muted-foreground">
            GESTIONNAIRE · REGISTRE
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground text-balance">
            Signalements
          </h1>
          <p className="text-sm text-muted-foreground text-pretty">
            Consultez, modifiez et clôturez les véhicules fictifs suivis par le système.
          </p>
        </div>
      </header>
      <SignalementsPanel />
    </div>
  );
}
