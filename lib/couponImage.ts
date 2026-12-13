/* Draws the luxury coupon (ink, gold and ivory) onto a canvas (for "Save as image") and wraps it in a PDF (for "Generate & share PDF").
   Browser only. No libraries: the PDF is one page holding the coupon as a JPEG. */

export type CouponArt = {
  code: string;
  percent: number;
  minOrder: number;
  expiresAt: string | null;
  customerName?: string;
  /** shown on the image; defaults are the shop's original details */
  shopName?: string;
  tagline?: string;
  phone?: string;
  /** serif font family for headings (the page passes its loaded web font) */
  serif?: string;
};
const fmtDate = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return `${day}/${m}/${y}`;
};

export const couponRules = (c: Pick<CouponArt, "minOrder" | "expiresAt">) => [
  c.minOrder ? `Valid on purchases of ₹${c.minOrder.toLocaleString("en-IN")} or more` : "No minimum purchase",
  c.expiresAt ? `Valid till ${fmtDate(c.expiresAt)}` : "No expiry date",
  "Discount applies to the item value only",
];

const GOLD = "#C9A25C";
const INK = "#0D0A08";

export async function drawCouponCanvas(c: CouponArt): Promise<HTMLCanvasElement> {
  const serif = `${c.serif ? `${c.serif}, ` : ""}Georgia, "Times New Roman", serif`;
  const sans = `"Helvetica Neue", Arial, sans-serif`;
  try {
    await Promise.all([document.fonts?.load(`600 60px ${serif}`), document.fonts?.load(`italic 500 40px ${serif}`)]);
  } catch {}
  const W = 1080;
  const H = 1350;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!;
  const cx = W / 2;

  // Letter-spaced text, centred on x.
  const spaced = (t: string, x: number, y: number, gap: number) => {
    const chars = [...t];
    const widths = chars.map((ch) => g.measureText(ch).width);
    let at = x - (widths.reduce((a, b) => a + b, 0) + gap * (chars.length - 1)) / 2;
    g.textAlign = "left";
    chars.forEach((ch, i) => {
      g.fillText(ch, at, y);
      at += widths[i] + gap;
    });
    g.textAlign = "center";
    return widths.reduce((a, b) => a + b, 0) + gap * (chars.length - 1);
  };
  const goldFill = (y0: number, y1: number) => {
    const gr = g.createLinearGradient(0, y0, 0, y1);
    gr.addColorStop(0, "#F1DDA8");
    gr.addColorStop(0.55, "#D4AF6A");
    gr.addColorStop(1, "#A97C35");
    return gr;
  };
  const diamond = (x: number, y: number, r: number, fill = GOLD) => {
    g.beginPath();
    g.moveTo(x, y - r);
    g.lineTo(x + r, y);
    g.lineTo(x, y + r);
    g.lineTo(x - r, y);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  };

  // Background: deep ink with a warm glow from the top.
  g.fillStyle = INK;
  g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(cx, -80, 40, cx, -80, 1000);
  glow.addColorStop(0, "rgba(201,162,92,0.22)");
  glow.addColorStop(1, "rgba(201,162,92,0)");
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);

  // Double gold frame with diamonds at the corners.
  g.strokeStyle = GOLD;
  g.lineWidth = 2;
  g.strokeRect(34, 34, W - 68, H - 68);
  g.globalAlpha = 0.45;
  g.lineWidth = 1;
  g.strokeRect(48, 48, W - 96, H - 96);
  g.globalAlpha = 1;
  for (const [x, y] of [[48, 48], [W - 48, 48], [48, H - 48], [W - 48, H - 48]]) diamond(x, y, 9);

  // Logo in a gold ring (skipped quietly if it can't be loaded).
  try {
    const img = new Image();
    img.src = "/logo.png";
    await img.decode();
    g.save();
    g.beginPath();
    g.arc(cx, 128, 46, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = "#FFFFFF";
    g.fillRect(cx - 46, 82, 92, 92);
    g.drawImage(img, cx - 42, 86, 84, 84);
    g.restore();
    g.beginPath();
    g.arc(cx, 128, 52, 0, Math.PI * 2);
    g.strokeStyle = GOLD;
    g.lineWidth = 2;
    g.stroke();
  } catch {}

  g.textAlign = "center";
  g.textBaseline = "alphabetic";
  g.font = `600 58px ${serif}`;
  g.fillStyle = goldFill(190, 240);
  spaced((c.shopName ?? "Daddy's Home").toUpperCase().slice(0, 24), cx, 238, 10);
  g.font = `500 19px ${sans}`;
  g.fillStyle = "#B9A27A";
  const tw = spaced((c.tagline ?? "Premium Menswear & Accessories").toUpperCase().slice(0, 40), cx, 278, 6);
  g.strokeStyle = "rgba(201,162,92,0.6)";
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(cx - tw / 2 - 90, 272);
  g.lineTo(cx - tw / 2 - 24, 272);
  g.moveTo(cx + tw / 2 + 24, 272);
  g.lineTo(cx + tw / 2 + 90, 272);
  g.stroke();

  // The ticket: ivory, with notches and a perforation between the offer and the code.
  const x = 110, y = 330, w = W - 220, h = 830, cut = y + 440;
  g.save();
  g.beginPath();
  g.roundRect(x, y, w, h, 26);
  g.clip();
  const ivory = g.createLinearGradient(0, y, 0, y + h);
  ivory.addColorStop(0, "#FBF7EE");
  ivory.addColorStop(1, "#F1E8D6");
  g.fillStyle = ivory;
  g.fillRect(x, y, w, h);
  g.strokeStyle = "rgba(169,124,53,0.35)";
  g.lineWidth = 1.5;
  g.strokeRect(x + 18, y + 18, w - 36, h - 36);
  g.restore();
  g.fillStyle = INK;
  for (const nx of [x, x + w]) {
    g.beginPath();
    g.arc(nx, cut, 28, 0, Math.PI * 2);
    g.fill();
  }
  g.setLineDash([10, 10]);
  g.strokeStyle = "rgba(169,124,53,0.55)";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x + 44, cut);
  g.lineTo(x + w - 44, cut);
  g.stroke();
  g.setLineDash([]);

  // Offer
  g.font = `600 20px ${sans}`;
  g.fillStyle = "#8A6A2E";
  spaced("AN EXCLUSIVE PRIVILEGE", cx, y + 92, 7);
  g.font = `italic 500 44px ${serif}`;
  g.fillStyle = "#3A2A1A";
  g.fillText(c.customerName ? `for ${c.customerName.slice(0, 26)}` : "reserved for you", cx, y + 148);
  g.font = `600 236px ${serif}`;
  g.fillStyle = goldFill(y + 180, y + 350);
  g.fillText(`${c.percent}%`, cx, y + 350);
  g.font = `700 30px ${sans}`;
  g.fillStyle = "#6E1218";
  spaced("OFF YOUR NEXT PURCHASE", cx, y + 404, 9);

  // Code
  g.font = `600 18px ${sans}`;
  g.fillStyle = "#8A6A2E";
  spaced("PRIVILEGE CODE", cx, cut + 70, 8);
  const bx = x + 110, bw = w - 220, by = cut + 92, bh = 118;
  g.strokeStyle = GOLD;
  g.lineWidth = 2;
  g.strokeRect(bx, by, bw, bh);
  g.strokeStyle = "rgba(169,124,53,0.4)";
  g.lineWidth = 1;
  g.strokeRect(bx + 8, by + 8, bw - 16, bh - 16);
  diamond(bx, by + bh / 2, 7);
  diamond(bx + bw, by + bh / 2, 7);
  let size = 74;
  g.font = `600 ${size}px ${serif}`;
  while (size > 40 && [...c.code].reduce((n, ch) => n + g.measureText(ch).width, 0) + 12 * (c.code.length - 1) > bw - 60) {
    size -= 4;
    g.font = `600 ${size}px ${serif}`;
  }
  g.fillStyle = "#1A1410";
  spaced(c.code, cx, by + bh / 2 + size * 0.34, 12);

  g.font = `500 23px ${sans}`;
  couponRules(c).forEach((r, i) => {
    const ry = cut + 278 + i * 40;
    g.fillStyle = "#5A4A38";
    g.fillText(r, cx + 12, ry);
    diamond(cx + 12 - g.measureText(r).width / 2 - 20, ry - 8, 5);
  });

  // Footer
  g.font = `600 17px ${sans}`;
  g.fillStyle = "#B9A27A";
  spaced("PRESENT THIS CODE AT THE STORE OR AT CHECKOUT", cx, 1218, 4);
  const ph = c.phone ?? "8056642706";
  if (ph) {
    g.font = `500 30px ${serif}`;
    g.fillStyle = goldFill(1240, 1275);
    spaced(`+91 ${ph.slice(0, 5)} ${ph.slice(5)}`, cx, 1270, 3);
  }
  return cv;
}

