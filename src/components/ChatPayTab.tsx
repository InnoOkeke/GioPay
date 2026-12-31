"use client";

import { useState } from "react";
import {
  ArrowUp,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  MessageCircle,
  Send,
  Sparkles,
} from "lucide-react";
import {
  CHAT_SUGGESTIONS,
  parseChatCommand,
  type ParsedChatIntent,
} from "@/lib/chatParser";
import {
  executeShieldMint,
  executeShieldedTransferOrSplit,
  executeUnshieldBurn,
  type ShieldedBalances,
  type ShieldedReceipt,
  type VaultSession,
} from "@/lib/anomaEngine";
import { auditBnbWallet, type WalletXRayReport } from "@/lib/bsc";
import {
  buildTelegramShareUrl,
  buildWhatsAppShareUrl,
  encodeClaimLink,
  encodeRequestLink,
  type ClaimEnvelopeLink,
  type PaymentRequestLink,
} from "@/lib/shareLinks";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  intent?: ParsedChatIntent;
  executed?: boolean;
  resultNote?: string;
  shareUrl?: string;
  shareText?: string;
  claimPayload?: ClaimEnvelopeLink;
  payPayload?: PaymentRequestLink;
}

interface ChatPayTabProps {
  balances: ShieldedBalances;
  onEnsureVault: () => Promise<VaultSession>;
  onRecordReceipt: (
    receipt: ShieldedReceipt,
    deltaToken?: { token: "USDC" | "USDT" | "WBNB"; delta: number }
  ) => void;
  onXRayComplete: (report: WalletXRayReport) => void;
  onOpenClaimPreview: (link: ClaimEnvelopeLink) => void;
  onOpenPayPreview: (link: PaymentRequestLink) => void;
  onHaptic: () => void;
}

