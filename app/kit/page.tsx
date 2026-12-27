import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { KitLab } from "./KitLab";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "UI kit · Recall",
  robots: { index: false, follow: false },
};

export default function KitPage() {
  if (process.env.LOCAL_KIT !== "1") notFound();
  return <KitLab />;
}
