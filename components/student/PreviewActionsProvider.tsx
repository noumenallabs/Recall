"use client";

import type { ReactNode } from "react";
import {
  StudentActionsProvider,
  type StudentActionsContextValue,
} from "./actions-context";
import { PREVIEW_INDEX, previewActions } from "./preview-actions";

const PREVIEW_VALUE: StudentActionsContextValue = {
  actions: previewActions,
  previewIndex: PREVIEW_INDEX,
};

export function PreviewActionsProvider({ children }: { children: ReactNode }) {
  return (
    <StudentActionsProvider value={PREVIEW_VALUE}>
      {children}
    </StudentActionsProvider>
  );
}
