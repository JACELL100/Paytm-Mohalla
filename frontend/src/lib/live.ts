"use client";

// Live mode & onboarding endpoints (docs/API_CONTRACT.md → "Live mode & onboarding").
import { apiRequest } from "./api";
import type { MeResponse, Pool } from "./types";
import type {
  CatalogueSku,
  Cell,
  DistributorOnboardingBody,
  DistributorProfile,
  GeoPincode,
  GeoPlace,
  MerchantOnboardingBody,
  OnboardingOptions,
  Scheme,
  SchemeBody,
  SchemeReach,
  StartPoolBody,
} from "./live-types";

type B = Record<string, unknown>;
const enc = encodeURIComponent;
const get = <T>(p: string) => apiRequest<T>("GET", p);
const post = <T>(p: string, b?: object) => apiRequest<T>("POST", p, (b ?? {}) as B);
const patch = <T>(p: string, b?: object) => apiRequest<T>("PATCH", p, (b ?? {}) as B);
const del = <T>(p: string) => apiRequest<T>("DELETE", p);

export const liveApi = {
  options: () => get<OnboardingOptions>("/onboarding/options"),
  reverse: (lat: number, lng: number) => get<GeoPlace>(`/geo/reverse?lat=${lat.toFixed(6)}&lng=${lng.toFixed(6)}`),
  cellsAround: (lat: number, lng: number, radius_km: number) =>
    get<Cell[]>(`/geo/cells?lat=${lat.toFixed(6)}&lng=${lng.toFixed(6)}&radius_km=${radius_km}`),
  cells: (ids: string[]) => get<Cell[]>(`/geo/cells?cells=${ids.map(enc).join(",")}`),
  pincode: (pin: string) => get<GeoPincode>(`/geo/pincode/${enc(pin)}`),
  cellsForPincodes: (pins: string[]) => get<Cell[]>(`/geo/cells?pincodes=${pins.map(enc).join(",")}`),
  onboardMerchant: (b: MerchantOnboardingBody) => post<MeResponse>("/onboarding/merchant", b),
  onboardDistributor: (b: DistributorOnboardingBody) => post<MeResponse>("/onboarding/distributor", b),

  dProfile: () => get<DistributorProfile>("/d/profile"),
  patchDProfile: (b: Partial<DistributorOnboardingBody>) => patch<DistributorProfile>("/d/profile", b),
  catalogue: () => get<CatalogueSku[]>("/d/catalogue"),
  schemes: () => get<Scheme[]>("/d/schemes"),
  createScheme: (b: SchemeBody) => post<Scheme>("/d/schemes", b),
  updateScheme: (id: string, b: Partial<SchemeBody>) => patch<Scheme>(`/d/schemes/${enc(id)}`, b),
  deleteScheme: (id: string) => del<{ ok: true }>(`/d/schemes/${enc(id)}`),
  reach: (id: string) => get<SchemeReach>(`/d/schemes/${enc(id)}/reach`),
  startPool: (id: string, b: StartPoolBody) => post<{ pool: Pool; invited: number }>(`/d/schemes/${enc(id)}/start-pool`, b),

  runPoolEngine: () => post<{ created: Pool[] }>("/ops/run-pool-engine"),
};
