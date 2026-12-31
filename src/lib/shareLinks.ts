import type { Address, Hex } from "viem";
import type { MainnetTokenSymbol } from "./bsc";

export interface ClaimEnvelopeLink {
  v: 2;
  kind: "gift" | "split";
  id: string;
  amount: string;
  token: MainnetTokenSymbol;
  memo: string;
  senderAlias: string;
  stealthAddress: Address;
  fundingTxHash: Hex;
  slotIndex?: number;
  totalSlots?: number;
  ciphertext: string; // Real @anomaorg/anoma-app-sdk aesEncrypt of ephemeral key
  linkSecretHex: Hex;
  actionDigest: string;
  createdAt: string;
}

export interface PaymentRequestLink {
  v: 2;
  handle: string;
  payAddress: string; // Real 135-byte Base64URL Anoma Pay Address
  stealthEvmAddress: Address; // Isolated Passkey Vault BSC Mainnet receive address
  amount?: string;
  token: MainnetTokenSymbol;
  memo: string;
}

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(b64u: string): string {
  const padded =
    b64u.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64u.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function encodeClaimLink(origin: string, payload: ClaimEnvelopeLink): string {
  return `${origin}/?claim=${toBase64Url(JSON.stringify(payload))}`;
}

export function decodeClaimLink(param: string): ClaimEnvelopeLink | null {
  try {
    const parsed = JSON.parse(fromBase64Url(param)) as ClaimEnvelopeLink;
    if (
      parsed &&
      parsed.v === 2 &&
      parsed.ciphertext &&
      parsed.linkSecretHex &&
      parsed.stealthAddress
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function encodeRequestLink(
  origin: string,
  payload: PaymentRequestLink
): string {
  return `${origin}/?pay=${toBase64Url(JSON.stringify(payload))}`;
}

export function decodeRequestLink(param: string): PaymentRequestLink | null {
  try {
    const parsed = JSON.parse(fromBase64Url(param)) as PaymentRequestLink;
    if (parsed && parsed.v === 2 && parsed.payAddress && parsed.stealthEvmAddress) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function buildWhatsAppShareUrl(message: string, link: string): string {
  return `https://wa.me/?text=${encodeURIComponent(`${message}\n\n${link}`)}`;
}

export function buildTelegramShareUrl(message: string, link: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(message)}`;
}

export interface TelegramWebAppInfo {
  isTelegram: boolean;
  username?: string;
  firstName?: string;
  colorScheme?: "light" | "dark";
  platform?: string;
  haptic: (style?: "light" | "medium" | "heavy") => void;
}

interface RawTelegramWebApp {
  ready?: () => void;
  expand?: () => void;
  colorScheme?: "light" | "dark";
  platform?: string;
  initDataUnsafe?: {
    user?: {
      username?: string;
      first_name?: string;
    };
  };
  HapticFeedback?: {
    impactOccurred?: (style: "light" | "medium" | "heavy") => void;
  };
}

export function initTelegramMiniApp(): TelegramWebAppInfo {
  if (typeof window === "undefined") {
    return { isTelegram: false, haptic: () => {} };
  }
  const tg = (window as unknown as { Telegram?: { WebApp?: RawTelegramWebApp } })
    .Telegram?.WebApp;
  if (!tg || (!tg.initDataUnsafe?.user && !tg.platform)) {
    return { isTelegram: false, haptic: () => {} };
  }
  try {
    tg.ready?.();
    tg.expand?.();
  } catch {
    // Ignore outside Telegram
  }
  return {
    isTelegram: true,
    username: tg.initDataUnsafe?.user?.username,
    firstName: tg.initDataUnsafe?.user?.first_name,
    colorScheme: tg.colorScheme,
    platform: tg.platform,
    haptic: (style = "light") => {
      try {
        tg.HapticFeedback?.impactOccurred?.(style);
      } catch {
        // No-op
      }
    },
  };
}
