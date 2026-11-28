import type { Metadata } from "next";
import { SchemesPage } from "@/components/distributor/Schemes";

export const metadata: Metadata = { title: "Schemes & pools" };

export default function DistributorSchemes() {
  return <SchemesPage />;
}
