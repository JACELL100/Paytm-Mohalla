"use client";

// Printable delivery slip (A5) for a voucher, generated in the browser. jspdf + qrcode load on demand.
import type { Voucher } from "./delivery";

const NAVY: [number, number, number] = [0, 46, 110];
const INK: [number, number, number] = [11, 18, 32];
const INK2: [number, number, number] = [74, 84, 104];
const INK3: [number, number, number] = [135, 144, 162];
const BRAND: [number, number, number] = [10, 107, 214];
const LINE: [number, number, number] = [226, 230, 236];

const rs = (paise: number) => "Rs. " + Math.round(paise / 100).toLocaleString("en-IN");
const ist = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) + " IST";

export async function buildDeliverySlip(v: Voucher) {
  const [{ jsPDF }, QRCode] = await Promise.all([import("jspdf"), import("qrcode")]);
  const doc = new jsPDF({ unit: "mm", format: "a5", orientation: "portrait", compress: true });
  const W = doc.internal.pageSize.getWidth();
  const M = 13;
  doc.setProperties({ title: `Mohalla delivery voucher ${v.voucher_hash.slice(0, 10)}`, subject: "Tamper-proof delivery QR (Sepolia)", creator: "Mohalla" });

  /* header band + logo */
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, W, 24, "F");
  const lx = M, ly = 6.5, s = 11 / 32;
  doc.setFillColor(...BRAND);
  doc.roundedRect(lx, ly, 11, 11, 3, 3, "F");
  doc.setDrawColor(255, 255, 255);
  doc.setLineCap("round");
  doc.setLineJoin("round");
  doc.setLineWidth(0.8);
  const pts: [number, number][] = [[8.5, 21.5], [8.5, 13.2], [12.6, 9.6], [16, 12.6], [19.4, 9.6], [23.5, 13.2], [23.5, 21.5]];
  for (let i = 1; i < pts.length; i++) doc.line(lx + pts[i - 1][0] * s, ly + pts[i - 1][1] * s, lx + pts[i][0] * s, ly + pts[i][1] * s);
  doc.setFillColor(255, 255, 255);
  doc.circle(lx + 12.6 * s, ly + 16.6 * s, 1.35 * s, "F");
  doc.circle(lx + 19.4 * s, ly + 16.6 * s, 1.35 * s, "F");
  doc.setLineWidth(0.5);
  doc.line(lx + 7 * s, ly + 24.8 * s, lx + 25 * s, ly + 24.8 * s);
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text("Mohalla", lx + 14, ly + 6.2);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(190, 214, 245);
  doc.text("Delivery voucher  ·  anchored on Ethereum Sepolia", lx + 14, ly + 10.3);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text(`${v.cases} ${v.cases === 1 ? "CASE" : "CASES"}`, W - M, ly + 6.2, { align: "right" });

  /* item + shop */
  let y = 34;
  doc.setTextColor(...INK);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(v.pool.sku.name, M, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(...INK2);
  y += 5.5;
  doc.text(`${v.cases} ${v.cases === 1 ? "case" : "cases"}${v.pool.sku.case_size ? ` of ${v.pool.sku.case_size}` : ""}  ·  ${rs(v.amount_paise)} held in escrow`, M, y);

  /* QR */
  const qrSize = 68;
  const qx = (W - qrSize) / 2;
  y += 6;
  doc.setDrawColor(...LINE);
  doc.setLineWidth(0.3);
  doc.roundedRect(qx - 4, y, qrSize + 8, qrSize + 8, 4, 4, "S");
  const png = await QRCode.toDataURL(v.qr_url, { errorCorrectionLevel: "M", margin: 1, width: 900, color: { dark: "#04122b", light: "#ffffff" } });
  doc.addImage(png, "PNG", qx, y + 4, qrSize, qrSize);
  y += qrSize + 13;
  doc.setFontSize(8.5);
  doc.setTextColor(...INK2);
  doc.text("Shopkeeper: scan in Mohalla > Scan.  Anyone: scan with a phone camera to verify.", W / 2, y, { align: "center" });

  /* details table */
  y += 7;
  const rows: [string, string][] = [
    ["Pool", `${v.pool.sku.name}${v.pool.area_name ? `  ·  ${v.pool.area_name}` : ""}`],
    ["Ship to (shop)", v.identity?.shop_name || v.merchant.name],
    ["Distributor", v.distributor.name],
    ["Cases", String(v.cases)],
    ["Valid until", ist(v.expires_at)],
  ];
  doc.setFontSize(9);
  for (const [k, val] of rows) {
    doc.setTextColor(...INK3);
    doc.setFont("helvetica", "normal");
    doc.text(k, M, y);
    doc.setTextColor(...INK);
    doc.setFont("helvetica", "bold");
    doc.text(doc.splitTextToSize(val, W - M * 2 - 34)[0] ?? "", M + 34, y);
    y += 5.2;
  }

  /* hashes */
  y += 1.5;
  doc.setDrawColor(...LINE);
  doc.line(M, y, W - M, y);
  y += 5;
  const mono = (label: string, value: string, url?: string | null) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...INK3);
    doc.text(label, M, y);
    y += 3.8;
    doc.setFont("courier", "normal");
    doc.setFontSize(7.6);
    doc.setTextColor(...(url ? BRAND : INK));
    if (url) doc.textWithLink(value, M, y, { url });
    else doc.text(value, M, y);
    y += 5;
  };
  mono("Voucher hash", v.voucher_hash);
  if (v.issue_tx?.tx_hash) mono("Issue transaction (Sepolia)", v.issue_tx.tx_hash, v.issue_tx.explorer_url);
  if (v.chain?.contract_address) mono("Contract", v.chain.contract_address, v.chain.contract_url);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...BRAND);
  const link = v.issue_tx?.explorer_url ?? v.chain?.contract_url ?? v.qr_url;
  doc.textWithLink(v.issue_tx?.explorer_url ? "View on Sepolia Etherscan" : "Verify this voucher", M, y, { url: link });
  const open = "Open verification page";
  doc.textWithLink(open, W - M - doc.getTextWidth(open), y, { url: v.qr_url });

  /* footer */
  doc.setFontSize(7);
  doc.setTextColor(...INK3);
  doc.text("One-time voucher. Altering any field changes the hash and fails verification on-chain.", W / 2, doc.internal.pageSize.getHeight() - 8, { align: "center" });
  return doc;
}

export async function downloadDeliverySlip(v: Voucher) {
  const doc = await buildDeliverySlip(v);
  doc.save(`mohalla-delivery-${v.voucher_hash.slice(2, 10)}.pdf`);
}
