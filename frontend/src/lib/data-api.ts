"use client";

// Real data endpoints (docs/API_CONTRACT.md → "Real data"). Mocks: src/lib/mock/data.ts.
import { ApiError, apiRequest } from "./api";
import { getToken } from "./auth";
import { API_URL, mocksEnabled } from "./config";
import type {
  Bill,
  BillApplyResult,
  SalesEntryResult,
  SalesOverview,
  TopupResult,
  UploadResult,
  WalletOverview,
} from "./data-types";

const enc = encodeURIComponent;
const get = <T>(p: string) => apiRequest<T>("GET", p);
type Body = Parameters<typeof apiRequest>[2];
const post = <T>(p: string, b?: object | FormData) =>
  apiRequest<T>("POST", p, (b instanceof FormData ? b : (b ?? {})) as Body);
const put = <T>(p: string, b: object) => apiRequest<T>("PUT", p, b as Record<string, unknown>);

/** Raw download (sample statements are files, not JSON). */
async function getBlob(path: string): Promise<Blob> {
  if (mocksEnabled()) {
    const { mockSampleCsv } = await import("./mock/data");
    return new Blob([mockSampleCsv()], { type: "text/csv" });
  }
  const token = await getToken();
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: "no-store" });
  } catch {
    throw new ApiError(0, "Can't reach the Mohalla server. Check your connection.");
  }
  if (!res.ok) throw new ApiError(res.status, res.statusText || "Download failed");
  return res.blob();
}

export const dataApi = {
  sales: (days = 60) => get<SalesOverview>(`/m/sales?days=${days}`),
  uploadStatement: (file: File | Blob, filename: string, sample = false) => {
    const fd = new FormData();
    fd.append("file", file, filename);
    return post<UploadResult>(`/m/sales/upload${sample ? "?sample=true" : ""}`, fd);
  },
  salesEntry: (amount_paise: number, day: "today" | "yesterday" | string = "today") =>
    post<SalesEntryResult>("/m/sales/entry", { amount_paise: Math.round(amount_paise), day }),
  sampleStatement: (format: "csv" | "xlsx" = "csv") => getBlob(`/m/sales/sample?format=${format}`),

  scanBill: (image: File | Blob) => {
    const fd = new FormData();
    fd.append("image", image, (image as File).name || "bill.jpg");
    return post<Bill>("/invoices", fd);
  },
  bill: (id: string) => get<Bill>(`/invoices/${enc(id)}`),
  bills: () => get<Bill[]>("/invoices"),
  applyBill: (id: string, items?: { line: number; sku_id: string | null; qty_units: number; name?: string }[]) =>
    post<BillApplyResult>(`/invoices/${enc(id)}/apply`, items ? { items } : {}),

  wallet: () => get<WalletOverview>("/m/wallet"),
  topup: (amount_paise: number) => post<TopupResult>("/m/wallet/topup", { amount_paise: Math.round(amount_paise) }),
  paytmInitiate: (amount_paise: number) =>
    post<{ order_id: string; txn_token: string; mid: string; amount: string; show_payment_page_url: string }>(
      "/m/wallet/paytm/initiate",
      { amount_paise: Math.round(amount_paise) },
    ),
  linkPaytm: (mid: string) => put<{ mid: string; merchant_id: string }>("/m/paytm-link", { mid }),
};

/** Save a Blob as a file (sample statement download). */
export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
