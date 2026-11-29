import type { Metadata } from "next";
import { SupplyWatchPage } from "@/components/distributor/SupplyWatch";

export const metadata: Metadata = { title: "Supply watch" };

export default function DistributorSupply() {
  return <SupplyWatchPage />;
}
