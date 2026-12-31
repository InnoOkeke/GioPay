import { isAddress } from "viem";
import type { MainnetTokenSymbol } from "./bsc";

export type ChatIntentKind =
  | "xray"
  | "gift"
  | "send"
  | "split"
  | "request"
  | "deposit"
  | "withdraw"
  | "help";

export interface ParsedChatIntent {
  kind: ChatIntentKind;
  headline: string;
  summary: string;
  amount: string;
  token: MainnetTokenSymbol;
  recipientLabel?: string;
  recipientAddress?: string;
  splitCount?: number;
  perPersonAmount?: string;
  memo?: string;
  channel?: "whatsapp" | "telegram" | "link";
  publicComparison: string;
  shieldedGuarantee: string;
  ctaLabel: string;
}

function extractToken(text: string): MainnetTokenSymbol {
  const upper = text.toUpperCase();
  if (upper.includes("USDT")) return "USDT";
  if (upper.includes("USDC")) return "USDC";
  if (upper.includes("WBNB")) return "WBNB";
  return "BNB";
}

function extractAmount(text: string, token: MainnetTokenSymbol): string {
  const match = text.match(/\$?\s*(\d+(?:\.\d{1,6})?)\s*(?:usdc|usdt|wbnb|bnb|usd)?/i);
  if (match && Number(match[1]) > 0) return match[1];
  return token === "BNB" || token === "WBNB" ? "0.002" : "5";
}

function extractAddress(text: string): string | undefined {
  const match = text.match(/0x[a-fA-F0-9]{40}/);
  return match && isAddress(match[0]) ? match[0] : undefined;
}

function extractMemo(text: string): string | undefined {
  const m = text.match(/\b(?:for|note|memo)\s+["']?([^"'\n,.!?]{2,48})["']?/i);
  return m ? m[1].trim() : undefined;
}

