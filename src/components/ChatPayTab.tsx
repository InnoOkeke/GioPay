"use client";

import { useState } from "react";
import { isAddress, type Address } from "viem";
import {
  ArrowUp,
  CheckCircle2,
  ExternalLink,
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
  createFundedMainnetEnvelopes,
  type MainnetTxRecord,
  type VaultSession,
} from "@/lib/anomaEngine";
import {
  BSCSCAN_TX_BASE,
  auditBnbWallet,
  sendFromConnectedWalletMainnet,
  sendFromLocalKeyMainnet,
  type WalletXRayReport,
} from "@/lib/bsc";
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
  txHash?: string;
  shareUrl?: string;
  shareText?: string;
  claimPayload?: ClaimEnvelopeLink;
  payPayload?: PaymentRequestLink;
}

interface ChatPayTabProps {
  connectedAddress: Address | null;
  onConnectWallet: () => Promise<Address>;
  onEnsureVault: () => Promise<VaultSession>;
  onRecordTx: (record: MainnetTxRecord) => void;
  onRefreshBalances: () => Promise<void>;
  onXRayComplete: (report: WalletXRayReport) => void;
  onOpenClaimPreview: (link: ClaimEnvelopeLink) => void;
  onOpenPayPreview: (link: PaymentRequestLink) => void;
  onHaptic: () => void;
}

