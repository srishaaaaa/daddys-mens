"use server";

import { requireAdmin, requireStaff } from "@/lib/auth";
import { passcodeMatches, setPasscode, type PasscodeRole } from "@/lib/passcodes";
import { run } from "@/lib/actionResult";
import { getShopProfile, getShopSettings, savePrograms, saveShopSettings, type ProgramMode, type ProgramPriority, type ShopSettings } from "@/lib/shopSettings";
import { getConfig as getLoyaltyConfig, saveConfig as saveLoyaltyConfig } from "@/lib/loyalty/server";

export async function getShopSettingsAction() {
  await requireAdmin();
  return getShopSettings();
}
/** Shop name, phone, address and website address — what customers see on bills, coupons and messages. */
export async function getShopProfileAction() {
  await requireStaff();
  return getShopProfile();
}
export async function saveShopSettingsAction(s: Partial<ShopSettings>) {
  const role = await requireAdmin();
  return run(async () => {
    const saved = await saveShopSettings(s);
    const loyaltyOn = saved.programMode === "loyalty" || saved.programMode === "both";
    const cfg = await getLoyaltyConfig();
    if (cfg.enabled !== loyaltyOn) await saveLoyaltyConfig(cfg, `Settings → Programmes: ${saved.programMode}`, String(role), loyaltyOn);
    return saved;
  });
}

/** Membership / loyalty on-off from the billing header; keeps the loyalty engine's own switch in step. */
export async function saveProgramsAction(mode: ProgramMode, priority: ProgramPriority) {
  const role = await requireAdmin();
  return run(async () => {
    const saved = await savePrograms(mode, priority);
    const loyaltyOn = saved.mode === "loyalty" || saved.mode === "both";
    const cfg = await getLoyaltyConfig();
    if (cfg.enabled !== loyaltyOn) await saveLoyaltyConfig(cfg, `Billing → programme switch: ${saved.mode}`, String(role), loyaltyOn);
    return saved;
  });
}

/** Change the admin or staff passcode. The current admin passcode must be entered again to confirm. */
export async function changePasscodeAction(
  role: PasscodeRole,
  currentAdminPasscode: string,
  next: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireAdmin();
  if (!(await passcodeMatches("admin", currentAdminPasscode))) return { ok: false, error: "The current admin passcode isn't right." };
  try {
    await setPasscode(role === "admin" ? "admin" : "staff", next);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not change the passcode." };
  }
}
