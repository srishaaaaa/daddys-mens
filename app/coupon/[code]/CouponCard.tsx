"use client";

import { useState } from "react";
import { Check, Copy, Download, Phone } from "lucide-react";
import { canvasToPdf, couponRules, drawCouponCanvas } from "@/lib/couponImage";
import { couponDisplay, couponSerif } from "@/lib/couponFont";

type PublicCoupon = {
  code: string;
  percent: number;
  minOrder: number;
  expiresAt: string | null;
  status: "active" | "expired" | "exhausted" | "paused";
};

const BANNER = {
  expired: "This privilege has expired.",
  exhausted: "This privilege has been fully redeemed.",
  paused: "This privilege is not active right now.",
} as const;

type Shop = { name: string; tagline: string; phone: string };

const serif = { fontFamily: couponSerif.style.fontFamily };
const display = { fontFamily: couponDisplay.style.fontFamily };
/** Code size and spacing so even a 24-character code stays on one line on a small phone. */
const codeSize = (n: number) => (n <= 8 ? "text-[clamp(22px,7.4vw,32px)] tracking-[0.16em]" : n <= 12 ? "text-[clamp(17px,5.4vw,25px)] tracking-[0.1em]" : n <= 17 ? "text-[clamp(13px,4vw,19px)] tracking-[0.05em]" : "text-[clamp(10px,3vw,14px)] tracking-[0.02em]");
const onDark = "bg-gradient-to-b from-white to-[#DDD0C2] bg-clip-text text-transparent";
const crimson = "bg-gradient-to-b from-[#E23A41] via-[#C1272D] to-[#8E1B20] bg-clip-text text-transparent";

