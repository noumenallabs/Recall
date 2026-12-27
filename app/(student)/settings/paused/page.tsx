import type { Metadata } from "next";
import { requireStudent, suspendedItems } from "../../../../lib/traps";
import { AppBar } from "../../../../components/ui/AppBar";
import { SuspendedItemsList } from "../../../../components/student/SuspendedItemsList";

export const metadata: Metadata = { title: "Paused cards" };
export const dynamic = "force-dynamic";

export default async function PausedCardsPage() {
  await requireStudent();
  const items = (await suspendedItems()) ?? [];

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="student-main rd-settings-page"
    >
      <div className="student-stack">
        <AppBar
          as="p"
          title=""
          backHref="/settings"
          backLabel="Settings"
          className="rd-settings-subbar"
        />
        <header className="student-section">
          <h1 className="rd-h1">Paused cards</h1>
          <p className="ui-small student-muted">
            Paused cards stay out of your daily practice, review queues, and
            study cards until you resume them.
          </p>
        </header>
        <SuspendedItemsList initialItems={items} />
      </div>
    </main>
  );
}
