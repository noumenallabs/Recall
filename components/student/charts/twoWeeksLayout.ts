export type TwoWeeksBandLabels = {
  title: "Two weeks" | "This week";
  meta: "done, then due" | "coming up";
  showDoneBandLabel: boolean;
  showComingUpBandLabel: boolean;
};

/**
 * Determines card header copy and in-SVG band labels for the TwoWeeks chart.
 * When past activity is absent, the card header already states "This week / coming up",
 * so the in-SVG "COMING UP" band label is omitted to avoid repeating it.
 */
export function twoWeeksBandLabels(
  hasPast: boolean,
  hasFuture: boolean,
): TwoWeeksBandLabels {
  return {
    title: hasPast ? "Two weeks" : "This week",
    meta: hasPast ? "done, then due" : "coming up",
    showDoneBandLabel: hasPast,
    showComingUpBandLabel: hasPast && hasFuture,
  };
}
