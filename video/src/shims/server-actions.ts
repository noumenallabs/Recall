// Stand-in for Recall's server actions: they answer from the video's sample backend.
export * from "../data/backend";

export async function upgradeGuestEmail() {
  return { step: "email" as const };
}
