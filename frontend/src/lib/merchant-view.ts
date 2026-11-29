"use client";

import { useSyncExternalStore } from "react";

/**
 * How the merchant area (/m) is shown on a wide screen:
 *   "desktop": a normal website dashboard (the default)
 *   "phone":   the app inside a phone mockup (handy for demos / projector)
 * Below the md breakpoint (real phones) the app is always the full-screen mobile layout and the toggle is hidden.
 */
export type MerchantView = "desktop" | "phone";

const KEY = "mohalla.m.view";
const DESKTOP_QUERY = "(min-width: 768px)";
const listeners = new Set<() => void>();

function readPref(): MerchantView {
  try {
    return window.localStorage.getItem(KEY) === "phone" ? "phone" : "desktop";
  } catch {
    return "desktop";
  }
}

export function setMerchantView(v: MerchantView) {
  try {
    window.localStorage.setItem(KEY, v);
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

function subscribePref(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => e.key === KEY && cb();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

function subscribeWide(cb: () => void) {
  const mq = window.matchMedia(DESKTOP_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

/** The saved preference ("desktop" unless the user picked the phone mockup). */
export function useMerchantViewPref(): MerchantView {
  return useSyncExternalStore(subscribePref, readPref, () => "desktop");
}

/** True on md+ screens (where the desktop/phone toggle applies). */
export function useWideScreen(): boolean {
  return useSyncExternalStore(subscribeWide, () => window.matchMedia(DESKTOP_QUERY).matches, () => true);
}

/**
 * The layout pages should render for: "desktop" only when the screen is wide AND the user hasn't picked the
 * phone mockup; otherwise "phone" (the existing 390px mobile layout).
 */
export function useMerchantLayout(): MerchantView {
  const pref = useMerchantViewPref();
  const wide = useWideScreen();
  return wide && pref === "desktop" ? "desktop" : "phone";
}
