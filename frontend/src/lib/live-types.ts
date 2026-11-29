// Live mode & onboarding types (docs/API_CONTRACT.md → "Live mode & onboarding").
import type { Lang, Pool, Sku, Slab } from "./types";

export type ShopCategoryId = "kirana" | "pharmacy" | "chai" | "sweets" | "dairy" | "bakery";

export interface ShopCategory {
  id: ShopCategoryId;
  label_en: string;
  label_hi: string;
  emoji: string;
}

export interface ProductCategory {
  id: string;
  label_en: string;
  label_hi: string;
  emoji: string;
}

export interface OnboardingOptions {
  demo_mode: boolean;
  ops_allowed: boolean;
  min_pool_shops: number;
  shop_categories: ShopCategory[];
  product_categories: ProductCategory[];
  default_center: { lat: number; lng: number };
}

export interface GeoPlace {
  lat: number;
  lng: number;
  h3_r7: string;
  h3_r8: string;
  area_name: string | null;
  /** 6-digit PIN at this point, when OSM knows it */
  postcode?: string | null;
  source: "osm" | "none";
}

/** GET /geo/pincode/{pin}: where a PIN is and roughly how big */
export interface GeoPincode {
  pincode: string;
  lat: number;
  lng: number;
  radius_km: number;
  area_name: string | null;
  /** post-office localities, delivery offices first (India Post) */
  localities: string[];
  district: string | null;
  state: string | null;
  h3_r7: string;
  source: string;
}

export interface Cell {
  h3: string;
  center: { lat: number; lng: number };
  boundary: [number, number][];
  merchants: number;
}

export interface CatalogueSku extends Sku {
  name_hi: string;
}

export interface Scheme {
  id: string;
  sku: CatalogueSku;
  case_price_paise: number;
  slabs: Slab[];
  valid_from: string;
  valid_to: string;
  active: boolean;
  open_pool: { id: string; status: Pool["status"]; committed_cases: number; target_cases: number; deadline: string } | null;
  pools_started: number;
}

export interface SchemeReach {
  merchants: number;
  stocking: number;
  will_invite: number;
  min_pool_shops: number;
  can_start: boolean;
  reason: string | null;
}

export interface LiveDistributor {
  id: string;
  name: string;
  wallet_address: string;
  phone: string | null;
  coverage_h3: string[];
  categories: string[];
  pincodes: string[];
  is_simulated: boolean;
}

export interface DistributorProfile {
  distributor: LiveDistributor;
  coverage: Cell[];
}

export interface MerchantOnboardingBody {
  shop_name: string;
  owner_name: string;
  category: ShopCategoryId;
  lang: Lang;
  lat: number;
  lng: number;
  area_name?: string;
  pincode?: string;
  phone?: string;
  consent?: boolean;
}

export interface DistributorOnboardingBody {
  company_name: string;
  phone?: string;
  coverage_h3?: string[];
  center?: { lat: number; lng: number };
  radius_km?: number;
  /** PINs served; the server builds coverage from them when coverage_h3 is not sent */
  pincodes?: string[];
  categories?: string[];
  wallet_address?: string;
}

export interface SchemeBody {
  sku_id: string;
  case_price_paise?: number;
  slabs: Slab[];
  valid_from: string;
  valid_to: string;
}

export interface StartPoolBody {
  target_cases: number;
  deadline_hours: number;
  delivery_days?: number;
}
