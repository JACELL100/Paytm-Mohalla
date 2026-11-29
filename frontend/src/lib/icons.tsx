import {
  Bath,
  Bean,
  Candy,
  Coffee,
  Cookie,
  Croissant,
  CupSoda,
  Droplet,
  Flame,
  Milk,
  Nut,
  Package,
  Pill,
  Store,
  Wheat,
  type LucideIcon,
} from "lucide-react";
import { createElement } from "react";
import { cn } from "./format";

/*
 * No emojis anywhere in the UI. The API still sends `emoji` fields (SKUs, categories, festivals); never render
 * them. Use these icons for products and shop types, and stripEmoji() for any free text that comes from the API.
 */

const PRODUCT: Record<string, LucideIcon> = {
  cold_drinks: CupSoda,
  snacks: Cookie,
  staples: Wheat,
  oil_ghee: Droplet,
  dairy: Milk,
  bakery: Croissant,
  sweets: Candy,
  dry_fruits: Nut,
  tea_coffee: Coffee,
  personal_care: Bath,
  pooja: Flame,
  til_gud: Bean,
};

const SHOP: Record<string, LucideIcon> = {
  kirana: Store,
  pharmacy: Pill,
  chai: Coffee,
  sweets: Candy,
  dairy: Milk,
  bakery: Croissant,
};

export const productIcon = (category?: string | null): LucideIcon => PRODUCT[category ?? ""] ?? Package;
export const shopIcon = (type?: string | null): LucideIcon => SHOP[type ?? ""] ?? Store;

/** A product (SKU category) icon in a soft rounded tile. Size the tile with className (default size-11). */
export function ProductGlyph({ category, className, iconClassName }: { category?: string | null; className?: string; iconClassName?: string }) {
  return (
    <span className={cn("grid size-11 shrink-0 place-items-center rounded-2xl bg-surface-2 text-brand-ink", className)} aria-hidden>
      {createElement(productIcon(category), { className: cn("size-[45%]", iconClassName), strokeWidth: 1.75 })}
    </span>
  );
}

const EMOJI_RE = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}\u{20E3}]/gu;

/** Remove emojis from API text (festival names, nudges, Soundbox lines…) and tidy the spaces left behind. */
export function stripEmoji(s: string | null | undefined): string {
  return (s ?? "").replace(EMOJI_RE, "").replace(/\s{2,}/g, " ").trim();
}