export function parseChatCommand(rawInput: string): ParsedChatIntent {
  const text = rawInput.trim();
  const lower = text.toLowerCase();
  const token = extractToken(text);
  const addr = extractAddress(text);
  const memo = extractMemo(text);
  const channel: "whatsapp" | "telegram" | "link" = lower.includes("whatsapp")
    ? "whatsapp"
    : lower.includes("telegram")
      ? "telegram"
      : "link";

  if (
    lower.includes("audit") ||
    lower.includes("x-ray") ||
    lower.includes("xray") ||
    lower.includes("scan") ||
    lower.includes("exposure") ||
    (addr && lower.length <= 52)
  ) {
    return {
      kind: "xray",
      headline: "Live BSC Mainnet Wallet X-Ray",
      summary: addr
        ? `Query real BSC Mainnet balances, Chainlink USD value, and tx footprint for ${addr.slice(0, 6)}...${addr.slice(-4)}.`
        : "Query real BSC Mainnet exposure for your connected wallet.",
      amount: "0",
      token,
      recipientAddress: addr,
      publicComparison:
        "BscScan exposes full token balances, counterparty links, and timing patterns.",
      shieldedGuarantee:
        "GioPay shows real mainnet exposure and lets you route funds through isolated stealth vaults and AnomaPay.",
      ctaLabel: "Run Live Mainnet X-Ray",
    };
  }

  if (
    lower.includes("split") ||
    lower.includes("group") ||
    lower.includes("friends") ||
    lower.includes("dinner")
  ) {
    const amount = extractAmount(text, token);
    const peopleMatch = text.match(
      /(?:across|between|among|for|with|by)\s+(\d{1,2})\s*(?:friends|people|folks|ways|members|users)?/i
    );
    const splitCount = Math.min(6, Math.max(2, peopleMatch ? Number(peopleMatch[1]) : 3));
    const perPersonAmount = Number((Number(amount) / splitCount).toFixed(6)).toString();

    return {
      kind: "split",
      headline: `BSC Mainnet ${splitCount}-Way Private Split`,
      summary: `Fund ${splitCount} isolated stealth claim envelopes (${perPersonAmount} ${token} each, total ${amount} ${token}) on BNB Smart Chain Mainnet.`,
      amount,
      token,
      splitCount,
      perPersonAmount,
      memo: memo || "Group split",
      channel,
      publicComparison:
        "Paying friends directly on-chain links every friend's main wallet to your wallet permanently.",
      shieldedGuarantee:
        "Each share funds a fresh AES-GCM sealed stealth address + ARM ActionTree commitment so friends sweep to any wallet.",
      ctaLabel: `Fund ${splitCount} Mainnet Split Links`,
    };
  }

  if (
    lower.includes("gift") ||
    lower.includes("envelope") ||
    lower.includes("whatsapp") ||
    lower.includes("telegram")
  ) {
    const amount = extractAmount(text, token);
    return {
      kind: "gift",
      headline: `BSC Mainnet ${amount} ${token} Gift Envelope`,
      summary: `Fund a real ephemeral stealth address with ${amount} ${token} on BSC Mainnet and seal the claim key using AnomaPay AES-256-GCM.`,
      amount,
      token,
      memo: memo || "Private gift via GioPay",
      channel,
      publicComparison:
        "Direct mainnet transfers expose your main balance and history to the recipient immediately.",
      shieldedGuarantee:
        "Recipient sweeps real mainnet funds from the isolated stealth address into any fresh wallet or Passkey Vault.",
      ctaLabel: `Fund ${amount} ${token} Gift on Mainnet`,
    };
  }

  if (
    lower.includes("request") ||
    lower.includes("invoice") ||
    lower.includes("tip") ||
    lower.includes("link")
  ) {
    const amount = extractAmount(text, token);
    return {
      kind: "request",
      headline: `Private Payment Request (${amount} ${token})`,
      summary:
        "Generate a shareable BSC Mainnet request link & QR backed by your isolated Passkey Vault address and 135-byte AnomaPay Pay Address.",
      amount,
      token,
      memo: memo || "Private payment request",
      channel,
      publicComparison:
        "Sharing your main 0x wallet lets clients monitor all other incoming payments and balances.",
      shieldedGuarantee:
        "Payments land in your isolated Passkey Vault address, keeping your main wallet unexposed.",
      ctaLabel: "Generate Request & QR Link",
    };
  }

  if (lower.includes("withdraw") || lower.includes("sweep") || lower.includes("cash out")) {
    const amount = extractAmount(text, token);
    return {
      kind: "withdraw",
      headline: `Withdraw ${amount} ${token} From Passkey Vault`,
      summary: `Broadcast a real BSC Mainnet transfer of ${amount} ${token} from your Passkey Vault${addr ? ` to ${addr.slice(0, 6)}...${addr.slice(-4)}` : ""}.`,
      amount,
      token,
      recipientAddress: addr,
      publicComparison: "Direct wallet reuse links all deposits and withdrawals.",
      shieldedGuarantee: "Sign directly from your isolated Passkey Vault on BSC Mainnet.",
      ctaLabel: `Withdraw ${amount} ${token} on Mainnet`,
    };
  }

  if (lower.includes("deposit") || lower.includes("fund") || lower.includes("shield")) {
    const amount = extractAmount(text, token);
    return {
      kind: "deposit",
      headline: `Deposit ${amount} ${token} Into GioPay Vault`,
      summary: `Send real ${amount} ${token} from your connected wallet to your Passkey Vault on BSC Mainnet.`,
      amount,
      token,
      publicComparison: "Keeping spending money in your primary wallet exposes your entire net worth.",
      shieldedGuarantee: "Funds move on-chain to your isolated Passkey Vault with full self-custodial backup.",
      ctaLabel: `Deposit ${amount} ${token} on Mainnet`,
    };
  }

  if ((lower.includes("send") || lower.includes("pay") || lower.includes("transfer")) && addr) {
    const amount = extractAmount(text, token);
    return {
      kind: "send",
      headline: `Send ${amount} ${token} on BSC Mainnet`,
      summary: `Broadcast a real BSC Mainnet transfer of ${amount} ${token} to ${addr.slice(0, 6)}...${addr.slice(-4)}.`,
      amount,
      token,
      recipientAddress: addr,
      memo: memo || "Mainnet transfer",
      publicComparison: "Standard wallet transfer executed directly on BNB Smart Chain Mainnet.",
      shieldedGuarantee: "Use Gift Envelope or Vault isolation when you want to break sender-receiver wallet linkage.",
      ctaLabel: `Send ${amount} ${token} on Mainnet`,
    };
  }

  return {
    kind: "help",
    headline: "Real BNB Smart Chain Mainnet Commands",
    summary:
      "Connect your wallet and type a real mainnet action — like creating a 0.002 BNB gift envelope for WhatsApp, splitting 5 USDT across 2 friends, or auditing your wallet exposure.",
    amount: "0",
    token: "BNB",
    publicComparison: "Every action executes live on BNB Smart Chain Mainnet (Chain ID 56).",
    shieldedGuarantee: "Zero simulated balances. All command parsing runs locally in your browser.",
    ctaLabel: "Try Example",
  };
}

export const CHAT_SUGGESTIONS = [
  "Create a 0.002 BNB gift envelope for WhatsApp",
  "Split 0.004 BNB across 2 friends for coffee",
  "Deposit 0.005 BNB into my vault",
  "Request 5 USDT for freelance work",
  "Scan my wallet exposure on BNB Mainnet",
];
