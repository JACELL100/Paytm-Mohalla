"use client";

import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState } from "react";
import { Archive, CalendarRange, CheckCircle2, Clock, MapPinned, Minus, Pencil, Plus, Rocket, Search, Store, Tag, Trash2, Users } from "lucide-react";
import { RoleGate } from "@/components/RoleGate";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Sheet";
import { Badge, Segmented, Skeleton } from "@/components/ui/primitives";
import { spring } from "@/components/ui/motion";
import { Toaster, toast } from "@/components/ui/Toaster";
import { errorMessage } from "@/lib/api";
import { liveApi } from "@/lib/live";
import { useDemoNow } from "@/lib/clock";
import { cn, fmtDemoTime, inr, mmss, pct } from "@/lib/format";
import { useLang } from "@/lib/i18n";
import { ProductGlyph, stripEmoji } from "@/lib/icons";
import { invalidate, useQuery } from "@/lib/query";
import type { CatalogueSku, DistributorProfile, Scheme, SchemeReach } from "@/lib/live-types";
import type { Lang, Pool, Slab } from "@/lib/types";
import { DashSkeleton, Header } from "./DistributorDashboard";

const dayIso = (ms: number) => new Date(ms + 5.5 * 3600000).toISOString().slice(0, 10);
const fmtDate = (d: string) => new Date(`${d}T00:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

/** Item name in the site language (catalogue items carry a Hindi name). */
const skuName = (s: { name: string; name_hi?: string }, lang: Lang) => stripEmoji(lang === "hi" && s.name_hi ? s.name_hi : s.name);

type StatusKey = "active" | "scheduled" | "archived";
function statusOf(s: Scheme, today: string): { key: StatusKey; tone: "ok" | "neutral" | "brand" } {
  if (s.active) return { key: "active", tone: "ok" };
  if (s.valid_from > today) return { key: "scheduled", tone: "brand" };
  return { key: "archived", tone: "neutral" };
}
const STATUS_LABEL: Record<StatusKey, [string, string]> = {
  active: ["Active", "चालू"],
  scheduled: ["Scheduled", "तय"],
  archived: ["Archived", "संग्रहित"],
};

/** Small field label used across the modals. */
function FieldLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("block text-[12.5px] font-medium tracking-[-0.005em] text-ink-3", className)}>{children}</span>;
}

const fieldCls = "rounded-[14px] bg-surface-2 shadow-[inset_0_0_0_1px_var(--line)] transition-shadow focus-within:shadow-[inset_0_0_0_1px_var(--brand),0_0_0_4px_var(--brand-soft)]";

function Schemes() {
  const { tx } = useLang();
  const now = useDemoNow();
  const [mounted] = useState(() => Date.now());
  const today = dayIso(now || mounted);
  const schemes = useQuery<Scheme[]>("d:schemes", liveApi.schemes, { interval: 4000 });
  const profile = useQuery<DistributorProfile>("d:profile", liveApi.dProfile, { staleMs: 30000 });
  const [editing, setEditing] = useState<Scheme | "new" | null>(null);
  const [starting, setStarting] = useState<Scheme | null>(null);

  const list = schemes.data ?? [];
  const active = list.filter((s) => s.active || s.valid_from > today);
  const archived = list.filter((s) => !s.active && s.valid_from <= today);
  const cover = profile.data?.coverage ?? [];
  const pincodes = profile.data?.distributor.pincodes ?? [];
  const shops = cover.reduce((a, c) => a + c.merchants, 0);

  const archive = async (s: Scheme) => {
    try {
      await liveApi.deleteScheme(s.id);
      toast(s.pools_started ? tx("Scheme archived", "स्कीम संग्रहित") : tx("Scheme deleted", "स्कीम हटाई गई"), { tone: "success" });
      void invalidate("d:schemes");
    } catch (e) {
      toast(tx("Couldn't remove the scheme", "स्कीम हटा नहीं सके"), { body: errorMessage(e), tone: "error" });
    }
  };

  return (
    <main className="mx-auto max-w-[1240px] px-4 pb-24 pt-10 sm:px-6 sm:pt-12">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="eyebrow">{tx("Distributor", "डिस्ट्रीब्यूटर")}</p>
          <h1 className="display mt-1 text-[34px] text-ink sm:text-[40px]">{tx("Schemes and pools", "स्कीम और पूल")}</h1>
          <p className="mt-2.5 max-w-2xl text-[15px] leading-relaxed text-ink-2">
            {tx(
              "Publish a slab scheme, then start a pool. Mohalla invites the shops in your coverage, money goes into escrow as they join, and the order is yours when it fills.",
              "स्लैब स्कीम बनाएं, फिर पूल शुरू करें। Mohalla आपके इलाके की दुकानों को बुलाता है, जुड़ते ही पैसा escrow में जाता है, और पूल भरते ही ऑर्डर आपका।",
            )}
          </p>
        </div>
        <Button size="lg" onClick={() => setEditing("new")}>
          <Plus className="size-4" /> {tx("New scheme", "नई स्कीम")}
        </Button>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...spring, delay: 0.05 }}
        className="surface-card mt-8 grid gap-5 p-5 sm:grid-cols-[auto_auto_1fr] sm:items-center sm:gap-10 sm:px-6"
      >
        <div className="flex items-center gap-3.5">
          <span className="grid size-10 place-items-center rounded-full bg-surface-2 text-ink-2">
            <MapPinned className="size-[18px]" />
          </span>
          <div>
            <p className="eyebrow">{tx("Your coverage", "आपका इलाका")}</p>
            {profile.data ? (
              <>
                <p className="tabular text-[17px] font-semibold tracking-[-0.02em] text-ink">
                  {pincodes.length > 0
                    ? `${pincodes.length} ${pincodes.length === 1 ? tx("pincode", "पिनकोड") : tx("pincodes", "पिनकोड")} · ${cover.length} ${cover.length === 1 ? tx("cell", "सेल") : tx("cells", "सेल")}`
                    : `${cover.length} ${cover.length === 1 ? tx("neighbourhood cell", "मोहल्ला सेल") : tx("neighbourhood cells", "मोहल्ला सेल")}`}
                </p>
                {pincodes.length > 0 && (
                  <p className="mt-0.5 max-w-[320px] truncate text-[12.5px] text-ink-2 tabular" title={pincodes.join(", ")}>
                    {pincodes.join(" · ")}
                  </p>
                )}
              </>
            ) : (
              <Skeleton className="mt-1 h-5 w-40" />
            )}
          </div>
        </div>
        <div className="flex items-center gap-3.5">
          <span className="grid size-10 place-items-center rounded-full bg-surface-2 text-ink-2">
            <Store className="size-[18px]" />
          </span>
          <div>
            <p className="eyebrow">{tx("Mohalla shops inside", "अंदर की Mohalla दुकानें")}</p>
            {profile.data ? <p className="tabular text-[17px] font-semibold tracking-[-0.02em] text-ink">{shops}</p> : <Skeleton className="mt-1 h-5 w-12" />}
          </div>
        </div>
        <p className="text-[13px] leading-relaxed text-ink-3 sm:border-l sm:border-line sm:pl-8">
          {profile.data && shops === 0
            ? tx(
                "No shops have signed up inside your coverage yet. Pools need real shops, so share the sign-up link with the shops you supply.",
                "आपके इलाके में अभी कोई दुकान नहीं जुड़ी। पूल के लिए असली दुकानें चाहिए, इसलिए अपनी दुकानों को साइन-अप लिंक भेजें।",
              )
            : tx("Shop names stay private to you as the supplier. Shops only ever see pool totals.", "दुकानों के नाम सिर्फ आपको दिखते हैं। दुकानें सिर्फ पूल का कुल देखती हैं।")}
        </p>
      </motion.div>

      <section className="mt-12" aria-labelledby="schemes-h">
        <div className="mb-3.5 flex items-end justify-between px-1">
          <h2 id="schemes-h" className="text-[17px] font-semibold tracking-[-0.02em] text-ink">
            {tx("Your schemes", "आपकी स्कीमें")}
          </h2>
          {schemes.data && (
            <span className="tabular text-[12.5px] text-ink-3">
              {active.length} {tx("live", "चालू")}
            </span>
          )}
        </div>
        {!schemes.data ? (
          <div className="grid gap-3 md:grid-cols-2">
            <Skeleton className="h-[220px] rounded-[22px]" />
            <Skeleton className="h-[220px] rounded-[22px]" />
          </div>
        ) : active.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={spring}
            className="flex flex-col items-center rounded-[22px] border border-dashed border-line-strong bg-surface/60 px-6 py-16 text-center"
          >
            <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-ink-2">
              <Tag className="size-5" />
            </span>
            <p className="mt-4 text-[16px] font-semibold tracking-[-0.015em] text-ink">{tx("No live schemes yet", "अभी कोई चालू स्कीम नहीं")}</p>
            <p className="mt-1.5 max-w-md text-[13.5px] leading-relaxed text-ink-2">
              {tx(
                "A scheme is an item with discount slabs, for example Cola 2L at 3% off for 20 cases and 6% off for 40. Create one, then start a pool from it.",
                "स्कीम यानी एक आइटम और उसके छूट स्लैब, जैसे Cola 2L पर 20 केस पर 3% और 40 पर 6% छूट। स्कीम बनाएं, फिर उससे पूल शुरू करें।",
              )}
            </p>
            <Button className="mt-6" onClick={() => setEditing("new")}>
              <Plus className="size-4" /> {tx("Create your first scheme", "पहली स्कीम बनाएं")}
            </Button>
          </motion.div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {active.map((s, i) => (
              <SchemeCard key={s.id} s={s} i={i} now={now} today={today} onStart={() => setStarting(s)} onEdit={() => setEditing(s)} onArchive={() => archive(s)} />
            ))}
          </div>
        )}
      </section>

      {archived.length > 0 && (
        <section className="mt-12" aria-labelledby="archived-h">
          <h2 id="archived-h" className="mb-3.5 px-1 text-[17px] font-semibold tracking-[-0.02em] text-ink">
            {tx("Past schemes", "पुरानी स्कीमें")}
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            {archived.map((s, i) => (
              <SchemeCard key={s.id} s={s} i={i} now={now} today={today} onStart={() => setStarting(s)} onEdit={() => setEditing(s)} onArchive={() => archive(s)} />
            ))}
          </div>
        </section>
      )}

      <SchemeEditor scheme={editing} today={today} onClose={() => setEditing(null)} />
      <StartPoolModal scheme={starting} onClose={() => setStarting(null)} />
    </main>
  );
}

function SchemeCard({
  s,
  i,
  now,
  today,
  onStart,
  onEdit,
  onArchive,
}: {
  s: Scheme;
  i: number;
  now: number;
  today: string;
  onStart: () => void;
  onEdit: () => void;
  onArchive: () => void;
}) {
  const { lang, tx } = useLang();
  const st = statusOf(s, today);
  const op = s.open_pool;
  const left = op && now ? new Date(op.deadline).getTime() - now : 0;
  const frac = op ? Math.min(1, op.committed_cases / Math.max(1, op.target_cases)) : 0;
  const top = s.slabs.reduce((a, x) => Math.max(a, x.disc_bps), 0);
  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...spring, delay: i * 0.05 }}
      className={cn("surface-card flex flex-col p-5 sm:p-6", st.key === "archived" && "opacity-70")}
    >
      <div className="flex items-start gap-4">
        <ProductGlyph category={s.sku.category} className="size-12 rounded-[14px]" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-[16.5px] font-semibold tracking-[-0.02em] text-ink">{skuName(s.sku, lang)}</h3>
            <Badge tone={st.tone} dot={st.key === "active"}>
              {tx(...STATUS_LABEL[st.key])}
            </Badge>
          </div>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-ink-2">
            <span className="tabular">
              {inr(s.case_price_paise)} / {tx("case of", "केस,")} {s.sku.case_size}
            </span>
            <span className="text-ink-3/60">·</span>
            <span className="inline-flex items-center gap-1">
              <CalendarRange className="size-3.5 text-ink-3" /> {fmtDate(s.valid_from)} – {fmtDate(s.valid_to)}
            </span>
          </p>
        </div>
        <span className="tabular shrink-0 rounded-full bg-ok-soft px-2.5 py-1 text-[12.5px] font-semibold text-ok">
          {tx("up to", "अधिकतम")} −{pct(top)}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {s.slabs.map((x) => (
          <span key={x.min_cases} className="inline-flex h-7 items-center gap-1.5 rounded-full bg-surface-2 px-3 text-[12.5px] text-ink-2">
            <b className="tabular font-semibold text-ink">{x.min_cases}</b> {tx("cases", "केस")} <span className="text-ink-3">→</span>{" "}
            <b className="tabular font-semibold text-ok">−{pct(x.disc_bps)}</b>
          </span>
        ))}
      </div>

      {op ? (
        <div className="surface-inset mt-4 p-3.5">
          <div className="flex items-center justify-between text-[13px]">
            <span className="inline-flex items-center gap-2 font-medium text-ink">
              <span className="relative flex size-1.5">
                <span className="absolute inset-0 animate-ping rounded-full bg-brand opacity-50 [animation-duration:2s]" />
                <span className="relative size-1.5 rounded-full bg-brand" />
              </span>
              {tx("Pool open", "पूल खुला है")}
            </span>
            <span className="tabular inline-flex items-center gap-1 text-ink-2">
              <Clock className="size-3.5 text-ink-3" />{" "}
              {now ? (left > 3600000 ? `${Math.floor(left / 3600000)}h ${Math.floor((left % 3600000) / 60000)}m` : mmss(left)) : "--:--"}
            </span>
          </div>
          <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-surface-3">
            <motion.div className="h-full rounded-full bg-brand" initial={false} animate={{ width: `${frac * 100}%` }} transition={{ type: "spring", stiffness: 120, damping: 24 }} />
          </div>
          <p className="tabular mt-2 text-[12.5px] text-ink-2">
            {op.committed_cases} / {op.target_cases} {tx("cases committed", "केस जुड़े")}
          </p>
        </div>
      ) : (
        <p className="mt-4 text-[12.5px] text-ink-3">
          {s.pools_started
            ? `${s.pools_started} ${s.pools_started === 1 ? tx("pool", "पूल") : tx("pools", "पूल")} ${tx("started so far", "अब तक शुरू हुए")}`
            : tx("No pool started yet", "अभी कोई पूल शुरू नहीं हुआ")}
        </p>
      )}

      <div className="mt-auto flex items-center gap-2 pt-5">
        <Button size="sm" variant="primary" onClick={onStart} disabled={!s.active || !!op}>
          <Rocket className="size-3.5" /> {tx("Start a pool", "पूल शुरू करें")}
        </Button>
        <Button size="sm" variant="outline" onClick={onEdit}>
          <Pencil className="size-3.5" /> {tx("Edit", "बदलें")}
        </Button>
        {st.key !== "archived" && (
          <Button
            size="sm"
            variant="ghost"
            onClick={onArchive}
            disabled={!!op}
            className="ml-auto"
            aria-label={s.pools_started ? tx("Archive scheme", "स्कीम संग्रहित करें") : tx("Delete scheme", "स्कीम हटाएं")}
          >
            {s.pools_started ? <Archive className="size-3.5" /> : <Trash2 className="size-3.5" />}{" "}
            {s.pools_started ? tx("Archive", "संग्रहित") : tx("Delete", "हटाएं")}
          </Button>
        )}
      </div>
    </motion.article>
  );
}

/* ------------------------------------------------------------------ editor */

interface SlabRow {
  min: string;
  pct: string;
}

function SchemeEditor({ scheme, today, onClose }: { scheme: Scheme | "new" | null; today: string; onClose: () => void }) {
  const { tx } = useLang();
  return (
    <Modal open={!!scheme} onClose={onClose} label={tx("Scheme editor", "स्कीम एडिटर")} className="max-w-2xl sm:p-7">
      {scheme && <EditorBody key={scheme === "new" ? "new" : scheme.id} scheme={scheme === "new" ? null : scheme} today={today} onClose={onClose} />}
    </Modal>
  );
}

function EditorBody({ scheme, today, onClose }: { scheme: Scheme | null; today: string; onClose: () => void }) {
  const { lang, tx } = useLang();
  const cat = useQuery<CatalogueSku[]>("d:catalogue", liveApi.catalogue, { staleMs: 300000 });
  const [skuId, setSkuId] = useState<string | null>(scheme?.sku.id ?? null);
  const [q, setQ] = useState("");
  const [price, setPrice] = useState(scheme ? String(scheme.case_price_paise / 100) : "");
  const [rows, setRows] = useState<SlabRow[]>(
    scheme ? scheme.slabs.map((x) => ({ min: String(x.min_cases), pct: String(x.disc_bps / 100) })) : [{ min: "10", pct: "3" }, { min: "20", pct: "6" }],
  );
  const [from, setFrom] = useState(scheme?.valid_from ?? today);
  const [to, setTo] = useState(scheme?.valid_to ?? dayIso(Date.parse(`${today}T12:00:00+05:30`) + 30 * 86400000));
  const [saving, setSaving] = useState(false);

  const sku = cat.data?.find((s) => s.id === skuId) ?? (scheme?.sku.id === skuId ? scheme?.sku : undefined);
  const filtered = useMemo(() => {
    const k = q.trim().toLowerCase();
    return (cat.data ?? []).filter((s) => !k || s.name.toLowerCase().includes(k) || s.name_hi.includes(k) || s.category.includes(k));
  }, [cat.data, q]);

  const slabs: Slab[] = rows.map((r) => ({ min_cases: Math.floor(Number(r.min)), disc_bps: Math.round(Number(r.pct) * 100) }));
  const slabErr = slabs.some((x) => !(x.min_cases >= 1) || !(x.disc_bps >= 1 && x.disc_bps <= 3000))
    ? tx("Each slab needs at least 1 case and a discount between 0.01% and 30%.", "हर स्लैब में कम से कम 1 केस और 0.01% से 30% के बीच छूट होनी चाहिए।")
    : slabs.some((x, i) => i > 0 && x.min_cases <= slabs[i - 1].min_cases)
      ? tx("Each slab needs more cases than the one before.", "हर स्लैब में पिछले से ज़्यादा केस होने चाहिए।")
      : null;
  const priceP = Math.round(Number(price) * 100);
  const can = !!skuId && priceP > 0 && !slabErr && rows.length >= 1 && from && to && to >= from;

  const pick = (s: CatalogueSku) => {
    setSkuId(s.id);
    if (!scheme || !price) setPrice(String(s.base_case_price_paise / 100));
  };

  const save = async () => {
    if (!can) return;
    setSaving(true);
    const body = { sku_id: skuId!, case_price_paise: priceP, slabs, valid_from: from, valid_to: to };
    try {
      if (scheme) await liveApi.updateScheme(scheme.id, body);
      else await liveApi.createScheme(body);
      toast(scheme ? tx("Scheme updated", "स्कीम अपडेट हुई") : tx("Scheme published", "स्कीम प्रकाशित हुई"), {
        body: `${sku ? skuName(sku, lang) : tx("Item", "आइटम")} · ${slabs.length} ${slabs.length === 1 ? tx("slab", "स्लैब") : tx("slabs", "स्लैब")}`,
        tone: "success",
      });
      void invalidate("d:schemes");
      onClose();
    } catch (e) {
      setSaving(false);
      toast(tx("Couldn't save the scheme", "स्कीम सेव नहीं हुई"), { body: errorMessage(e), tone: "error" });
    }
  };

  return (
    <div>
      <h2 className="title-tight pr-10 text-[22px] text-ink">{scheme ? tx("Edit scheme", "स्कीम बदलें") : tx("New scheme", "नई स्कीम")}</h2>
      <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">
        {tx("Pick an item, set your case price and the discount slabs shops unlock together.", "आइटम चुनें, केस का दाम और वो छूट स्लैब तय करें जो दुकानें मिलकर खोलती हैं।")}
      </p>

      <FieldLabel className="mt-6">{tx("Item", "आइटम")}</FieldLabel>
      {sku ? (
        <div className="surface-inset mt-2 flex items-center gap-3 p-3">
          <ProductGlyph category={sku.category} className="size-11 rounded-[12px] bg-surface" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold tracking-[-0.01em] text-ink">{skuName(sku, lang)}</p>
            <p className="tabular text-[12.5px] text-ink-3">
              {tx("Case of", "केस में")} {sku.case_size} · {tx("catalogue", "कैटलॉग")} {inr(sku.base_case_price_paise)}
            </p>
          </div>
          <Button size="sm" variant="ghost" onClick={() => setSkuId(null)}>
            {tx("Change", "बदलें")}
          </Button>
        </div>
      ) : (
        <>
          <label className={cn("mt-2 flex h-11 items-center gap-3 px-4", fieldCls)}>
            <Search className="size-4 text-ink-3" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={tx("Search the catalogue", "कैटलॉग में खोजें")}
              className="h-full w-full bg-transparent text-[14.5px] text-ink outline-none placeholder:text-ink-3"
              aria-label={tx("Search the catalogue", "कैटलॉग में खोजें")}
            />
          </label>
          <div className="no-scrollbar mt-2 grid max-h-[232px] grid-cols-2 gap-2 overflow-y-auto p-0.5 sm:grid-cols-3">
            {cat.loading && Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-[60px]" />)}
            {filtered.map((s) => (
              <button
                key={s.id}
                onClick={() => pick(s)}
                className="press flex items-center gap-2.5 rounded-[14px] bg-surface p-2.5 text-left hairline hover:bg-surface-2/60 hover:shadow-[inset_0_0_0_1px_var(--line-strong)]"
              >
                <ProductGlyph category={s.category} className="size-9 rounded-[10px]" />
                <span className="min-w-0">
                  <span className="block truncate text-[13.5px] font-medium tracking-[-0.01em] text-ink">{skuName(s, lang)}</span>
                  <span className="tabular block truncate text-[11.5px] text-ink-3">
                    {inr(s.base_case_price_paise)} · ×{s.case_size}
                  </span>
                </span>
              </button>
            ))}
            {cat.data && filtered.length === 0 && (
              <p className="col-span-full py-6 text-center text-[13px] text-ink-3">
                {tx("Nothing matches", "कुछ नहीं मिला:")} “{q}”.
              </p>
            )}
          </div>
        </>
      )}

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <label className="block">
          <FieldLabel>{tx("Your case price", "आपका केस दाम")}</FieldLabel>
          <span className={cn("mt-2 flex h-11 items-center gap-2 px-4", fieldCls)}>
            <span className="text-ink-3">₹</span>
            <input
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ""))}
              className="tabular h-full w-full bg-transparent text-[15px] text-ink outline-none"
              aria-label={tx("Case price in rupees", "केस का दाम रुपये में")}
            />
          </span>
        </label>
        <DateField label={tx("Valid from", "कब से")} value={from} onChange={setFrom} />
        <DateField label={tx("Valid to", "कब तक")} value={to} onChange={setTo} min={from} />
      </div>

      <div className="mt-6 flex items-center justify-between">
        <FieldLabel>{tx("Discount slabs", "छूट स्लैब")}</FieldLabel>
        <Button
          size="sm"
          variant="ghost"
          disabled={rows.length >= 4}
          onClick={() => setRows((r) => [...r, { min: String((Number(r.at(-1)?.min) || 0) + 10), pct: String((Number(r.at(-1)?.pct) || 0) + 2) }])}
        >
          <Plus className="size-3.5" /> {tx("Add slab", "स्लैब जोड़ें")}
        </Button>
      </div>
      <div className="mt-2 space-y-2">
        <AnimatePresence initial={false}>
          {rows.map((r, i) => (
            <motion.div
              key={i}
              layout
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="flex items-center gap-2"
            >
              <span className="tabular w-6 text-center text-[12px] font-semibold text-ink-3">{i + 1}</span>
              <label className={cn("flex h-11 flex-1 items-center gap-2 px-3.5", fieldCls)}>
                <input
                  inputMode="numeric"
                  value={r.min}
                  onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, min: e.target.value.replace(/\D/g, "") } : x)))}
                  className="tabular w-full bg-transparent text-[15px] text-ink outline-none"
                  aria-label={`${tx("Slab", "स्लैब")} ${i + 1} ${tx("cases", "केस")}`}
                />
                <span className="text-[12.5px] text-ink-3">{tx("cases", "केस")}</span>
              </label>
              <label className={cn("flex h-11 flex-1 items-center gap-2 px-3.5", fieldCls)}>
                <span className="text-[12.5px] text-ink-3">−</span>
                <input
                  inputMode="decimal"
                  value={r.pct}
                  onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, pct: e.target.value.replace(/[^\d.]/g, "") } : x)))}
                  className="tabular w-full bg-transparent text-[15px] text-ink outline-none"
                  aria-label={`${tx("Slab", "स्लैब")} ${i + 1} ${tx("discount percent", "छूट प्रतिशत")}`}
                />
                <span className="text-[12.5px] text-ink-3">%</span>
              </label>
              <span className="tabular hidden w-24 text-right text-[12.5px] text-ink-2 sm:block">
                {priceP > 0 && Number(r.pct) > 0 ? inr(Math.round(priceP * (1 - Number(r.pct) / 100))) : "—"}
              </span>
              <button
                onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
                disabled={rows.length <= 1}
                aria-label={`${tx("Remove slab", "स्लैब हटाएं")} ${i + 1}`}
                className="press grid size-9 place-items-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-danger disabled:opacity-30"
              >
                <Minus className="size-4" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      {slabErr && <p className="mt-2 text-[12.5px] text-danger">{slabErr}</p>}

      <div className="mt-7 flex justify-end gap-2 border-t border-line pt-5">
        <Button variant="ghost" onClick={onClose}>
          {tx("Cancel", "रद्द करें")}
        </Button>
        <Button onClick={save} loading={saving} disabled={!can}>
          {scheme ? tx("Save changes", "बदलाव सेव करें") : tx("Publish scheme", "स्कीम प्रकाशित करें")}
        </Button>
      </div>
    </div>
  );
}

function DateField({ label, value, onChange, min }: { label: string; value: string; onChange: (v: string) => void; min?: string }) {
  return (
    <label className="block">
      <FieldLabel>{label}</FieldLabel>
      <input
        type="date"
        value={value}
        min={min}
        onChange={(e) => onChange(e.target.value)}
        className="tabular mt-2 h-11 w-full rounded-[14px] bg-surface-2 px-4 text-[14.5px] text-ink shadow-[inset_0_0_0_1px_var(--line)] outline-none transition-shadow focus:shadow-[inset_0_0_0_1px_var(--brand),0_0_0_4px_var(--brand-soft)] [color-scheme:light] dark:[color-scheme:dark]"
      />
    </label>
  );
}

/* ------------------------------------------------------------------ start a pool */

const PRESETS = [1, 2, 6, 24];

function StartPoolModal({ scheme, onClose }: { scheme: Scheme | null; onClose: () => void }) {
  const { tx } = useLang();
  return (
    <Modal open={!!scheme} onClose={onClose} label={tx("Start a pool", "पूल शुरू करें")} className="max-w-xl sm:p-7">
      {scheme && <StartBody key={scheme.id} scheme={scheme} onClose={onClose} />}
    </Modal>
  );
}

function StartBody({ scheme, onClose }: { scheme: Scheme; onClose: () => void }) {
  const { lang, tx } = useLang();
  const reach = useQuery<SchemeReach>(`d:reach:${scheme.id}`, () => liveApi.reach(scheme.id), { staleMs: 0 });
  const [target, setTarget] = useState<number>(scheme.slabs[0]?.min_cases ?? 0);
  const [hours, setHours] = useState<number>(2);
  const [custom, setCustom] = useState("");
  const [days, setDays] = useState(2);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<{ pool: Pool; invited: number } | null>(null);
  const r = reach.data;
  const h = custom ? Number(custom) : hours;
  const hoursOk = h >= 0.25 && h <= 72;
  const name = skuName(scheme.sku, lang);

  const start = async () => {
    setSaving(true);
    try {
      const res = await liveApi.startPool(scheme.id, { target_cases: target, deadline_hours: h, delivery_days: days });
      setDone(res);
      toast(tx("Pool started", "पूल शुरू हुआ"), {
        body: `${res.invited} ${res.invited === 1 ? tx("shop", "दुकान") : tx("shops", "दुकानें")} ${tx("invited", "बुलाई गईं")} · ${tx("closes", "बंद")} ${fmtDemoTime(res.pool.deadline)}`,
        tone: "join",
      });
      void invalidate("d:schemes");
    } catch (e) {
      setSaving(false);
      toast(tx("Couldn't start the pool", "पूल शुरू नहीं हुआ"), { body: errorMessage(e), tone: "error" });
    }
  };

  if (done) {
    const p = done.pool;
    return (
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="py-2 text-center">
        <motion.span
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 420, damping: 26, delay: 0.05 }}
          className="mx-auto grid size-16 place-items-center rounded-full bg-ok-soft text-ok"
        >
          <CheckCircle2 className="size-8" strokeWidth={1.75} />
        </motion.span>
        <h2 className="title-tight mt-5 text-[24px] text-ink">{tx("Your pool is live", "आपका पूल चालू है")}</h2>
        <p className="tabular mt-1.5 text-[14px] text-ink-2">
          {stripEmoji(p.sku.name)} · {p.target_cases} {tx("cases at", "केस,")} −{pct(p.disc_bps)} · {inr(p.case_price_paise)}/{tx("case", "केस")}
        </p>
        <div className="mx-auto mt-6 grid max-w-sm grid-cols-2 gap-2 text-left">
          <div className="surface-inset p-3.5">
            <p className="eyebrow">{tx("Shops invited", "बुलाई गई दुकानें")}</p>
            <p className="tabular mt-1 text-[22px] font-semibold tracking-[-0.02em] text-ink">{done.invited}</p>
          </div>
          <div className="surface-inset p-3.5">
            <p className="eyebrow">{tx("Closes", "बंद होगा")}</p>
            <p className="tabular mt-1.5 text-[14px] font-semibold text-ink">{fmtDemoTime(p.deadline)}</p>
          </div>
        </div>
        <p className="mx-auto mt-5 max-w-sm text-[12.5px] leading-relaxed text-ink-3">
          {tx(
            "Each invited shop gets a Soundbox message. If the pool doesn't fill by the deadline, everyone is refunded automatically.",
            "हर बुलाई गई दुकान को Soundbox संदेश मिलता है। अगर समय तक पूल नहीं भरा, तो सबका पैसा अपने-आप वापस हो जाता है।",
          )}
        </p>
        <Button className="mt-7" onClick={onClose}>
          {tx("Done", "हो गया")}
        </Button>
      </motion.div>
    );
  }

  const blocked = r && !r.can_start;
  return (
    <div>
      <div className="flex items-center gap-3 pr-10">
        <ProductGlyph category={scheme.sku.category} className="size-11 rounded-[12px]" />
        <div className="min-w-0">
          <p className="eyebrow">{tx("Start a pool", "पूल शुरू करें")}</p>
          <h2 className="title-tight truncate text-[20px] text-ink">{name}</h2>
        </div>
      </div>
      <p className="mt-3 text-[13.5px] leading-relaxed text-ink-2">
        {tx(
          "Mohalla invites real shops in your coverage. Their money is held in escrow until you deliver.",
          "Mohalla आपके इलाके की असली दुकानों को बुलाता है। डिलीवरी तक उनका पैसा escrow में रहता है।",
        )}
      </p>

      <div className={cn("mt-5 flex items-start gap-3 rounded-[16px] p-4", blocked ? "bg-warn-soft" : "bg-surface-2")}>
        <span className={cn("grid size-9 shrink-0 place-items-center rounded-full bg-surface hairline", blocked ? "text-warn" : "text-ink-2")}>
          <Users className="size-[18px]" />
        </span>
        <div className="min-w-0">
          {!r ? (
            <>
              <Skeleton className="h-5 w-44" />
              <Skeleton className="mt-1.5 h-4 w-64" />
            </>
          ) : (
            <>
              <p className="tabular text-[15.5px] font-semibold tracking-[-0.01em] text-ink">
                {tx("Will invite", "बुलाएंगे")} {r.will_invite} {r.will_invite === 1 ? tx("shop", "दुकान") : tx("shops", "दुकानें")}
              </p>
              <p className="tabular mt-0.5 text-[13px] leading-relaxed text-ink-2">
                {r.merchants === 0
                  ? tx("No Mohalla shops in your coverage yet.", "आपके इलाके में अभी कोई Mohalla दुकान नहीं।")
                  : r.stocking > 0
                    ? tx(
                        `${r.stocking} of ${r.merchants} shops in your coverage stock ${scheme.sku.category.replace(/_/g, " ")}.`,
                        `आपके इलाके की ${r.merchants} में से ${r.stocking} दुकानें ${scheme.sku.category.replace(/_/g, " ")} रखती हैं।`,
                      )
                    : tx(
                        `None of the ${r.merchants} shops have shared what they stock yet, so all of them are invited.`,
                        `${r.merchants} में से किसी दुकान ने अभी अपना स्टॉक नहीं बताया, इसलिए सबको बुलाया जाएगा।`,
                      )}{" "}
                {tx(`A pool needs at least ${r.min_pool_shops} shops.`, `पूल के लिए कम से कम ${r.min_pool_shops} दुकानें चाहिए।`)}
              </p>
              {r.reason && <p className="mt-1.5 text-[13px] font-medium text-warn">{stripEmoji(r.reason)}</p>}
            </>
          )}
        </div>
      </div>

      <FieldLabel className="mt-6">{tx("Target", "लक्ष्य")}</FieldLabel>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {scheme.slabs.map((x) => {
          const on = target === x.min_cases;
          return (
            <button
              key={x.min_cases}
              onClick={() => setTarget(x.min_cases)}
              aria-pressed={on}
              className={cn(
                "press flex items-center justify-between rounded-[16px] bg-surface p-3.5 text-left",
                on ? "shadow-[inset_0_0_0_1.5px_var(--brand),0_0_0_4px_var(--brand-soft)]" : "hairline hover:bg-surface-2/50",
              )}
            >
              <span>
                <span className="tabular block text-[15px] font-semibold tracking-[-0.01em] text-ink">
                  {x.min_cases} {tx("cases", "केस")}
                </span>
                <span className="tabular block text-[12.5px] text-ink-3">
                  {inr(Math.round(scheme.case_price_paise * (1 - x.disc_bps / 10000)))} / {tx("case", "केस")}
                </span>
              </span>
              <span className="tabular rounded-full bg-ok-soft px-2.5 py-0.5 text-[12.5px] font-semibold text-ok">−{pct(x.disc_bps)}</span>
            </button>
          );
        })}
      </div>

      <FieldLabel className="mt-6">{tx("Shops can join for", "दुकानें कितनी देर जुड़ सकती हैं")}</FieldLabel>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Segmented
          layoutId="pool-hours"
          ariaLabel={tx("Joining window", "जुड़ने का समय")}
          value={custom ? "" : String(hours)}
          onChange={(v) => {
            setHours(Number(v));
            setCustom("");
          }}
          options={PRESETS.map((p) => ({ value: String(p), label: p < 24 ? `${p} h` : tx("1 day", "1 दिन") }))}
        />
        <label
          className={cn(
            "flex h-[38px] items-center gap-1.5 rounded-full bg-surface-2 px-3.5 transition-shadow",
            custom ? "shadow-[inset_0_0_0_1.5px_var(--brand),0_0_0_4px_var(--brand-soft)]" : "shadow-[inset_0_0_0_1px_var(--line)]",
          )}
        >
          <input
            inputMode="decimal"
            value={custom}
            onChange={(e) => setCustom(e.target.value.replace(/[^\d.]/g, ""))}
            placeholder={tx("Custom", "अपना")}
            className="tabular w-16 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-3"
            aria-label={tx("Custom deadline in hours", "अपना समय घंटों में")}
          />
          <span className="text-[13px] text-ink-3">{tx("hours", "घंटे")}</span>
        </label>
      </div>
      {!hoursOk && <p className="mt-1.5 text-[12.5px] text-danger">{tx("Between 15 minutes (0.25 h) and 72 hours.", "15 मिनट (0.25 घंटे) से 72 घंटे के बीच।")}</p>}

      <div className="surface-inset mt-6 flex items-center justify-between p-3.5">
        <div>
          <p className="text-[14px] font-medium tracking-[-0.01em] text-ink">{tx("Deliver within", "डिलीवरी इतने में")}</p>
          <p className="text-[12.5px] text-ink-3">{tx("after joining closes", "जुड़ना बंद होने के बाद")}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setDays((d) => Math.max(1, d - 1))}
            aria-label={tx("Fewer days", "कम दिन")}
            className="press grid size-9 place-items-center rounded-full bg-surface text-ink hairline hover:bg-surface-3 disabled:opacity-40"
            disabled={days <= 1}
          >
            <Minus className="size-4" />
          </button>
          <span className="tabular w-16 text-center text-[15px] font-semibold text-ink">
            {days} {days === 1 ? tx("day", "दिन") : tx("days", "दिन")}
          </span>
          <button
            onClick={() => setDays((d) => Math.min(14, d + 1))}
            aria-label={tx("More days", "ज़्यादा दिन")}
            className="press grid size-9 place-items-center rounded-full bg-surface text-ink hairline hover:bg-surface-3 disabled:opacity-40"
            disabled={days >= 14}
          >
            <Plus className="size-4" />
          </button>
        </div>
      </div>

      <div className="mt-7 flex justify-end gap-2 border-t border-line pt-5">
        <Button variant="ghost" onClick={onClose}>
          {tx("Cancel", "रद्द करें")}
        </Button>
        <Button variant="brand" onClick={start} loading={saving} disabled={!r?.can_start || !hoursOk || !target}>
          <Rocket className="size-4" /> {tx("Start pool", "पूल शुरू करें")}
        </Button>
      </div>
    </div>
  );
}

export function SchemesPage() {
  return (
    <div className="min-h-dvh bg-bg">
      <RoleGate role="distributor" fallback={<DashSkeleton />}>
        <Header />
        <Schemes />
      </RoleGate>
      <Toaster />
    </div>
  );
}
