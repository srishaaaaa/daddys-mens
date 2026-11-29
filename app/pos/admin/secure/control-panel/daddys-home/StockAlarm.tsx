"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, ChevronRight, Package, Volume2, VolumeX } from "lucide-react";
import { lowStockAction } from "@/app/pos/inventory-actions";
import type { LowStockItem } from "@/lib/inventory";
import { cx } from "./loyaltyKit";

/* Low-stock alarm: products at or below their own "Low Stock Alert" number (set per product in Inventory) pop up
   over the screen, with a beep until someone acknowledges. Acknowledging silences it until another product runs
   low (or the same one drops further). Switched on/off, with or without sound, in Settings → Alerts. */

export type AlarmCfg = { on: boolean; sound: boolean };
export const ALARM_EVENT = "pos:alarm-settings";
const ACK_KEY = "pos_stock_alarm_ack";
const key = (i: LowStockItem) => `${i.id}:${i.stock}`;

/** Three short two-tone beeps, made in the browser (no sound file needed). */
export function playAlarm() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const t0 = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      for (const [k, f] of [[0, 880], [1, 660]] as const) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "square";
        o.frequency.value = f;
        const start = t0 + i * 0.5 + k * 0.16;
        g.gain.setValueAtTime(0.0001, start);
        g.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 0.15);
        o.connect(g).connect(ctx.destination);
        o.start(start);
        o.stop(start + 0.16);
      }
    }
    setTimeout(() => void ctx.close(), 2000);
  } catch {
    /* no audio on this device */
  }
}

export default function StockAlarm({ cfg, admin, onOpenInventory, refreshKey }: { cfg: AlarmCfg; admin: boolean; onOpenInventory: () => void; refreshKey?: unknown }) {
  const [items, setItems] = useState<LowStockItem[]>([]);
  const [acked, setAcked] = useState<Set<string> | null>(null);
  const [live, setLive] = useState(cfg);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  // Settings → Alerts saves broadcast the new switches, so the alarm follows them straight away.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLive(cfg);
  }, [cfg]);
  useEffect(() => {
    const on = (e: Event) => setLive((e as CustomEvent<AlarmCfg>).detail);
    window.addEventListener(ALARM_EVENT, on);
    return () => window.removeEventListener(ALARM_EVENT, on);
  }, []);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAcked(new Set(JSON.parse(localStorage.getItem(ACK_KEY) ?? "[]") as string[]));
    } catch {
      setAcked(new Set());
    }
  }, []);

  const load = useCallback(() => {
    lowStockAction().then(setItems).catch(() => { /* stock unavailable (e.g. migrations not run): no alarm */ });
  }, []);

  // Check on open, after bills change (refreshKey), every 2 minutes, and when the window comes back into focus.
  useEffect(() => {
    if (!live.on) return;
    load();
    const t = setInterval(load, 120_000);
    window.addEventListener("focus", load);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", load);
    };
  }, [live.on, load, refreshKey]);

  const fresh = acked ? items.filter((i) => !acked.has(key(i))) : [];
  const ringing = live.on && fresh.length > 0;

  // Beep every few seconds while the alarm is showing.
  useEffect(() => {
    if (!ringing || !live.sound) return;
    playAlarm();
    timer.current = setInterval(playAlarm, 6000);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [ringing, live.sound]);

  const acknowledge = () => {
    const next = new Set(items.map(key)); // only what is low right now; anything new rings again
    try {
      localStorage.setItem(ACK_KEY, JSON.stringify([...next]));
    } catch {
      /* private mode */
    }
    setAcked(next);
  };

  if (!ringing) return null;

  return (
    <div className="fixed inset-0 z-[106] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px] animate-in fade-in duration-200">
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border-2 border-[#C1272D]/60 bg-white shadow-2xl">
        <div className="flex items-center gap-3 bg-gradient-to-r from-[#E11D48] via-[#DC2626] to-[#D97706] px-5 py-4 text-white">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/20"><AlertTriangle className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-[16px] font-black"><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-orange-300" /> Low Stock Alarm Active</p>
            <p className="text-[12px] font-semibold text-white/85">{items.length} item{items.length === 1 ? "" : "s"} need{items.length === 1 ? "s" : ""} restocking</p>
          </div>
          <button onClick={playAlarm} className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-white/20 px-3.5 py-2 text-[11px] font-extrabold hover:bg-white/30">
            <Volume2 className="h-3.5 w-3.5" /> Test Sound
          </button>
        </div>
        <div className="flex items-center justify-between gap-3 border-b border-red-100 bg-red-50 px-5 py-2.5 text-[11.5px] font-semibold text-red-800">
          <span>{live.sound ? "The alarm sounds until it is acknowledged." : "Sound is off (Settings → Alerts)."}</span>
          <span className="shrink-0 rounded-lg bg-red-100 px-2 py-1 text-[10px] font-black uppercase tracking-wide">Item limits active</span>
        </div>
        <ul className="flex-1 space-y-2.5 overflow-y-auto bg-[#FFFBF3] px-4 py-4">
          {items.map((i) => (
            <li key={i.id} className={cx("flex items-center gap-3 rounded-2xl border px-4 py-3", fresh.includes(i) ? "border-amber-300 bg-amber-50" : "border-black/10 bg-white")}>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700"><Package className="h-4 w-4" /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-black uppercase text-black">{i.name}</p>
                {i.category && <p className="truncate text-[11px] text-slate-500">{i.category}</p>}
              </div>
              <div className="shrink-0 text-right">
                <span className={cx("rounded-full px-2.5 py-0.5 text-[11px] font-black text-white", i.stock <= 0 ? "bg-red-600" : "bg-amber-600")}>{i.stock <= 0 ? "Out of stock" : `${i.stock} in stock`}</span>
                <p className="mt-1 text-[10px] font-semibold text-slate-500">Alert limit: {i.limit}</p>
              </div>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/10 px-5 py-3.5">
          {admin ? (
            <button onClick={() => { acknowledge(); onOpenInventory(); }} className="cursor-pointer text-[11px] font-extrabold uppercase tracking-wide text-[#C1272D] hover:underline">Open Inventory</button>
          ) : (
            <span className="flex items-center gap-1.5 text-[11px] text-slate-500"><VolumeX className="h-3.5 w-3.5" /> Silences until another item runs low</span>
          )}
          <button onClick={acknowledge} className="flex cursor-pointer items-center gap-2 rounded-2xl bg-gradient-to-r from-[#DC2626] to-[#BE123C] px-5 py-3 text-[13px] font-black text-white shadow-md hover:brightness-110">
            <VolumeX className="h-4 w-4" /> Silence Alarm &amp; Acknowledge <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
