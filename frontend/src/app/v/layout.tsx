import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Delivery proof",
  description: "Verify a Mohalla delivery voucher against Ethereum Sepolia: who shipped, who received, and the escrow release.",
};

export default function VoucherLayout({ children }: { children: React.ReactNode }) {
  return children;
}
