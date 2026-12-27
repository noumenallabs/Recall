"use client";

import { useState } from "react";
import { Button } from "./Button";
import { Chip } from "./Chip";
import { ConfidenceStrip } from "./ConfidenceStrip";
import type { Confidence } from "./ConfidenceStrip";
import { Sheet } from "./Sheet";
import { useToast } from "./Toast";

/** Stateful demos for the kit gallery. Rendered inside a ToastProvider. */
export function KitInteractive() {
  const toast = useToast();
  const [chips, setChips] = useState({
    gastro: true,
    renal: false,
    cardio: true,
  });
  const [confidence, setConfidence] = useState<Confidence | null>("unsure");
  const [sheetOpen, setSheetOpen] = useState(false);

  return (
    <div className="kit-stack">
      <div className="kit-row" role="group" aria-label="Topic filter">
        <Chip
          selected={chips.gastro}
          onClick={() => setChips((c) => ({ ...c, gastro: !c.gastro }))}
        >
          Gastro
        </Chip>
        <Chip
          selected={chips.renal}
          onClick={() => setChips((c) => ({ ...c, renal: !c.renal }))}
        >
          Renal
        </Chip>
        <Chip
          selected={chips.cardio}
          onClick={() => setChips((c) => ({ ...c, cardio: !c.cardio }))}
        >
          Cardio
        </Chip>
      </div>

      <ConfidenceStrip
        label="How sure were you?"
        value={confidence}
        onChange={setConfidence}
      />

      <div className="kit-row">
        <Button
          variant="secondary"
          onClick={() => setSheetOpen(true)}
          aria-haspopup="dialog"
        >
          Open sheet
        </Button>
        <Button variant="secondary" onClick={() => toast("Answer saved")}>
          Show toast
        </Button>
      </div>

      <Sheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Why this was wrong"
      >
        <p className="ui-small">
          Read the rationale, then decide whether the concept is clear.
        </p>
        <div className="kit-row" style={{ marginTop: 16 }}>
          <Button
            onClick={() => {
              setSheetOpen(false);
              toast("Saved to your traps");
            }}
          >
            Save to traps
          </Button>
          <Button variant="ghost" onClick={() => setSheetOpen(false)}>
            Close
          </Button>
        </div>
      </Sheet>
    </div>
  );
}
