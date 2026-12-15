import { Cinzel, Cormorant_Garamond } from "next/font/google";

/** The italic line on the coupon a customer receives (web page and PDF). */
export const couponSerif = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["500", "600"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-coupon",
});

/** Shop name, percentage and code. Its digits all stand at full height, so a code like VNEL826 reads evenly. */
export const couponDisplay = Cinzel({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  display: "swap",
  variable: "--font-coupon-display",
});
