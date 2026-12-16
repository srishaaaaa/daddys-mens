/* Draws the luxury coupon (the shop's black, red and ivory) onto a canvas (for "Save as image") and wraps it in a PDF (for "Generate & share PDF").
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
  /** family for the shop name, percentage and code */
  display?: string;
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

const RED = "#C1272D";
const INK = "#0D0A08";

export async function drawCouponCanvas(c: CouponArt): Promise<HTMLCanvasElement> {
  const serif = `${c.serif ? `${c.serif}, ` : ""}Georgia, "Times New Roman", serif`;
  const display = `${c.display ? `${c.display}, ` : ""}${serif}`;
  const sans = `Poppins, "Helvetica Neue", Arial, sans-serif`;
  try {
    await Promise.all([document.fonts?.load(`600 60px ${display}`), document.fonts?.load(`italic 500 40px ${serif}`), ...[500, 600, 700].map((w) => document.fonts?.load(`${w} 20px Poppins`))]);
  } catch {}
  const W = 1080;
  const H = 1350;
  const cv = document.createElement("canvas");
  // Drawn at twice the size so it stays sharp when zoomed or printed.
  cv.width = W * 2;
  cv.height = H * 2;
  const g = cv.getContext("2d")!;
  g.scale(2, 2);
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
  const fade = (y0: number, y1: number, ...stops: string[]) => {
    const gr = g.createLinearGradient(0, y0, 0, y1);
    stops.forEach((color, i) => gr.addColorStop(i / (stops.length - 1), color));
    return gr;
  };
  const diamond = (x: number, y: number, r: number, fill = RED) => {
    g.beginPath();
    g.moveTo(x, y - r);
    g.lineTo(x + r, y);
    g.lineTo(x, y + r);
    g.lineTo(x - r, y);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  };

  // Background: deep ink with a red glow from the top.
  g.fillStyle = INK;
  g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(cx, -80, 40, cx, -80, 1000);
  glow.addColorStop(0, "rgba(193,39,45,0.42)");
  glow.addColorStop(1, "rgba(193,39,45,0)");
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);

  // Double red frame with diamonds at the corners.
  g.strokeStyle = RED;
  g.lineWidth = 2;
  g.strokeRect(34, 34, W - 68, H - 68);
  g.globalAlpha = 0.45;
  g.lineWidth = 1;
  g.strokeRect(48, 48, W - 96, H - 96);
  g.globalAlpha = 1;
  for (const [x, y] of [[48, 48], [W - 48, 48], [48, H - 48], [W - 48, H - 48]]) diamond(x, y, 9);

  // Logo in a red ring (skipped quietly if it can't be loaded).
  try {
    const img = new Image();
    img.src = "/logo.png";
    await img.decode();
    g.save();
    g.beginPath();
    g.arc(cx, 128, 50, 0, Math.PI * 2);
    g.clip();
    // the logo's own background is black, so let it fill the whole circle
    g.drawImage(img, cx - 52, 76, 104, 104);
    g.restore();
    g.beginPath();
    g.arc(cx, 128, 55, 0, Math.PI * 2);
    g.strokeStyle = RED;
    g.lineWidth = 2;
    g.stroke();
  } catch {}

  g.textAlign = "center";
  g.textBaseline = "alphabetic";
  // Largest size at which letter-spaced text fits the width.
  const fit = (t: string, max: number, from: number, gap: number) => {
    let px = from;
    g.font = `600 ${px}px ${display}`;
    while (px > 22 && [...t].reduce((n, ch) => n + g.measureText(ch).width, 0) + gap * (t.length - 1) > max) {
      px -= 2;
      g.font = `600 ${px}px ${display}`;
    }
    return px;
  };
  const shopName = (c.shopName ?? "Daddy's Home").toUpperCase();
  fit(shopName, W - 240, 54, 9);
  g.fillStyle = fade(196, 242, "#FFFFFF", "#DDD0C2");
  spaced(shopName, cx, 240, 9);
  g.font = `500 19px ${sans}`;
  g.fillStyle = "#CFC4B8";
  const tw = spaced((c.tagline ?? "Premium Menswear & Accessories").toUpperCase().slice(0, 40), cx, 278, 6);
  g.strokeStyle = "rgba(193,39,45,0.6)";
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
  g.strokeStyle = "rgba(193,39,45,0.35)";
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
  g.strokeStyle = "rgba(193,39,45,0.55)";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x + 44, cut);
  g.lineTo(x + w - 44, cut);
  g.stroke();
  g.setLineDash([]);

  // Offer
  g.font = `600 20px ${sans}`;
  g.fillStyle = "#6B5F55";
  spaced("AN EXCLUSIVE PRIVILEGE", cx, y + 92, 7);
  g.font = `italic 500 44px ${serif}`;
  g.fillStyle = "#2A2320";
  g.fillText(c.customerName ? `for ${c.customerName.slice(0, 26)}` : "reserved for you", cx, y + 148);
  g.font = `600 200px ${display}`;
  g.fillStyle = fade(y + 200, y + 350, "#E23A41", "#C1272D", "#8E1B20");
  g.fillText(`${c.percent}%`, cx, y + 350);
  g.font = `700 30px ${sans}`;
  g.fillStyle = "#8E1B20";
  spaced("OFF YOUR NEXT PURCHASE", cx, y + 404, 9);

  // Code
  g.font = `600 18px ${sans}`;
  g.fillStyle = "#6B5F55";
  spaced("PRIVILEGE CODE", cx, cut + 70, 8);
  const bx = x + 110, bw = w - 220, by = cut + 92, bh = 118;
  g.strokeStyle = RED;
  g.lineWidth = 2;
  g.strokeRect(bx, by, bw, bh);
  g.strokeStyle = "rgba(193,39,45,0.4)";
  g.lineWidth = 1;
  g.strokeRect(bx + 8, by + 8, bw - 16, bh - 16);
  diamond(bx, by + bh / 2, 7);
  diamond(bx + bw, by + bh / 2, 7);
  const gap = c.code.length > 12 ? 5 : 12;
  const size = fit(c.code, bw - 60, 66, gap);
  g.fillStyle = "#111111";
  spaced(c.code, cx, by + bh / 2 + size * 0.35, gap);

  g.font = `500 23px ${sans}`;
  couponRules(c).forEach((r, i) => {
    const ry = cut + 264 + i * 40;
    g.fillStyle = "#4A403A";
    g.fillText(r, cx + 12, ry);
    diamond(cx + 12 - g.measureText(r).width / 2 - 20, ry - 8, 5);
  });

  // Footer
  g.font = `600 17px ${sans}`;
  g.fillStyle = "#CFC4B8";
  spaced("PRESENT THIS CODE AT THE STORE OR AT CHECKOUT", cx, 1218, 4);
  const ph = c.phone ?? "8056642706";
  if (ph) {
    g.font = `500 27px ${display}`;
    g.fillStyle = "#FFFFFF";
    spaced(`+91 ${ph.slice(0, 5)} ${ph.slice(5)}`, cx, 1270, 3);
  }
  return cv;
}

/** A one-page PDF holding the canvas as a JPEG. */
export function canvasToPdf(cv: HTMLCanvasElement): Blob {
  const jpegB64 = cv.toDataURL("image/jpeg", 0.95).split(",")[1];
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
