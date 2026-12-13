import { Cormorant_Garamond } from "next/font/google";

/** The serif used on the coupon a customer receives (web page and PDF). */
export const couponSerif = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-coupon",
});