/** A one-page PDF holding the canvas as a JPEG. */
export function canvasToPdf(cv: HTMLCanvasElement): Blob {
  const jpegB64 = cv.toDataURL("image/jpeg", 0.92).split(",")[1];
  const bin = atob(jpegB64);
  const jpeg = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) jpeg[i] = bin.charCodeAt(i);

  const pw = 432; // points; 4:5 like the image
  const ph = 540;
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let len = 0;
  const push = (b: Uint8Array) => {
    chunks.push(b);
    len += b.length;
  };
  const text = (t: string) => push(enc.encode(t));
  const obj = (n: number, body: string) => {
    offsets[n] = len;
    text(`${n} 0 obj\n${body}\nendobj\n`);
  };

  text("%PDF-1.4\n");
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>`);
  const content = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
  obj(4, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  offsets[5] = len;
  text(`5 0 obj\n<< /Type /XObject /Subtype /Image /Width ${cv.width} /Height ${cv.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
  push(jpeg);
  text("\nendstream\nendobj\n");
  const xref = len;
  text(`xref\n0 6\n0000000000 65535 f \n`);
  for (let n = 1; n <= 5; n++) text(`${String(offsets[n]).padStart(10, "0")} 00000 n \n`);
  text(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);

  const out = new Uint8Array(len);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return new Blob([out], { type: "application/pdf" });
}

/** Opens the phone's share sheet with the PDF when it can; otherwise downloads it. */
export async function sharePdf(file: File, text: string): Promise<"shared" | "downloaded" | "cancelled"> {
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], text });
      return "shared";
    } catch (e) {
      if ((e as Error).name === "AbortError") return "cancelled";
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return "downloaded";
}
