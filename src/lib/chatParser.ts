import { isAddress } from "viem";

export type ChatIntentKind =
  | "xray"
  | "gift"
  | "send"
  | "split"
  | "request"
  | "shield"
  | "unshield"
  | "help";

export interface ParsedChatIntent {
  kind: ChatIntentKind;
  headline: string;
  summary: string;
  amount: number;
  token: "USDC" | "USDT" | "WBNB";
  recipientLabel?: string;
  recipientAddress?: string;
  splitCount?: number;
  perPersonAmount?: number;
  memo?: string;
  channel?: "whatsapp" | "telegram" | "link";
  publicComparison: string;
  shieldedGuarantee: string;
  ctaLabel: string;
}

function extractToken(text: string): "USDC" | "USDT" | "WBNB" {
  const upper = text.toUpperCase();
  if (upper.includes("USDT")) return "USDT";
  if (upper.includes("WBNB") || /\bBNB\b/.test(upper)) return "WBNB";
  return "USDC";
}

function extractAmount(text: string, fallback = 25): number {
  const match = text.match(/\$?\s*(\d+(?:\.\d{1,4})?)\s*(?:usdc|usdt|wbnb|bnb|usd|dollars?)?/i);
  if (!match) return fallback;
  const n = Number(match[1]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function extractAddress(text: string): string | undefined {
  const match = text.match(/0x[a-fA-F0-9]{40}/);
  return match && isAddress(match[0]) ? match[0] : undefined;
}

function extractHandle(text: string): string | undefined {
  const match = text.match(/@([a-zA-Z0-9_.-]{2,28})/);
  if (match) return `@${match[1]}`;
  const toMatch = text.match(/\bto\s+([A-Z][a-z]+)\b/);
  return toMatch ? toMatch[1] : undefined;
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
  const handle = extractHandle(text);
  const memo = extractMemo(text);
  const channel: "whatsapp" | "telegram" | "link" = lower.includes("whatsapp")
    ? "whatsapp"
    : lower.includes("telegram")
      ? "telegram"
      : "link";

  // 1. Wallet X-Ray / audit
  if (
    addr &&
    (lower.includes("audit") ||
      lower.includes("check") ||
      lower.includes("x-ray") ||
      lower.includes("xray") ||
      lower.includes("scan") ||
      lower.includes("expose") ||
      lower.includes("privacy") ||
      lower.length <= 48)
  ) {
    return {
      kind: "xray",
      headline: "Live BNB Wallet X-Ray",
      summary: `Inspect public balances, tx footprint, and exposure score for ${addr.slice(0, 6)}...${addr.slice(-4)} on BNB Smart Chain.`,
      amount: 0,
      token,
      recipientAddress: addr,
      publicComparison: "BscScan exposes full token balances, counterparty links, and timing patterns.",
      shieldedGuarantee: "GioPay shows exactly what leaks today and lets you shield in one tap with AnomaPay.",
      ctaLabel: "Run Live X-Ray",
    };
  }

  // 2. Group Split
  if (lower.includes("split") || lower.includes("group") || lower.includes("friends") || lower.includes("dinner")) {
    const amount = extractAmount(text, 100);
    const peopleMatch = text.match(/(?:across|between|among|for|with|by)\s+(\d{1,2})\s*(?:friends|people|folks|ways|members|users)?/i);
    const splitCount = Math.min(12, Math.max(2, peopleMatch ? Number(peopleMatch[1]) : 4));
    const perPersonAmount = Number((amount / splitCount).toFixed(2));

    return {
      kind: "split",
      headline: `Private ${splitCount}-Way Group Split`,
      summary: `Split ${amount} ${token} (${perPersonAmount} ${token} each) in one atomic multi-receiver AnomaPay intent.`,
      amount,
      token,
      splitCount,
      perPersonAmount,
      memo: memo || "Group split",
      channel,
      publicComparison: `Standard Splitwise-on-chain leaks everyone's main wallet balance across ${splitCount} separate public transfers.`,
      shieldedGuarantee: "ParametersDraftResolver bundles all recipients into one shielded ARM action with private claim links.",
      ctaLabel: `Create ${splitCount} Private Links`,
    };
  }

  // 3. Gift Envelope
  if (lower.includes("gift") || lower.includes("envelope") || lower.includes("red packet") || lower.includes("whatsapp") || lower.includes("telegram")) {
    const amount = extractAmount(text, 25);
    return {
      kind: "gift",
      headline: `Encrypted ${amount} ${token} Gift Envelope`,
      summary: `Seal ${amount} ${token} inside an AES-256-GCM AnomaPay claim link ready for ${channel === "whatsapp" ? "WhatsApp" : channel === "telegram" ? "Telegram" : "chat"}.`,
      amount,
      token,
      recipientLabel: handle || "Private Recipient",
      memo: memo || "A private gift via GioPay",
      channel,
      publicComparison: "Direct crypto transfers expose your wallet balance and history to the receiver immediately.",
      shieldedGuarantee: "Encrypted payload reveals zero sender wallet history; receiver claims to their own Anoma Pay Address.",
      ctaLabel: "Seal & Share Envelope",
    };
  }

  // 4. Request / Tip
  if (lower.includes("request") || lower.includes("invoice") || lower.includes("tip") || lower.includes("charge") || lower.includes("link")) {
    const amount = extractAmount(text, 35);
    return {
      kind: "request",
      headline: `Private Payment Request (${amount} ${token})`,
      summary: `Generate a shareable GioPay payment link & QR backed by your 135-byte Anoma Pay Address.`,
      amount,
      token,
      memo: memo || "Private payment request",
      channel,
      publicComparison: "Sharing a public 0x invoice address lets clients see every other client paying you.",
      shieldedGuarantee: "Your 135-byte Pay Address encrypts incoming resources so clients never see your treasury or other payers.",
      ctaLabel: "Generate Request Link",
    };
  }

  // 5. Unshield / Withdraw
  if (lower.includes("unshield") || lower.includes("withdraw") || lower.includes("cash out")) {
    const amount = extractAmount(text, 20);
    return {
      kind: "unshield",
      headline: `Unshield ${amount} ${token} to BNB Wallet`,
      summary: `Burn shielded AnomaPay resources and unwrap ${amount} ${token} back to a public BNB address.`,
      amount,
      token,
      recipientAddress: addr,
      publicComparison: "Without shielded pools, every deposit and withdrawal is trivially linked 1-to-1.",
      shieldedGuarantee: "ARM burn proof releases funds via the BSC Protocol Adapter without exposing your remaining shielded balance.",
      ctaLabel: "Preview Unshield Proof",
    };
  }

  // 6. Shield / Deposit
  if (lower.includes("shield") || lower.includes("deposit") || lower.includes("hide") || lower.includes("private vault")) {
    const amount = extractAmount(text, 50);
    return {
      kind: "shield",
      headline: `Shield ${amount} ${token} into GioPay Vault`,
      summary: `Mint an encrypted AnomaPay resource for ${amount} ${token} bound to your Passkey 4-key vault.`,
      amount,
      token,
      publicComparison: "Funds sitting in a public BSC wallet are continuously tracked by analytics and counterparties.",
      shieldedGuarantee: "TransferLogic.createMintResources creates a persistent encrypted commitment only your nullifier key can spend.",
      ctaLabel: `Shield ${amount} ${token}`,
    };
  }

  // 7. Direct Private Send
  if (lower.includes("send") || lower.includes("pay") || lower.includes("transfer")) {
    const amount = extractAmount(text, 25);
    return {
      kind: "send",
      headline: `Shielded Transfer (${amount} ${token})`,
      summary: `Send ${amount} ${token} privately to ${handle || "recipient"} with gas abstracted in ${token}.`,
      amount,
      token,
      recipientLabel: handle || "Recipient Pay Address",
      memo: memo || "Private transfer",
      channel,
      publicComparison: "Public ERC-20 transfer logs sender, receiver, and exact amount permanently on BscScan.",
      shieldedGuarantee: "AnomaPay hides sender, receiver, and amount behind a Risc0 ZK proof with zero native BNB needed.",
      ctaLabel: `Confirm ${amount} ${token} Send`,
    };
  }

  return {
    kind: "help",
    headline: "Try a Plain-English Privacy Command",
    summary:
      "Ask GioPay to audit any BNB address, shield stablecoins, split a bill across friends, or create a WhatsApp/Telegram gift envelope.",
    amount: 25,
    token: "USDC",
    publicComparison: "No crypto jargon or manual gas math needed.",
    shieldedGuarantee: "All command parsing runs 100% locally in your browser — zero prompts sent to third-party servers.",
    ctaLabel: "Try Example",
  };
}

export const CHAT_SUGGESTIONS = [
  "Split $120 USDT across 4 friends for dinner on WhatsApp",
  "Create a $25 USDC gift envelope for Telegram",
  "Shield 50 USDC into my private vault",
  "Request $40 USDC for freelance design",
  "Audit 0x8894E0a0c962CB723c1976a4421c95949bE2D4E3",
];
