// Real data (docs/API_CONTRACT.md → "Real data"): statements, sales entry, bill reader, test top-up.
import type { ForecastSummary, TxRef } from "./types";

export type ForecastBasis = "your_sales" | "estimate";

export interface SalesUpload {
  id: string;
  source: string; // paytm_csv | paytm_xlsx | paytm_pdf | sample_* | voice | manual
  filename: string | null;
  rows: number;
  rows_used: number;
  days: number;
  period_start: string | null;
  period_end: string | null;
  total_paise: number;
  summary: {
    format?: string;
    columns?: Record<string, string>;
    skipped?: Record<string, number>;
    avg_daily_paise?: number;
    best_day?: string;
  };
  created_at: string;
}

export interface SalesOverview {
  days: { day: string; amount_paise: number; txn_count: number }[];
  total_paise: number;
  avg_daily_paise: number;
  last7_avg_paise: number;
  basis: ForecastBasis;
  days_of_sales: number;
  days_needed: number;
  last_upload: SalesUpload | null;
  recent: SalesUpload[];
  is_demo_shop: boolean;
}

export interface UploadResult {
  upload: SalesUpload;
  forecasts: ForecastSummary[];
  basis: ForecastBasis;
  days_of_sales: number;
  avg_daily_paise: number;
}

export interface SalesEntryResult {
  day: string;
  amount_paise: number;
  basis: ForecastBasis;
  days_of_sales: number;
  days_needed: number;
  reply_hi: string;
  reply_en: string;
}

export interface BillLine {
  line: number;
  name: string;
  qty: number;
  unit: string | null;
  rate_paise: number | null;
  amount_paise: number | null;
  sku_id: string | null;
  sku_name: string | null;
  sku_emoji: string | null;
  category: string | null;
  match_score: number;
  qty_units: number;
  in_cases: boolean;
}

export interface BillSku {
  id: string;
  name: string;
  name_hi: string;
  emoji: string;
  category: string;
  case_size: number;
}

export interface Bill {
  id: string;
  status: "parsed" | "applied";
  created_at: string | null;
  supplier: string | null;
  bill_no: string | null;
  date: string | null;
  total_paise: number | null;
  items: BillLine[];
  applied: { at: string; units: Record<string, number> } | null;
  skus?: BillSku[];
}

export interface BillApplyResult {
  invoice: Bill;
  stock_added: { sku_id: string; name: string; emoji: string; units: number }[];
  category_mix: { category: string; label_en: string; label_hi: string; share: number }[];
}

export interface Topup {
  id: string;
  amount_paise: number;
  source: "test" | "paytm_staging";
  status: "pending" | "done" | "failed";
  order_id: string | null;
  created_at: string;
  label: string;
  label_hi: string;
  tx: TxRef | null;
}

export interface WalletOverview {
  balance_paise: number;
  daily_cap_paise: number;
  left_today_paise: number;
  topups: Topup[];
  paytm_checkout: boolean;
  paytm_mid: string | null;
  en: string;
  hi: string;
}

export interface TopupResult {
  topup: Topup;
  wallet: { balance_paise: number };
  left_today_paise: number;
  en: string;
  hi: string;
}