export function ChatPayTab({
  connectedAddress,
  onConnectWallet,
  onEnsureVault,
  onRecordTx,
  onRefreshBalances,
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
      text: "Type any BNB Smart Chain Mainnet action in plain English — like funding a 0.002 BNB WhatsApp gift envelope, splitting USDT across friends, depositing into your Passkey Vault, or scanning your wallet exposure. Every execution runs live on BSC Mainnet (56).",
    },
  ]);

  function handleSendPrompt(promptText?: string) {
    const text = (promptText ?? input).trim();
    if (!text) return;
    onHaptic();
    const parsed = parseChatCommand(text);
    setMessages((prev) => [
      ...prev,
      { id: `u_${Date.now()}`, role: "user", text },
      {
        id: `a_${Date.now() + 1}`,
        role: "assistant",
        text: parsed.summary,
        intent: parsed,
      },
    ]);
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

      if (intent.kind === "xray") {
        const target =
          intent.recipientAddress ||
          connectedAddress ||
          (await onConnectWallet());
        const report = await auditBnbWallet(target);
        onXRayComplete(report);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  executed: true,
                  resultNote: `Live BSC Mainnet Exposure: ${report.exposureScore}/100 (${report.exposureGrade}) · $${report.totalVisibleUsd.toLocaleString("en-US", { maximumFractionDigits: 2 })} across ${report.txCount.toLocaleString()} txs (Block #${report.blockNumber.toLocaleString()}).`,
                }
              : m
          )
        );
        return;
      }

      if (intent.kind === "request") {
        const session = await onEnsureVault();
        const payload: PaymentRequestLink = {
          v: 2,
          handle: "@giopay",
          payAddress: session.payAddress,
          stealthEvmAddress: session.stealthEvmAddress,
          amount: Number(intent.amount) > 0 ? intent.amount : undefined,
          token: intent.token,
          memo: intent.memo || "Private BSC Mainnet request",
        };
        const url = encodeRequestLink(origin, payload);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  executed: true,
                  resultNote: `Mainnet request link generated targeting your isolated Passkey Vault (${session.stealthEvmAddress.slice(0, 8)}...).`,
                  shareUrl: url,
                  shareText: `Pay me ${intent.amount} ${intent.token} on BNB Smart Chain via GioPay`,
                  payPayload: payload,
                }
              : m
          )
        );
        return;
      }

      if (intent.kind === "deposit") {
        const from = connectedAddress || (await onConnectWallet());
        const session = await onEnsureVault();
        const hash = await sendFromConnectedWalletMainnet({
          from,
          to: session.stealthEvmAddress,
          amount: intent.amount,
          token: intent.token,
        });
        onRecordTx({
          id: `dep_${Date.now().toString(36)}`,
          kind: "deposit",
          amount: intent.amount,
          token: intent.token,
          txHash: hash,
          targetAddress: session.stealthEvmAddress,
          memo: "Vault deposit via Chat Pay",
          createdAt: new Date().toISOString(),
        });
        await onRefreshBalances();
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  executed: true,
                  txHash: hash,
                  resultNote: `Deposited ${intent.amount} ${intent.token} into your Passkey Vault on BSC Mainnet.`,
                }
              : m
          )
        );
        return;
      }

      if (intent.kind === "withdraw") {
        const session = await onEnsureVault();
        const dest =
          intent.recipientAddress ||
          connectedAddress ||
          (await onConnectWallet());
        const { hash } = await sendFromLocalKeyMainnet({
          privateKeyHex: session.stealthPrivateKeyHex,
          to: dest as Address,
          amount: intent.amount,
          token: intent.token,
        });
        onRecordTx({
          id: `wd_${Date.now().toString(36)}`,
          kind: "withdraw",
          amount: intent.amount,
          token: intent.token,
          txHash: hash,
          targetAddress: dest as Address,
          memo: "Vault withdraw via Chat Pay",
          createdAt: new Date().toISOString(),
        });
        await onRefreshBalances();
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  executed: true,
                  txHash: hash,
                  resultNote: `Withdrew ${intent.amount} ${intent.token} from your Passkey Vault on BSC Mainnet.`,
                }
              : m
          )
        );
        return;
      }

      if (intent.kind === "send" && intent.recipientAddress && isAddress(intent.recipientAddress)) {
        const from = connectedAddress || (await onConnectWallet());
        const hash = await sendFromConnectedWalletMainnet({
          from,
          to: intent.recipientAddress as Address,
          amount: intent.amount,
          token: intent.token,
        });
        onRecordTx({
          id: `send_${Date.now().toString(36)}`,
          kind: "send",
          amount: intent.amount,
          token: intent.token,
          txHash: hash,
          targetAddress: intent.recipientAddress as Address,
          memo: intent.memo || "Chat Pay direct send",
          createdAt: new Date().toISOString(),
        });
        await onRefreshBalances();
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  executed: true,
                  txHash: hash,
                  resultNote: `Sent ${intent.amount} ${intent.token} on BSC Mainnet.`,
                }
              : m
          )
        );
        return;
      }

      // Gift or Split on Real BSC Mainnet
      const from = connectedAddress || (await onConnectWallet());
      const session = await onEnsureVault();
      const count = intent.kind === "split" ? intent.splitCount || 2 : 1;
      const each =
        intent.kind === "split"
          ? intent.perPersonAmount ||
            Number((Number(intent.amount) / count).toFixed(6)).toString()
          : intent.amount;

      const recipients = Array.from({ length: count }, (_, idx) => ({
        label: count === 1 ? "Private Gift Recipient" : `Friend #${idx + 1}`,
        amount: each,
      }));

      const { envelopes, records } = await createFundedMainnetEnvelopes({
        session,
        fundingSource: "connected",
        connectedAddress: from,
        token: intent.token,
        recipients,
        memo: intent.memo || intent.headline,
      });

      records.forEach((r) => onRecordTx(r));
      await onRefreshBalances();

      const firstEnv = envelopes[0];
      const claimPayload: ClaimEnvelopeLink = {
        v: 2,
        kind: intent.kind === "split" ? "split" : "gift",
        id: `chat_${Date.now().toString(36)}`,
        amount: firstEnv.amount,
        token: firstEnv.token,
        memo: intent.memo || intent.headline,
        senderAlias: "GioPay Sender",
        stealthAddress: firstEnv.stealthAddress,
        fundingTxHash: firstEnv.fundingTxHash,
        slotIndex: 1,
        totalSlots: count,
        ciphertext: firstEnv.ciphertext,
        linkSecretHex: firstEnv.linkSecretHex,
        actionDigest: firstEnv.actionTreeRootHex,
        createdAt: new Date().toISOString(),
      };
      const shareUrl = encodeClaimLink(origin, claimPayload);

      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                executed: true,
                txHash: firstEnv.fundingTxHash,
                resultNote:
                  count > 1
                    ? `Funded ${count} mainnet stealth split envelopes (${each} ${intent.token} each). Share link #1 below.`
                    : `Funded ${firstEnv.amount} ${firstEnv.token} gift envelope on BSC Mainnet.`,
                shareUrl,
                shareText: `Claim ${firstEnv.amount} ${firstEnv.token} on BNB Smart Chain via GioPay`,
                claimPayload,
              }
            : m
        )
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Mainnet action failed.";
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
              Chat Pay Mainnet Concierge
            </h2>
            <p className="text-xs text-[var(--ink-secondary)]">
              100% local intent parsing · Executes live on BNB Smart Chain Mainnet
            </p>
          </div>
        </div>
      </div>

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

            {msg.intent && msg.intent.kind !== "help" ? (
              <div className="animate-sheet-in mt-2.5 w-full max-w-lg rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">
                    {msg.intent.headline}
                  </span>
                  {Number(msg.intent.amount) > 0 ? (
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
                      <strong className="text-[var(--green)]">GioPay Mainnet: </strong>
                      {msg.intent.shieldedGuarantee}
                    </span>
                  </div>
                </div>

                {msg.executed ? (
                  <div className="mt-3 space-y-2.5">
                    <div className="flex items-start gap-2 rounded-2xl bg-[var(--green-soft)] p-3 text-xs text-[var(--green)]">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                      <div className="space-y-1">
                        <p>{msg.resultNote}</p>
                        {msg.txHash ? (
                          <a
                            href={`${BSCSCAN_TX_BASE}${msg.txHash}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-mono underline"
                          >
                            <span>View BscScan TX</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : null}
                      </div>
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
                          <span>WhatsApp</span>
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
                          <span>Telegram</span>
                        </a>
                        {msg.claimPayload ? (
                          <button
                            type="button"
                            onClick={() => onOpenClaimPreview(msg.claimPayload!)}
                            className="apple-btn-secondary inline-flex h-9 items-center rounded-xl px-3 text-xs"
                          >
                            Claim / Reclaim
                          </button>
                        ) : null}
                        {msg.payPayload ? (
                          <button
                            type="button"
                            onClick={() => onOpenPayPreview(msg.payPayload!)}
                            className="apple-btn-secondary inline-flex h-9 items-center rounded-xl px-3 text-xs"
                          >
                            Open Sheet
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
                          ? "Confirming on BSC Mainnet..."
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
          placeholder='Try "Create a 0.002 BNB gift envelope for WhatsApp"...'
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
