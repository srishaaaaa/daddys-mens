"use client";

import { useEffect, useRef, useState } from "react";
import { BellRing, CheckCircle2, Eye, EyeOff, IdCard, KeyRound, Layers, Printer, Receipt, Loader2, QrCode, Save, Store, Volume2 } from "lucide-react";
import { ALARM_EVENT, playAlarm, type AlarmCfg } from "./StockAlarm";
import { MEMBER_SETTINGS_EVENT } from "./FeeAlerts";
import { getMembershipSettingsAction, saveMembershipSettingsAction } from "@/app/pos/membership-actions";
import type { MemberSettings } from "@/lib/membershipTypes";
import { UpiQrCard } from "@/app/_components/UpiQrCard";
import { changePasscodeAction, getShopSettingsAction, saveProgramsAction, saveShopSettingsAction } from "@/app/pos/settings-actions";
import { unwrap } from "@/lib/actionResult";
import { SIZES, loadPrefs, savePrefs, type PrintPrefs, type PrinterType } from "@/lib/printMode";

// These report problems as results; unwrap turns them back into errors that carry the real message.
const saveShopSettings = (...a: Parameters<typeof saveShopSettingsAction>) => unwrap(saveShopSettingsAction(...a));

/** Sent when membership / loyalty are switched on or off, so the billing screen follows straight away. */
export const PROGRAMS_EVENT = "pos:programs";
export type Programs = { mode: "off" | "membership" | "loyalty" | "both"; priority: "membership" | "loyalty" };


type Form = {
  shopName: string; tagline: string; phone: string; email: string; address: string;
  upiId: string; upiName: string; upiPhone: string; upiQrMinutes: string; publicUrl: string;
  defaultGst: boolean; gstRate: string; gstInclusive: boolean;
  stockAlarm: boolean; stockAlarmSound: boolean;
};
const EMPTY: Form = { shopName: "", tagline: "", phone: "", email: "", address: "", upiId: "", upiName: "", upiPhone: "", upiQrMinutes: "5", publicUrl: "", defaultGst: false, gstRate: "5", gstInclusive: false, stockAlarm: true, stockAlarmSound: true };

const field =
  "h-12 w-full rounded-xl bg-[#F6F3E9] px-4 text-[14px] font-medium text-slate-900 outline-none ring-[#C1272D]/15 transition placeholder:text-slate-400 focus:bg-white focus:ring-4";
const labelCls = "mb-1.5 block text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-600";
const cardCls = "rounded-3xl border border-black/10 bg-white p-5 shadow-sm sm:p-8";

/* Shop settings: shop details shown to customers, the UPI details for the counter QR and WhatsApp payment
   link, the website address that links point at, and the admin / staff passcodes. */
type SettingsData = { programMode?: Programs["mode"]; programPriority?: Programs["priority"]; shopName: string; tagline: string; phone: string; email: string; address: string; upiId: string; upiName: string; upiPhone: string; upiQrMinutes: number; publicUrl: string; defaultGst: boolean; gstRate: number; gstInclusive: boolean; stockAlarm?: boolean; stockAlarmSound?: boolean };
const toForm = (s: SettingsData): Form => ({
  shopName: s.shopName, tagline: s.tagline, phone: s.phone, email: s.email, address: s.address,
  upiId: s.upiId, upiName: s.upiName, upiPhone: s.upiPhone, upiQrMinutes: String(s.upiQrMinutes), publicUrl: s.publicUrl,
  defaultGst: s.defaultGst, gstRate: String(s.gstRate), gstInclusive: s.gstInclusive,
  stockAlarm: s.stockAlarm !== false, stockAlarmSound: s.stockAlarmSound !== false,
});

// Kept while the app is open, so the tab shows straight away and refreshes quietly.
let settingsCache: SettingsData | null = null;

/** Gives the tab settings that were already loaded, so it opens instantly. */
export function seedSettings(s: SettingsData) {
  settingsCache = s;
}

/** Loads the settings ahead of time (after sign-in) so the tab opens instantly. */
export async function prefetchSettings() {
  if (settingsCache) return;
  try {
    settingsCache = await getShopSettingsAction();
  } catch {
    /* the tab shows the error itself if it still fails when opened */
  }
}

