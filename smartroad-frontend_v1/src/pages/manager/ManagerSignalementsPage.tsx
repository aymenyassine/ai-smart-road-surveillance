import { SignalementsPanel } from "../../components/SignalementsPanel";

export function ManagerSignalementsPage() {
  return (
    <>
      <header className="page-heading">
        <div>
          <span className="eyebrow">GESTIONNAIRE · REGISTRE</span>
          <h1>Signalements</h1>
          <p>Consultez, modifiez et clôturez les véhicules fictifs suivis par le système.</p>
        </div>
      </header>
      <SignalementsPanel />
    </>
  );
}
