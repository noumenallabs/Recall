"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { ConceptEntry } from "../../lib/concept-search";
import { realActions, type StudentActions } from "./actions";

export type StudentActionsContextValue = {
  actions: StudentActions;
  previewIndex: ConceptEntry[] | null;
};

const DEFAULT_VALUE: StudentActionsContextValue = {
  actions: realActions,
  previewIndex: null,
};

const StudentActionsContext =
  createContext<StudentActionsContextValue>(DEFAULT_VALUE);

export function StudentActionsProvider({
  value,
  children,
}: {
  value: StudentActionsContextValue;
  children: ReactNode;
}) {
  return (
    <StudentActionsContext.Provider value={value}>
      {children}
    </StudentActionsContext.Provider>
  );
}

export function useStudentActions(): StudentActionsContextValue {
  return useContext(StudentActionsContext);
}
