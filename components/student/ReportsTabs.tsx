"use client";

import { useState, type ReactNode } from "react";
import { SegmentedTabs } from "../ui/SegmentedTabs";

export type ReportsTab = "questions" | "app";

export function ReportsTabs({
  questionCount,
  appCount,
  initialTab = "questions",
  questionsPanel,
  appPanel,
}: {
  questionCount: number;
  appCount: number;
  initialTab?: ReportsTab;
  questionsPanel: ReactNode;
  appPanel: ReactNode;
}) {
  const [tab, setTab] = useState<ReportsTab>(initialTab);

  return (
    <div className="student-section">
      <SegmentedTabs
        mode="tablist"
        label="Report type"
        value={tab}
        onChange={setTab}
        items={[
          {
            id: "questions",
            label: "Question reports",
            count: questionCount,
            tabId: "reports-tab-questions",
            controls: "reports-panel-questions",
          },
          {
            id: "app",
            label: "App reports",
            count: appCount,
            tabId: "reports-tab-app",
            controls: "reports-panel-app",
          },
        ]}
      />

      {tab === "questions" ? (
        <div
          id="reports-panel-questions"
          role="tabpanel"
          aria-labelledby="reports-tab-questions"
          className="student-section"
        >
          {questionsPanel}
        </div>
      ) : (
        <div
          id="reports-panel-app"
          role="tabpanel"
          aria-labelledby="reports-tab-app"
          className="student-section"
        >
          {appPanel}
        </div>
      )}
    </div>
  );
}