export default function SettingsPanel() {
  const [f, setF] = useState<Form>(settingsCache ? toForm(settingsCache) : EMPTY);
  const [saved, setSaved] = useState<Form>(settingsCache ? toForm(settingsCache) : EMPTY);
  const [loading, setLoading] = useState(!settingsCache);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  useEffect(() => {
    let live = true;
    getShopSettingsAction()
      .then((s) => {
        if (!live) return;
        settingsCache = s;
        // keep what the user is already typing if the form was shown from the saved copy
        setSaved(toForm(s));
        setF((cur) => (JSON.stringify(cur) === JSON.stringify(saved) || !settingsCache ? toForm(s) : cur));
      })
      .catch(() => live && setError("Could not load settings. Has the SQL in supabase/all_migrations.sql been run in Supabase?"))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, []);

  // Membership fee alert: kept with the membership settings, edited here in its own card.
  const [ms, setMs] = useState<MemberSettings | null>(null);
  const [msSaved, setMsSaved] = useState<MemberSettings | null>(null);
  useEffect(() => {
    let live = true;
    getMembershipSettingsAction()
      .then((m) => {
        if (!live) return;
        setMs(m);
        setMsSaved(m);
      })
      .catch(() => { /* membership not set up: the card says so */ });
    return () => {
      live = false;
    };
  }, []);
  const shopDirty = JSON.stringify(f) !== JSON.stringify(saved);
  const msDirty = !!ms && JSON.stringify(ms) !== JSON.stringify(msSaved);
  const dirty = shopDirty || msDirty;

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      if (msDirty && ms) {
        const m = await unwrap(saveMembershipSettingsAction(ms));
        setMs(m);
        setMsSaved(m);
        window.dispatchEvent(new CustomEvent<MemberSettings>(MEMBER_SETTINGS_EVENT, { detail: m }));
      }
      if (!shopDirty) {
        setJustSaved(true);
        setTimeout(() => setJustSaved(false), 2500);
        return;
      }
      const s = await saveShopSettings({ ...f, upiQrMinutes: Number(f.upiQrMinutes), gstRate: Number(f.gstRate) });
      settingsCache = s;
      window.dispatchEvent(new CustomEvent<AlarmCfg>(ALARM_EVENT, { detail: { on: s.stockAlarm, sound: s.stockAlarmSound } }));
      setF(toForm(s));
      setSaved(toForm(s));
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the settings.");
    } finally {
      setSaving(false);
    }
  };

  const upiReady = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z][a-zA-Z0-9.-]{1,30}$/.test(f.upiId.trim());
  const shop = f.shopName.trim() || "Daddy's Home";

  const input = (label: string, node: React.ReactNode, hint?: string) => (
    <label className="block">
      <span className={labelCls}>{label}</span>
      {node}
      {hint && <span className="mt-1 block text-[11.5px] text-slate-500">{hint}</span>}
    </label>
  );

  return (
    <div className="mx-auto w-full max-w-[1400px] flex-1 pb-8 pr-2 animate-in fade-in duration-300">
      <div>
        <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[28px] font-black tracking-tight text-black">Settings</h2>
            <p className="mt-1 text-xs font-semibold text-black/60">
              Shop details, UPI payments, your website address and the admin / staff passcodes.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {justSaved && (
              <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-emerald-700">
                <CheckCircle2 className="h-4 w-4" /> Saved
              </span>
            )}
            <button
              type="button"
              onClick={save}
              disabled={saving || !dirty}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#C1272D] px-6 text-[13px] font-extrabold uppercase tracking-wide text-white shadow-[0_8px_20px_-10px_rgba(193,39,45,.9)] transition hover:bg-[#9B1C21] disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {saving ? "Saving…" : "Save settings"}
            </button>
          </div>
        </div>

        {error && <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-700">{error}</div>}

        {loading ? (
          <div className="animate-pulse grid gap-6 lg:grid-cols-2" aria-label="Loading settings">
            <div className="h-[420px] rounded-3xl border border-black/10 bg-white" />
            <div className="h-[420px] rounded-3xl border border-black/10 bg-white" />
          </div>
        ) : (
          // Masonry: each card goes into whichever column is shorter, so neither side is left with a gap.
          <Masonry>
              <section className={`${cardCls} space-y-5`}>
                <h3 className="flex items-center gap-2 text-[18px] font-bold text-slate-900">
                  <Store className="h-5 w-5 text-[#C1272D]" /> Shop details
                </h3>
                <p className="-mt-3 text-[12px] text-slate-500">Shown on invoices, coupons, payment links and WhatsApp messages.</p>
                {input("Shop name *", <input className={field} value={f.shopName} maxLength={40} onChange={(e) => setF({ ...f, shopName: e.target.value })} />)}
                {input("Tagline", <input className={field} value={f.tagline} maxLength={60} placeholder="e.g. Premium Menswear & Accessories" onChange={(e) => setF({ ...f, tagline: e.target.value })} />)}
                <div className="grid gap-5 sm:grid-cols-2">
                  {input("Shop phone", <input className={field} inputMode="numeric" value={f.phone} maxLength={10} placeholder="10-digit mobile" onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })} />)}
                  {input("Email", <input className={field} type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />)}
                </div>
                {input("Address", <input className={field} value={f.address} maxLength={200} onChange={(e) => setF({ ...f, address: e.target.value })} />)}
              </section>
              {settingsCache && <ProgramsCard key={`${settingsCache.programMode}-${settingsCache.programPriority}`} initial={{ mode: settingsCache.programMode ?? "both", priority: settingsCache.programPriority ?? "membership" }} />}
              <section className={`${cardCls} space-y-5`}>
                <h3 className="flex items-center gap-2 text-[18px] font-bold text-slate-900">
                  <QrCode className="h-5 w-5 text-[#C1272D]" /> UPI payments
                </h3>
                {input("UPI ID", <input className={field} value={f.upiId} placeholder="e.g. 9876543210@okaxis" autoComplete="off" onChange={(e) => setF({ ...f, upiId: e.target.value })} />,
                  "Where customers' payments arrive. Leave empty to switch UPI QR and payment links off.")}
                {input("Payee name", <input className={field} value={f.upiName} placeholder={`Shown to the customer, e.g. ${shop}`} maxLength={40} onChange={(e) => setF({ ...f, upiName: e.target.value })} />)}
                <div className="grid gap-5 sm:grid-cols-2">
                  {input("GPay number (optional)", <input className={field} inputMode="numeric" value={f.upiPhone} maxLength={10} placeholder="10-digit mobile" onChange={(e) => setF({ ...f, upiPhone: e.target.value.replace(/\D/g, "").slice(0, 10) })} />)}
                  {input("QR renews every (minutes)", <input className={field} type="number" min={1} max={60} value={f.upiQrMinutes} onChange={(e) => setF({ ...f, upiQrMinutes: e.target.value })} />)}
                </div>
                <div className="border-t border-black/10 pt-5">
                  <p className="text-[12.5px] font-bold text-slate-800">Preview</p>
                  <p className="mt-0.5 text-[12px] text-slate-500">How the counter QR will look at billing (a test amount of ₹100).</p>
                  {upiReady ? (
                    <UpiQrCard
                      upi={{ id: f.upiId.trim(), name: f.upiName.trim() || shop, minutes: Number(f.upiQrMinutes) || 5, phone: f.upiPhone }}
                      amount={100}
                      shop={shop}
                      label="Scan to pay"
                    />
                  ) : (
                    <p className="mt-3 rounded-xl bg-[#F6F3E9] px-4 py-6 text-center text-[13px] text-slate-500">Enter a valid UPI ID to see the QR.</p>
                  )}
                </div>
              </section>
              <section className={`${cardCls} space-y-5`}>
                <h3 className="flex items-center gap-2 text-[18px] font-bold text-slate-900">
                  <Receipt className="h-5 w-5 text-[#C1272D]" /> Billing defaults
                </h3>
                <p className="-mt-3 text-[12px] text-slate-500">Every new bill starts with these. Staff can still change them on a single bill.</p>
                <div>
                  <span className={labelCls}>Bill type</span>
                  <div className="flex rounded-full border border-black/10 bg-white p-1">
                    {([[false, "Non-GST Bill"], [true, "GST Invoice"]] as const).map(([v, label]) => (
                      <button key={label} type="button" onClick={() => setF({ ...f, defaultGst: v })}
                        className={`flex-1 cursor-pointer rounded-full py-2.5 text-[11px] font-extrabold uppercase tracking-wider transition ${f.defaultGst === v ? (v ? "bg-[#C1272D] text-white shadow-sm" : "bg-[#111] text-white shadow-sm") : "text-black hover:bg-black/5"}`}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                {f.defaultGst && (
                  <div className="space-y-5">
                    <div>
                      <span className={labelCls}>GST is</span>
                      <div className="flex rounded-xl border border-black/10 bg-white p-1">
                        {([[false, "Exclusive (+GST)"], [true, "Inclusive (tax incl.)"]] as const).map(([v, label]) => (
                          <button key={label} type="button" onClick={() => setF({ ...f, gstInclusive: v })}
                            className={`flex-1 cursor-pointer rounded-lg py-2.5 text-[11px] font-extrabold uppercase tracking-wider transition ${f.gstInclusive === v ? "bg-[#111] text-white shadow-sm" : "text-black hover:bg-black/5"}`}>
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                    {input("GST rate (%)", <input className={`${field} max-w-[140px]`} type="number" min={0} max={100} step="0.01" value={f.gstRate} onChange={(e) => setF({ ...f, gstRate: e.target.value })} />,
                      "Split equally into CGST and SGST on the bill.")}
                  </div>
                )}
              </section>
              <section className={`${cardCls} space-y-5`}>
                <h3 className="flex items-center gap-2 text-[18px] font-bold text-slate-900">
                  <BellRing className="h-5 w-5 text-[#C1272D]" /> Inventory stock alert
                </h3>
                <p className="-mt-3 text-[12px] text-slate-500">Each product&apos;s limit is its &ldquo;Low Stock Alert&rdquo; number in Inventory. A product that runs out (0 in stock) always alerts. Products with no stock quantity entered are not tracked.</p>
                <Toggle on={f.stockAlarm} onChange={(v) => setF({ ...f, stockAlarm: v })} title="Low-stock alarm"
                  hint="A pop-up on every screen when a product is at or below its alert limit. Acknowledging it keeps it quiet until another product runs low." />
                <Toggle on={f.stockAlarm && f.stockAlarmSound} disabled={!f.stockAlarm} onChange={(v) => setF({ ...f, stockAlarmSound: v })} title="Alarm sound"
                  hint="Beeps every few seconds until someone acknowledges the alarm." />
                <button type="button" onClick={playAlarm} className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-black/10 bg-white px-4 py-2.5 text-[12px] font-extrabold uppercase tracking-wide text-slate-800 hover:bg-slate-50">
                  <Volume2 className="h-4 w-4" /> Test sound
                </button>
              </section>
              <section className={`${cardCls} space-y-5`}>
                <h3 className="flex items-center gap-2 text-[18px] font-bold text-slate-900">
                  <IdCard className="h-5 w-5 text-[#C1272D]" /> Membership fee alert
                </h3>
                <p className="-mt-3 text-[12px] text-slate-500">For membership fees marked &ldquo;Pending&rdquo; with a pay-by date.</p>
                {!ms ? (
                  <p className="rounded-xl bg-[#F6F3E9] px-4 py-4 text-[13px] text-slate-500">Loading… (if this stays, membership isn&apos;t set up in the database yet).</p>
                ) : (
                  <>
                    <Toggle on={ms.feeAlerts} onChange={(v) => setMs({ ...ms, feeAlerts: v })} title="Fee-due alert"
                      hint="A pop-up lists members whose fee has reached its pay-by date, with Collect and WhatsApp reminder buttons. It shows once a day, and again when another fee falls due." />
                    <Toggle on={ms.feeAlerts && ms.feeAlertSound} disabled={!ms.feeAlerts} onChange={(v) => setMs({ ...ms, feeAlertSound: v })} title="Alert sound"
                      hint="A short beep when the fee alert pops up." />
                    <Toggle on={ms.msgFee} onChange={(v) => setMs({ ...ms, msgFee: v })} title="WhatsApp fee reminder"
                      hint="Prepares a reminder message on the due date, ready to send from Membership → WhatsApp messages." />
                    {input("Default time to pay (days)",
                      <input className={`${field} max-w-[140px]`} type="number" min={0} max={365} value={ms.feeDueDays}
                        onChange={(e) => setMs({ ...ms, feeDueDays: Math.max(0, Math.min(365, Math.round(Number(e.target.value) || 0))) })} />,
                      "When a fee is marked Pending, the pay-by date starts this many days ahead. It can be changed on each member.")}
                  </>
                )}
              </section>
              <PasscodeCard />
            <PrinterCard />
          </Masonry>
        )}
      </div>
    </div>
  );
}

/* Admin and staff passcodes. Changing either needs the current admin passcode again. */
/** A passcode box with an eye button to show or hide what was typed. */
function SecretInput({ className, ...rest }: React.InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  return (
    <span className="relative block">
      <input {...rest} type={show ? "text" : "password"} className={`${className ?? ""} pr-12`} />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? "Hide passcode" : "Show passcode"}
        title={show ? "Hide" : "Show"}
        className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-slate-500 hover:bg-black/5 hover:text-slate-900 cursor-pointer"
      >
        {show ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
      </button>
    </span>
  );
}

function PasscodeCard() {
  const [role, setRole] = useState<"admin" | "staff">("staff");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const mismatch = again !== "" && next !== again;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (next !== again) {
      setMsg({ ok: false, text: "The two new passcodes don't match." });
      return;
    }
    setBusy(true);
    try {
      const r = await changePasscodeAction(role, current, next);
      if (r.ok) {
        setMsg({ ok: true, text: `The ${role} passcode was changed. Use it the next time ${role === "admin" ? "you sign in" : "staff sign in"}.` });
        setCurrent("");
        setNext("");
        setAgain("");
      } else {
        setMsg({ ok: false, text: r.error });
      }
    } catch {
      setMsg({ ok: false, text: "Could not change the passcode. Please try again." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className={`${cardCls} space-y-5`} autoComplete="off">
      <h3 className="flex items-center gap-2 text-[18px] font-bold text-slate-900">
        <KeyRound className="h-5 w-5 text-[#C1272D]" /> Passcodes
      </h3>
      <p className="-mt-3 text-[12px] text-slate-500">
        Change the passcode that admin or staff use to sign in. You confirm with the current admin passcode. People already signed in stay signed in.
      </p>
      <div>
        <span className={labelCls}>Change the passcode for</span>
        <div className="grid grid-cols-2 gap-2">
          {(["staff", "admin"] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRole(r)}
              className={`h-11 rounded-xl border text-[13px] font-bold uppercase tracking-wide cursor-pointer transition ${role === r ? "border-[#C1272D] bg-[#FBEFEF] text-[#C1272D] ring-2 ring-[#C1272D]/15" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
            >
              {r === "staff" ? "Staff (billing only)" : "Admin (full access)"}
            </button>
          ))}
        </div>
      </div>
      <label className="block">
        <span className={labelCls}>Current admin passcode *</span>
        <SecretInput className={field} value={current} autoComplete="current-password" onChange={(e) => setCurrent(e.target.value)} />
      </label>
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="block">
          <span className={labelCls}>New {role} passcode *</span>
          <SecretInput className={field} value={next} minLength={4} maxLength={40} autoComplete="new-password" onChange={(e) => setNext(e.target.value.replace(/\s/g, ""))} />
          <span className="mt-1 block text-[11.5px] text-slate-500">At least 4 characters, no spaces.</span>
        </label>
        <label className="block">
          <span className={labelCls}>Type it again *</span>
          <SecretInput className={`${field} ${mismatch ? "ring-4 ring-red-200" : ""}`} value={again} autoComplete="new-password" onChange={(e) => setAgain(e.target.value.replace(/\s/g, ""))} />
          {mismatch && <span className="mt-1 block text-[11.5px] font-semibold text-red-600">Doesn&apos;t match yet.</span>}
        </label>
      </div>
      {msg && (
        <p className={`rounded-xl px-4 py-3 text-[13px] font-semibold ${msg.ok ? "border border-emerald-200 bg-emerald-50 text-emerald-800" : "border border-red-200 bg-red-50 text-red-700"}`}>{msg.text}</p>
      )}
      <button
        type="submit"
        disabled={busy || !current || next.length < 4 || next !== again}
        className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-slate-900 px-6 text-[13px] font-extrabold uppercase tracking-wide text-white transition hover:bg-slate-700 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
        {busy ? "Changing…" : `Change ${role} passcode`}
      </button>
    </form>
  );
}

/* Membership and loyalty: each can be on or off. With both on, a customer gets only one of them on a bill —
   the one chosen to come first. Saved as soon as it is tapped. */
function ProgramsCard({ initial }: { initial: Programs }) {
  const [p, setP] = useState<Programs>(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const mem = p.mode === "membership" || p.mode === "both";
  const loy = p.mode === "loyalty" || p.mode === "both";
  const apply = async (m: boolean, l: boolean, priority: Programs["priority"]) => {
    const next: Programs = { mode: m && l ? "both" : m ? "membership" : l ? "loyalty" : "off", priority };
    const before = p;
    setP(next);
    setBusy(true);
    setErr(null);
    try {
      const saved = await unwrap(saveProgramsAction(next.mode, next.priority));
      setP(saved);
      if (settingsCache) settingsCache = { ...settingsCache, programMode: saved.mode, programPriority: saved.priority };
      window.dispatchEvent(new CustomEvent<Programs>(PROGRAMS_EVENT, { detail: saved }));
    } catch (e) {
      setP(before);
      setErr(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  };
  const status = p.mode === "off" ? "Both are off — bills get no member discount and no loyalty points."
    : p.mode === "membership" ? "Only membership runs. Loyalty points are not earned or used."
    : p.mode === "loyalty" ? "Only loyalty runs. Member discounts are not given."
    : `Both run, one per customer: a customer who has both gets ${p.priority === "membership" ? "the member discount (no loyalty points)" : "loyalty points (no member discount)"}.`;
  return (
    <section className={`${cardCls} space-y-4`}>
      <h3 className="flex items-center gap-2 text-[18px] font-bold text-slate-900">
        <Layers className="h-5 w-5 text-[#C1272D]" /> Membership &amp; loyalty
        {busy && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
      </h3>
      <p className="-mt-2 text-[12px] text-slate-500">Switch each programme on or off. Changes save straight away and show on the billing screen.</p>
      <Toggle on={mem} disabled={busy} onChange={(v) => apply(v, loy, p.priority)} title="Membership"
        hint="Paid plans with a member discount on every bill." />
      <Toggle on={loy} disabled={busy} onChange={(v) => apply(mem, v, p.priority)} title="Loyalty"
        hint="Customers earn points and unlock rewards." />
      {p.mode === "both" && (
        <div>
          <span className={labelCls}>A customer who has both gets</span>
          <div className="flex rounded-xl border border-black/10 bg-white p-1">
            {(["membership", "loyalty"] as const).map((k) => (
              <button key={k} type="button" disabled={busy} onClick={() => apply(true, true, k)}
                className={`flex-1 cursor-pointer rounded-lg py-2.5 text-[11px] font-extrabold uppercase tracking-wider transition ${p.priority === k ? "bg-[#111] text-white shadow-sm" : "text-black hover:bg-black/5"}`}>
                {k === "membership" ? "Membership only" : "Loyalty only"}
              </button>
            ))}
          </div>
        </div>
      )}
      <p className={`rounded-xl px-4 py-3 text-[12.5px] font-semibold ${p.mode === "off" ? "bg-slate-100 text-slate-600" : "bg-emerald-50 text-emerald-800"}`}>{status}</p>
      {err && <p className="rounded-xl bg-red-50 px-4 py-3 text-[12.5px] font-bold text-red-700">{err}</p>}
    </section>
  );
}

/** Two columns on wide screens; each card is placed in the shorter column (CSS grid rows sized from each
   card's measured height), so the columns end level. Cards never re-mount, so typed values are kept. */
/* The paper this device prints on. Same choice the Print Settings pop-up remembers; saved on this device only. */
function PrinterCard() {
  const [p, setP] = useState<PrintPrefs>(() => (typeof window === "undefined" ? { type: "thermal", size: "80" } : loadPrefs()));
  const [done, setDone] = useState(false);
  const set = (next: PrintPrefs) => {
    setP(next);
    savePrefs(next);
    setDone(true);
    setTimeout(() => setDone(false), 1800);
  };
  const setType = (type: PrinterType) =>
    p.type !== type && set({ type, size: SIZES[type].some((x) => x.key === p.size) ? p.size : SIZES[type][type === "thermal" ? 1 : 0].key });
  const choice = (on: boolean) =>
    `flex-1 cursor-pointer rounded-lg py-2.5 text-[11px] font-extrabold uppercase tracking-wider transition ${on ? "bg-[#111] text-white shadow-sm" : "text-black hover:bg-black/5"}`;
  return (
    <section className={`${cardCls} space-y-5`}>
      <h3 className="flex items-center gap-2 text-[18px] font-bold text-slate-900">
        <Printer className="h-5 w-5 text-[#C1272D]" /> Printer
        {done && <span className="ml-auto inline-flex items-center gap-1 text-[12px] font-bold text-emerald-700"><CheckCircle2 className="h-4 w-4" /> Saved</span>}
      </h3>
      <p className="-mt-3 text-[12px] text-slate-500">The paper this device prints bills on. The Print Settings pop-up starts with this choice. Saved on this device only.</p>
      <div>
        <span className={labelCls}>Printer type</span>
        <div className="flex rounded-xl border border-black/10 bg-white p-1">
          <button type="button" onClick={() => setType("thermal")} className={choice(p.type === "thermal")}>Thermal roll</button>
          <button type="button" onClick={() => setType("sheet")} className={choice(p.type === "sheet")}>Sheet (A4 / A5)</button>
        </div>
      </div>
      <div>
        <span className={labelCls}>Paper size</span>
        <div className="flex rounded-xl border border-black/10 bg-white p-1">
          {SIZES[p.type].map((x) => (
            <button key={x.key} type="button" onClick={() => set({ ...p, size: x.key })} className={choice(p.size === x.key)}>{x.label}</button>
          ))}
        </div>
      </div>
      <p className="rounded-xl bg-[#F6F3E9] px-4 py-3 text-[12.5px] text-slate-600">
        {p.type === "thermal" ? `Bills print as a ${p.size} mm receipt.` : `Bills print as a full ${p.size.toUpperCase()} invoice.`}
      </p>
    </section>
  );
}

function Masonry({ children }: { children: React.ReactNode[] }) {
  const items = children.filter(Boolean);
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const [spans, setSpans] = useState<number[]>([]);
  useEffect(() => {
    const ROW = 8, GAP = 24;
    const measure = () => {
      const next = refs.current.slice(0, items.length).map((el) => Math.ceil(((el?.offsetHeight ?? 0) + GAP) / ROW));
      setSpans((cur) => (cur.length === next.length && cur.every((v, i) => v === next[i]) ? cur : next));
    };
    const ro = new ResizeObserver(measure);
    refs.current.slice(0, items.length).forEach((el) => el && ro.observe(el));
    measure();
    return () => ro.disconnect();
  }, [items.length]);
  return (
    <div className="space-y-6 lg:grid lg:grid-flow-row-dense lg:auto-rows-[8px] lg:grid-cols-2 lg:gap-x-6 lg:space-y-0">
      {items.map((child, i) => (
        <div key={i} style={spans[i] ? { gridRowEnd: `span ${spans[i]}` } : undefined}>
          <div ref={(el) => { refs.current[i] = el; }}>{child}</div>
        </div>
      ))}
    </div>
  );
}

function Toggle({ on, onChange, title, hint, disabled }: { on: boolean; onChange: (v: boolean) => void; title: string; hint: string; disabled?: boolean }) {
  return (
    <div className={`flex items-start justify-between gap-4 rounded-2xl border border-black/10 bg-[#FDFCF7] px-4 py-3.5 ${disabled ? "opacity-50" : ""}`}>
      <div>
        <p className="text-[14px] font-bold text-slate-900">{title}</p>
        <p className="mt-0.5 text-[12px] text-slate-500">{hint}</p>
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label={title} disabled={disabled} onClick={() => onChange(!on)}
        className={`relative mt-0.5 h-6 w-11 shrink-0 cursor-pointer rounded-full transition disabled:cursor-not-allowed ${on ? "bg-[#C1272D]" : "bg-slate-300"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </div>
  );
}