export function ChatPayTab({
  balances,
  onEnsureVault,
  onRecordReceipt,
  onXRayComplete,
  onOpenClaimPreview,
  onOpenPayPreview,
  onHaptic,
}: ChatPayTabProps) {
  const [input, setInput] = useState("");
  const [executingId, setExecutingId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Tell me what you want to do in plain English — like splitting a bill on WhatsApp, gifting USDC privately, or checking any BNB wallet's exposure. Everything parses locally in your browser with zero prompt leakage.",
    },
  ]);

  function handleSendPrompt(promptText?: string) {
    const text = (promptText ?? input).trim();
    if (!text) return;
    onHaptic();
    const parsed = parseChatCommand(text);
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      text,
    };
    const botMsg: ChatMessage = {
      id: `a_${Date.now() + 1}`,
      role: "assistant",
      text: parsed.summary,
      intent: parsed,
    };
    setMessages((prev) => [...prev, userMsg, botMsg]);
    setInput("");
  }

  async function handleConfirmIntent(msgId: string, intent: ParsedChatIntent) {
    setExecutingId(msgId);
    onHaptic();
    try {
      const origin =
        typeof window !== "undefined"
          ? window.location.origin
          : "https://giopay.vercel.app";

      if (intent.kind === "xray" && intent.recipientAddress) {
        const report = await auditBnbWallet(intent.recipientAddress, "mainnet");
        onXRayComplete(report);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  executed: true,
                  resultNote: `Exposure Score: ${report.exposureScore}/100 (${report.exposureGrade}) · $${report.totalVisibleUsd.toLocaleString("en-US", { maximumFractionDigits: 2 })} visible across ${report.txCount.toLocaleString()} public txs. Switched full breakdown to X-Ray.`,
                }
              : m
          )
        );
        return;
      }

      const session = await onEnsureVault();

      if (intent.kind === "shield") {
        const receipt = await executeShieldMint({
          session,
          amount: intent.amount,
          token: intent.token,
          sourceEvmAddress: "0x8894E0a0c962CB723c1976a4421c95949bE2D4E3",
          memo: `Shielded ${intent.amount} ${intent.token} via Chat Pay`,
        });
        onRecordReceipt(receipt, { token: intent.token, delta: intent.amount });
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  executed: true,
                  resultNote: `Shielded +${intent.amount} ${intent.token} into your Passkey Vault · ARM Root ${receipt.actionTreeRootHex.slice(0, 14)}...`,
                }
              : m
          )
        );
        return;
      }

      if (intent.kind === "unshield") {
        if (intent.amount > balances[intent.token]) {
          throw new Error(`Not enough shielded ${intent.token} in vault.`);
        }
        const receipt = await executeUnshieldBurn({
          session,
          amount: intent.amount,
          token: intent.token,
          destinationEvmAddress:
            (intent.recipientAddress as `0x${string}`) ||
            "0x8894E0a0c962CB723c1976a4421c95949bE2D4E3",
        });
        onRecordReceipt(receipt, { token: intent.token, delta: -intent.amount });
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  executed: true,
                  resultNote: `Unshield burn proof built for ${intent.amount} ${intent.token} · ARM Root ${receipt.actionTreeRootHex.slice(0, 14)}...`,
                }
              : m
          )
        );
        return;
      }

      if (intent.kind === "request") {
        const payload: PaymentRequestLink = {
          v: 1,
          handle: "@giopay",
          payAddress: session.payAddress,
          amount: intent.amount,
          token: intent.token,
          memo: intent.memo || "Private request",
        };
        const url = encodeRequestLink(origin, payload);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  executed: true,
                  resultNote: `Private payment request link generated for ${intent.amount} ${intent.token}.`,
                  shareUrl: url,
                  shareText: `Pay me ${intent.amount} ${intent.token} privately via GioPay (${payload.memo})`,
                  payPayload: payload,
                }
              : m
          )
        );
        return;
      }

      // Send, Gift, or Split
      if (intent.amount > balances[intent.token]) {
        throw new Error(
          `Insufficient shielded ${intent.token} (${balances[intent.token]} available). Ask me to "Shield ${intent.amount} ${intent.token}" first!`
        );
      }

      const count = intent.kind === "split" ? intent.splitCount || 4 : 1;
      const each =
        intent.kind === "split"
          ? intent.perPersonAmount || Number((intent.amount / count).toFixed(2))
          : intent.amount;

      const recipients = Array.from({ length: count }, (_, idx) => ({
        label:
          count === 1
            ? intent.recipientLabel || "Private Recipient"
            : `Friend #${idx + 1}`,
        amount: each,
      }));

      const { receipt, encryptedEnvelopes } = await executeShieldedTransferOrSplit({
        session,
        kind: intent.kind === "split" ? "split" : intent.kind === "gift" ? "gift" : "send",
        totalAmount: intent.amount,
        token: intent.token,
        recipients,
        memo: intent.memo || intent.headline,
      });

      onRecordReceipt(receipt, { token: intent.token, delta: -intent.amount });

      const firstEnv = encryptedEnvelopes[0];
      const claimPayload: ClaimEnvelopeLink = {
        v: 1,
        kind: intent.kind === "split" ? "split" : "gift",
        id: receipt.id,
        amount: firstEnv.amount,
        token: intent.token,
        memo: intent.memo || intent.headline,
        senderAlias: "GioPay Chat",
        slotIndex: 1,
        totalSlots: count,
        ciphertext: firstEnv.ciphertext,
        ephemeralKeyHex: firstEnv.ephemeralKeyHex,
        actionDigest: receipt.actionTreeRootHex,
        createdAt: receipt.createdAt,
      };
      const shareUrl = encodeClaimLink(origin, claimPayload);

      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                executed: true,
                resultNote:
                  count > 1
                    ? `Atomic ${count}-way ARM ActionTree signed (${each} ${intent.token} each). Share link #1 below or view all in Pay.`
                    : `Sealed ${intent.amount} ${intent.token} with ARM Root ${receipt.actionTreeRootHex.slice(0, 14)}...`,
                shareUrl,
                shareText: `Claim ${firstEnv.amount} ${intent.token} privately via GioPay (${claimPayload.memo})`,
                claimPayload,
              }
            : m
        )
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Action failed.";
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId ? { ...m, resultNote: `Error: ${msg}` } : m
        )
      );
    } finally {
      setExecutingId(null);
    }
  }

  return (
    <div className="apple-surface flex flex-col rounded-3xl p-5 sm:p-6">
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold tracking-tight">
              Chat Pay Concierge
            </h2>
            <p className="text-xs text-[var(--ink-secondary)]">
              100% local intent parsing · Zero third-party AI telemetry
            </p>
          </div>
        </div>
      </div>

      {/* Message Feed */}
      <div className="my-4 max-h-[460px] space-y-4 overflow-y-auto pr-1">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${
              msg.role === "user" ? "items-end" : "items-start"
            }`}
          >
            <div
              className={`max-w-[92%] rounded-3xl px-4 py-3 text-sm leading-relaxed sm:max-w-[82%] ${
                msg.role === "user"
                  ? "bg-[var(--accent)] text-white"
                  : "bg-[var(--bg-inset)] text-[var(--ink-primary)]"
              }`}
            >
              {msg.text}
            </div>

            {/* Apple Pay Inline Confirm Sheet */}
            {msg.intent && msg.intent.kind !== "help" ? (
              <div className="animate-sheet-in mt-2.5 w-full max-w-lg rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">
                    {msg.intent.headline}
                  </span>
                  {msg.intent.amount > 0 ? (
                    <span className="tabular-nums rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--accent)]">
                      {msg.intent.amount} {msg.intent.token}
                    </span>
                  ) : null}
                </div>

                <div className="mt-3 space-y-2 rounded-2xl bg-[var(--bg-inset)] p-3 text-xs">
                  <div className="flex gap-2">
                    <Eye className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--amber)]" />
                    <span className="text-[var(--ink-secondary)]">
                      <strong className="text-[var(--ink-primary)]">
                        Without GioPay:{" "}
                      </strong>
                      {msg.intent.publicComparison}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <EyeOff className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--green)]" />
                    <span className="text-[var(--ink-secondary)]">
                      <strong className="text-[var(--green)]">AnomaPay: </strong>
                      {msg.intent.shieldedGuarantee}
                    </span>
                  </div>
                </div>

                {msg.executed ? (
                  <div className="mt-3 space-y-2.5">
                    <div className="flex items-start gap-2 rounded-2xl bg-[var(--green-soft)] p-3 text-xs text-[var(--green)]">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{msg.resultNote}</span>
                    </div>
                    {msg.shareUrl ? (
                      <div className="flex flex-wrap gap-2">
                        <a
                          href={buildWhatsAppShareUrl(
                            msg.shareText || "Private payment via GioPay",
                            msg.shareUrl
                          )}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#25D366] px-3 text-xs font-semibold text-white"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span>Share on WhatsApp</span>
                        </a>
                        <a
                          href={buildTelegramShareUrl(
                            msg.shareText || "Private payment via GioPay",
                            msg.shareUrl
                          )}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#229ED9] px-3 text-xs font-semibold text-white"
                        >
                          <Send className="h-3.5 w-3.5" />
                          <span>Share on Telegram</span>
                        </a>
                        {msg.claimPayload ? (
                          <button
                            type="button"
                            onClick={() => onOpenClaimPreview(msg.claimPayload!)}
                            className="apple-btn-secondary inline-flex h-9 items-center rounded-xl px-3 text-xs"
                          >
                            Test Claim
                          </button>
                        ) : null}
                        {msg.payPayload ? (
                          <button
                            type="button"
                            onClick={() => onOpenPayPreview(msg.payPayload!)}
                            className="apple-btn-secondary inline-flex h-9 items-center rounded-xl px-3 text-xs"
                          >
                            Preview Link
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="mt-3 space-y-2">
                    {msg.resultNote ? (
                      <p className="text-xs text-[var(--red)]">{msg.resultNote}</p>
                    ) : null}
                    <button
                      type="button"
                      disabled={executingId === msg.id}
                      onClick={() => handleConfirmIntent(msg.id, msg.intent!)}
                      className="apple-btn-primary flex h-10 w-full items-center justify-center gap-2 rounded-2xl text-xs"
                    >
                      {executingId === msg.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : null}
                      <span>
                        {executingId === msg.id
                          ? "Executing AnomaPay SDK..."
                          : msg.intent.ctaLabel}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        ))}
      </div>

      {/* Suggestion Chips */}
      <div className="mb-3 flex flex-wrap gap-1.5">
        {CHAT_SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => handleSendPrompt(s)}
            className="rounded-full bg-[var(--bg-subtle)] px-3 py-1.5 text-xs text-[var(--ink-secondary)] transition hover:text-[var(--ink-primary)]"
          >
            {s}
          </button>
        ))}
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSendPrompt();
        }}
        className="flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder='Try "Split $80 USDT across 4 friends on WhatsApp"...'
          className="apple-input h-12 flex-1 rounded-full px-5 text-sm"
        />
        <button
          type="submit"
          disabled={!input.trim()}
          className="apple-btn-primary flex h-12 w-12 shrink-0 items-center justify-center rounded-full"
          aria-label="Send command"
        >
          <ArrowUp className="h-5 w-5" />
        </button>
      </form>
    </div>
  );
}