/* The coupon a customer opens from WhatsApp: the shop's black, red and ivory, like the PDF. */
export default function CouponCard({ coupon: c, customerName, shop }: { coupon: PublicCoupon; customerName: string; shop: Shop }) {
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const rules = couponRules(c);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(c.code);
    } catch {
      const t = document.createElement("textarea");
      t.value = c.code;
      document.body.appendChild(t);
      t.select();
      document.execCommand("copy");
      document.body.removeChild(t);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Draws the coupon onto a canvas, wraps it in a one-page PDF and downloads it.
  const savePdf = async () => {
    setSaving(true);
    try {
      const cv = await drawCouponCanvas({ code: c.code, percent: c.percent, minOrder: c.minOrder, expiresAt: c.expiresAt, customerName, shopName: shop.name, tagline: shop.tagline, phone: shop.phone, serif: couponSerif.style.fontFamily, display: couponDisplay.style.fontFamily });
      const url = URL.createObjectURL(canvasToPdf(cv));
      const a = document.createElement("a");
      a.href = url;
      a.download = `coupon-${c.code}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } finally {
      setSaving(false);
    }
  };

  const dead = c.status !== "active";

  return (
    <main className={`${couponSerif.variable} ${couponDisplay.variable} flex min-h-dvh items-center justify-center bg-[#0D0A08] bg-[radial-gradient(ellipse_at_top,rgba(193,39,45,.42),transparent_60%)] px-3 py-4 text-[#F3E9D2] sm:px-4 sm:py-6`}>
      <div className="w-full max-w-[440px]">
        <div className="relative border border-[#C1272D]/70 p-1.5 sm:p-2">
          {["-left-[5px] -top-[5px]", "-right-[5px] -top-[5px]", "-left-[5px] -bottom-[5px]", "-right-[5px] -bottom-[5px]"].map((pos) => (
            <span key={pos} className={`absolute ${pos} h-2.5 w-2.5 rotate-45 bg-[#C1272D]`} />
          ))}
          <div className="border border-[#C1272D]/25 px-3 pb-5 pt-6 sm:px-5">
            <header className="text-center">
              <span className="mx-auto grid h-[72px] w-[72px] place-items-center overflow-hidden rounded-full bg-black ring-2 ring-[#C1272D] ring-offset-2 ring-offset-[#0D0A08]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/logo.png" alt={shop.name} className="h-full w-full scale-105 object-cover" />
              </span>
              <h1 style={display} className={`mt-4 text-[clamp(20px,6.4vw,28px)] font-semibold uppercase leading-tight tracking-[0.14em] ${onDark}`}>{shop.name}</h1>
              <p className="mt-2 flex items-center justify-center gap-2.5 text-[clamp(7.5px,2.25vw,9.5px)] font-semibold uppercase tracking-[0.2em] text-[#CFC4B8] sm:tracking-[0.26em]">
                <span className="h-px w-5 shrink-0 bg-[#C1272D]/60 sm:w-8" />
                {shop.tagline}
                <span className="h-px w-5 shrink-0 bg-[#C1272D]/60 sm:w-8" />
              </p>
            </header>

            <section className={`relative mt-5 rounded-[18px] bg-gradient-to-b from-[#FBF7EE] to-[#F1E8D6] text-[#2A2320] shadow-[0_30px_60px_-24px_rgba(0,0,0,.9)] ${dead ? "opacity-75 grayscale-[40%]" : ""}`}>
              <div className="pointer-events-none absolute inset-2.5 rounded-[12px] border border-[#C1272D]/30" />
              <div className="px-6 pb-6 pt-7 text-center">
                <p className="text-[10px] font-bold uppercase tracking-[0.36em] text-[#6B5F55]">An exclusive privilege</p>
                <p style={serif} className="mt-1 text-[22px] italic text-[#2A2320]">{customerName ? `for ${customerName}` : "reserved for you"}</p>
                <p style={display} className={`mt-1 text-[clamp(68px,22vw,92px)] font-semibold leading-[1.15] ${crimson}`}>{c.percent}%</p>
                <p className="text-[11px] font-extrabold uppercase tracking-[0.24em] text-[#8E1B20]">Off your next purchase</p>
              </div>

              <div className="relative">
                <span className="absolute -left-3.5 -top-3.5 h-7 w-7 rounded-full bg-[#0D0A08]" />
                <span className="absolute -right-3.5 -top-3.5 h-7 w-7 rounded-full bg-[#0D0A08]" />
                <div className="mx-6 border-t-2 border-dashed border-[#C1272D]/45" />
              </div>

              <div className="px-5 pb-6 pt-5 sm:px-6">
                <p className="text-center text-[9.5px] font-bold uppercase tracking-[0.34em] text-[#6B5F55]">Privilege code</p>
                <button
                  type="button"
                  onClick={copy}
                  title="Tap to copy"
                  className="group relative mt-2 block w-full border-2 border-[#C1272D] p-1 cursor-pointer"
                >
                  <span className="absolute -left-[5px] top-1/2 h-2 w-2 -translate-y-1/2 rotate-45 bg-[#C1272D]" />
                  <span className="absolute -right-[5px] top-1/2 h-2 w-2 -translate-y-1/2 rotate-45 bg-[#C1272D]" />
                  <span style={display} className={`block whitespace-nowrap border border-[#C1272D]/40 py-3 font-semibold text-[#111111] ${codeSize(c.code.length)}`}>
                    {c.code}
                  </span>
                </button>
                <button
                  onClick={copy}
                  className="mx-auto mt-3 flex items-center gap-2 rounded-full bg-[#111111] px-5 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-[#FFFFFF] transition hover:bg-black cursor-pointer"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copied" : "Copy code"}
                </button>
                <ul className="mt-4 space-y-1.5 text-[clamp(10.5px,3.3vw,12.5px)] font-medium text-[#4A403A]">
                  {rules.map((r) => (
                    <li key={r} className="flex items-center justify-center gap-2">
                      <span className="h-1.5 w-1.5 shrink-0 rotate-45 bg-[#C1272D]" />
                      {r}
                    </li>
                  ))}
                </ul>
                {dead && (
                  <p className="mt-4 border border-[#8E1B20]/30 bg-[#8E1B20]/5 px-3 py-2 text-center text-[12.5px] font-bold text-[#8E1B20]">
                    {BANNER[c.status as keyof typeof BANNER]}
                  </p>
                )}
              </div>
            </section>

            <div className="mt-5 grid grid-cols-2 gap-2">
              {shop.phone && (
                <a
                  href={`tel:+91${shop.phone}`}
                  className="flex items-center justify-center gap-2 bg-gradient-to-b from-[#D32F36] to-[#9B1C21] py-3 text-[11px] font-extrabold uppercase tracking-[0.22em] text-white shadow-[0_10px_30px_-12px_rgba(193,39,45,.7)]"
                >
                  <Phone className="h-3.5 w-3.5" /> Call store
                </a>
              )}
              <button
                onClick={savePdf}
                disabled={saving}
                className={`flex items-center justify-center gap-2 border border-[#C1272D]/60 py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-[#FFFFFF] transition hover:bg-[#C1272D]/10 disabled:opacity-50 cursor-pointer ${shop.phone ? "" : "col-span-2"}`}
              >
                <Download className="h-3.5 w-3.5" /> {saving ? "Saving…" : "Save PDF"}
              </button>
            </div>
            <p className="mt-4 text-center text-[clamp(7.5px,2.2vw,9.5px)] font-semibold uppercase tracking-[0.12em] text-[#CFC4B8]">
              Present this code at the store or at checkout
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
