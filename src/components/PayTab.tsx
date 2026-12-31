"use client";

import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  Gift,
  Link2,
  Loader2,
  Lock,
  MessageCircle,
  Send,
  Share2,
  Users,
} from "lucide-react";
import {
  executeShieldedTransferOrSplit,
  inspectAnomaPayAddress,
  type ShieldedBalances,
  type ShieldedReceipt,
  type VaultSession,
} from "@/lib/anomaEngine";
import {
  buildTelegramShareUrl,
  buildWhatsAppShareUrl,
  encodeClaimLink,
  encodeRequestLink,
  type ClaimEnvelopeLink,
  type PaymentRequestLink,
} from "@/lib/shareLinks";
import { QrCodeBox } from "./QrCodeBox";

type PaySubMode = "gift" | "split" | "request";

interface PayTabProps {
  vault: VaultSession | null;
  balances: ShieldedBalances;
  onEnsureVault: () => Promise<VaultSession>;
  onRecordReceipt: (
    receipt: ShieldedReceipt,
    deltaToken?: { token: "USDC" | "USDT" | "WBNB"; delta: number }
  ) => void;
  onOpenClaimPreview: (link: ClaimEnvelopeLink) => void;
  onOpenPayPreview: (link: PaymentRequestLink) => void;
  onHaptic: () => void;
}

interface GeneratedClaimCard {
  label: string;
  amount: number;
  token: "USDC" | "USDT" | "WBNB";
  url: string;
  payload: ClaimEnvelopeLink;
}

export function PayTab({
  vault,
  balances,
  onEnsureVault,
  onRecordReceipt,
  onOpenClaimPreview,
  onOpenPayPreview,
  onHaptic,
}: PayTabProps) {
  const [mode, setMode] = useState<PaySubMode>("gift");
  const [token, setToken] = useState<"USDC" | "USDT" | "WBNB">("USDC");
  const [amount, setAmount] = useState("25");
  const [memo, setMemo] = useState("Coffee & lunch on me");
  const [recipientPayAddr, setRecipientPayAddr] = useState("");
  const [recipientValid, setRecipientValid] = useState<boolean | null>(null);
  const [splitCount, setSplitCount] = useState(4);
  const [handle, setHandle] = useState("@innocent");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generatedClaims, setGeneratedClaims] = useState<GeneratedClaimCard[]>(
    []
  );
  const [lastReceipt, setLastReceipt] = useState<ShieldedReceipt | null>(null);
  const [requestLinkUrl, setRequestLinkUrl] = useState<string | null>(null);
  const [requestPayload, setRequestPayload] =
    useState<PaymentRequestLink | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!recipientPayAddr.trim()) {
      setRecipientValid(null);
      return;
    }
    let active = true;
    inspectAnomaPayAddress(recipientPayAddr)
      .then((res) => {
        if (active) setRecipientValid(Boolean(res?.valid));
      })
      .catch(() => {
        if (active) setRecipientValid(false);
      });
    return () => {
      active = false;
    };
  }, [recipientPayAddr]);

  function copyText(id: string, text: string) {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    onHaptic();
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  }

  async function handleCreateGiftOrSend(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError("Enter a valid amount greater than 0.");
      return;
    }
    if (amt > balances[token]) {
      setError(`Insufficient shielded ${token}. Shield more in your Vault tab first.`);
      return;
    }
    if (recipientPayAddr.trim() && recipientValid === false) {
      setError("That Anoma Pay Address failed CRC32 verification. Leave blank to create a shareable claim envelope.");
      return;
    }

    setBusy(true);
    setError(null);
    onHaptic();
    try {
      const session = await onEnsureVault();
      const hasDirectRecipient = Boolean(recipientPayAddr.trim() && recipientValid);

      const { receipt, encryptedEnvelopes } = await executeShieldedTransferOrSplit({
        session,
        kind: hasDirectRecipient ? "send" : "gift",
        totalAmount: amt,
        token,
        recipients: [
          {
            label: hasDirectRecipient ? "Direct Anoma Pay Address" : "Private Gift Recipient",
            payAddress: hasDirectRecipient ? recipientPayAddr.trim() : undefined,
            amount: amt,
          },
        ],
        memo: memo.trim() || "Private transfer via GioPay",
      });

      onRecordReceipt(receipt, { token, delta: -amt });
      setLastReceipt(receipt);

      const origin = typeof window !== "undefined" ? window.location.origin : "https://giopay.vercel.app";
      const cards: GeneratedClaimCard[] = encryptedEnvelopes.map((env) => {
        const payload: ClaimEnvelopeLink = {
          v: 1,
          kind: "gift",
          id: receipt.id,
          amount: env.amount,
          token,
          memo: memo.trim() || "Private gift via GioPay",
          senderAlias: handle || "A friend on GioPay",
          slotIndex: env.slotIndex,
          totalSlots: 1,
          ciphertext: env.ciphertext,
          ephemeralKeyHex: env.ephemeralKeyHex,
          actionDigest: receipt.actionTreeRootHex,
          createdAt: receipt.createdAt,
        };
        return {
          label: hasDirectRecipient
            ? "Shielded Transfer Receipt Link"
            : "Private Gift Claim Link",
          amount: env.amount,
          token,
          url: encodeClaimLink(origin, payload),
          payload,
        };
      });
      setGeneratedClaims(cards);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not build ARM transfer.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateSplit(e: React.FormEvent) {
    e.preventDefault();
    const total = Number(amount);
    if (!Number.isFinite(total) || total <= 0) {
      setError("Enter a valid total amount to split.");
      return;
    }
    if (total > balances[token]) {
      setError(`Insufficient shielded ${token} (${balances[token]} available).`);
      return;
    }
    setBusy(true);
    setError(null);
    onHaptic();
    try {
      const session = await onEnsureVault();
      const each = Number((total / splitCount).toFixed(4));
      const recipients = Array.from({ length: splitCount }, (_, i) => ({
        label: `Friend #${i + 1}`,
        amount: each,
      }));

      const { receipt, encryptedEnvelopes } = await executeShieldedTransferOrSplit({
        session,
        kind: "split",
        totalAmount: total,
        token,
        recipients,
        memo: memo.trim() || `${splitCount}-way group split`,
      });

      onRecordReceipt(receipt, { token, delta: -total });
      setLastReceipt(receipt);

      const origin = typeof window !== "undefined" ? window.location.origin : "https://giopay.vercel.app";
      const cards: GeneratedClaimCard[] = encryptedEnvelopes.map((env) => {
        const payload: ClaimEnvelopeLink = {
          v: 1,
          kind: "split",
          id: `${receipt.id}_${env.slotIndex}`,
          amount: env.amount,
          token,
          memo: memo.trim() || `${splitCount}-way group split`,
          senderAlias: handle || "Group Split Host",
          slotIndex: env.slotIndex,
          totalSlots: splitCount,
          ciphertext: env.ciphertext,
          ephemeralKeyHex: env.ephemeralKeyHex,
          actionDigest: receipt.actionTreeRootHex,
          createdAt: receipt.createdAt,
        };
        return {
          label: `Friend #${env.slotIndex} Private Share`,
          amount: env.amount,
          token,
          url: encodeClaimLink(origin, payload),
          payload,
        };
      });
      setGeneratedClaims(cards);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to build atomic split.");
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateRequest(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    onHaptic();
    try {
      const session = await onEnsureVault();
      const origin = typeof window !== "undefined" ? window.location.origin : "https://giopay.vercel.app";
      const parsedAmt = Number(amount);
      const payload: PaymentRequestLink = {
        v: 1,
        handle: handle.trim() || "@giopay",
        payAddress: session.payAddress,
        amount: Number.isFinite(parsedAmt) && parsedAmt > 0 ? parsedAmt : undefined,
        token,
        memo: memo.trim() || "Private payment or tip via GioPay",
      };
      setRequestPayload(payload);
      setRequestLinkUrl(encodeRequestLink(origin, payload));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate link.");
    } finally {
      setBusy(false);
    }
  }

  const perPerson =
    Number.isFinite(Number(amount)) && Number(amount) > 0
      ? (Number(amount) / splitCount).toFixed(2)
      : "0.00";

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* Left: Apple Cash Unified Sheet */}
      <div className="apple-surface rounded-3xl p-5 sm:p-6 lg:col-span-7">
        {/* Segmented Control */}
        <div className="grid grid-cols-3 rounded-2xl bg-[var(--bg-subtle)] p-1 text-xs font-semibold sm:text-sm">
          <button
            type="button"
            onClick={() => {
              setMode("gift");
              setError(null);
            }}
            className={`flex h-10 items-center justify-center gap-1.5 rounded-xl transition ${
              mode === "gift"
                ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-sm"
                : "text-[var(--ink-secondary)]"
            }`}
          >
            <Gift className="h-4 w-4" />
            <span>Send / Gift</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("split");
              setError(null);
            }}
            className={`flex h-10 items-center justify-center gap-1.5 rounded-xl transition ${
              mode === "split"
                ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-sm"
                : "text-[var(--ink-secondary)]"
            }`}
          >
            <Users className="h-4 w-4" />
            <span>Split Bill</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("request");
              setError(null);
            }}
            className={`flex h-10 items-center justify-center gap-1.5 rounded-xl transition ${
              mode === "request"
                ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-sm"
                : "text-[var(--ink-secondary)]"
            }`}
          >
            <Link2 className="h-4 w-4" />
            <span>Request / Tip</span>
          </button>
        </div>

        <form
          onSubmit={
            mode === "gift"
              ? handleCreateGiftOrSend
              : mode === "split"
                ? handleCreateSplit
                : handleGenerateRequest
          }
          className="mt-5 space-y-4"
        >
          {/* Apple Cash Big Amount Dial */}
          <div className="rounded-2xl bg-[var(--bg-inset)] p-4">
            <div className="flex items-center justify-between text-xs text-[var(--ink-tertiary)]">
              <span>
                {mode === "split"
                  ? "Total Bill Amount"
                  : mode === "request"
                    ? "Requested Amount (Optional)"
                    : "Shielded Amount"}
              </span>
              <span className="tabular-nums">
                Available: {balances[token].toFixed(token === "WBNB" ? 3 : 2)}{" "}
                {token}
              </span>
            </div>
            <div className="mt-2 flex items-center gap-3">
              <input
                type="number"
                step="any"
                min="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="tabular-nums w-full bg-transparent text-4xl font-semibold tracking-tight text-[var(--ink-primary)] focus:outline-none"
                placeholder="0.00"
              />
              <div className="flex shrink-0 gap-1 rounded-xl bg-[var(--bg-subtle)] p-1">
                {(["USDC", "USDT", "WBNB"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setToken(t)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                      token === t
                        ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-sm"
                        : "text-[var(--ink-secondary)]"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {["10", "25", "50", "120"].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmount(preset)}
                  className="tabular-nums rounded-full bg-[var(--bg-subtle)] px-3 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                >
                  ${preset}
                </button>
              ))}
            </div>
          </div>

          {/* Mode-Specific Controls */}
          {mode === "gift" ? (
            <div className="space-y-3">
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <label className="font-medium text-[var(--ink-secondary)]">
                    Recipient Anoma Pay Address (leave blank for WhatsApp/Telegram gift link)
                  </label>
                  {recipientValid === true ? (
                    <span className="font-semibold text-[var(--green)]">
                      CRC32 Valid (135B)
                    </span>
                  ) : recipientValid === false ? (
                    <span className="font-semibold text-[var(--red)]">
                      Invalid Checksum
                    </span>
                  ) : null}
                </div>
                <input
                  type="text"
                  value={recipientPayAddr}
                  onChange={(e) => setRecipientPayAddr(e.target.value)}
                  placeholder="Optional 135-byte Base64URL Anoma Pay Address..."
                  className="apple-input h-11 w-full rounded-2xl px-4 font-mono text-xs"
                />
              </div>
            </div>
          ) : mode === "split" ? (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-inset)] p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--ink-secondary)]">
                  Split Equally Across
                </span>
                <span className="tabular-nums text-sm font-semibold text-[var(--accent)]">
                  {splitCount} people · {perPerson} {token} each
                </span>
              </div>
              <div className="mt-3 flex gap-2">
                {[2, 3, 4, 5, 6].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setSplitCount(n)}
                    className={`tabular-nums h-10 flex-1 rounded-xl text-sm font-semibold transition ${
                      splitCount === n
                        ? "bg-[var(--accent)] text-white"
                        : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <p className="mt-2.5 text-xs text-[var(--ink-tertiary)]">
                Built as one atomic multi-receiver ARM ActionTree — friends claim
                privately in WhatsApp or Telegram without seeing each other&apos;s wallets.
              </p>
            </div>
          ) : (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                Your Public Handle or Name
              </label>
              <input
                type="text"
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                placeholder="@yourname"
                className="apple-input h-11 w-full rounded-2xl px-4 text-sm"
              />
            </div>
          )}

          {/* Note / Memo */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
              Private Note (Encrypted Inside Envelope)
            </label>
            <input
              type="text"
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              placeholder="Dinner split, birthday gift, design invoice..."
              className="apple-input h-11 w-full rounded-2xl px-4 text-sm"
            />
          </div>

          {error ? (
            <div className="rounded-2xl bg-[var(--red-soft)] px-4 py-3 text-sm text-[var(--red)]">
              {error}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={busy}
            className="apple-btn-primary flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : mode === "gift" ? (
              <Send className="h-4 w-4" />
            ) : mode === "split" ? (
              <Users className="h-4 w-4" />
            ) : (
              <Share2 className="h-4 w-4" />
            )}
            <span>
              {busy
                ? "Running AnomaPay Rust-WASM ARM..."
                : mode === "gift"
                  ? recipientPayAddr.trim()
                    ? `Send ${amount || "0"} ${token} Privately`
                    : `Create ${amount || "0"} ${token} Private Gift Link`
                  : mode === "split"
                    ? `Create Atomic ${splitCount}-Way Split (${perPerson} ${token} each)`
                    : "Generate Private Request & QR Link"}
            </span>
          </button>

          <div className="flex items-center justify-between text-[11px] text-[var(--ink-tertiary)]">
            <span className="flex items-center gap-1">
              <Lock className="h-3.5 w-3.5 text-[var(--green)]" />
              Gas abstracted in {token} · Zero native BNB needed to claim
            </span>
            <span>{vault ? "Passkey Vault Ready" : "Auto-creates Vault"}</span>
          </div>
        </form>
      </div>

      {/* Right: Shareable WhatsApp & Telegram Output Panel */}
      <div className="apple-surface flex flex-col justify-between rounded-3xl p-5 sm:p-6 lg:col-span-5">
        {mode === "request" && requestLinkUrl && requestPayload ? (
          <div className="animate-sheet-in space-y-5">
            <div>
              <h3 className="text-base font-semibold tracking-tight">
                Your Private Payment Link Is Ready
              </h3>
              <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                Backed by your 135-byte Anoma Pay Address. Anyone can pay or tip
                you without seeing your total balance or other senders.
              </p>
            </div>

            <div className="flex justify-center">
              <QrCodeBox
                value={requestLinkUrl}
                label={`Scan to pay ${requestPayload.handle} privately`}
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <a
                href={buildWhatsAppShareUrl(
                  `Pay ${requestPayload.handle} privately on GioPay${requestPayload.amount ? ` (${requestPayload.amount} ${requestPayload.token})` : ""} — ${requestPayload.memo}`,
                  requestLinkUrl
                )}
                target="_blank"
                rel="noreferrer"
                className="flex h-11 items-center justify-center gap-2 rounded-2xl bg-[#25D366] text-xs font-semibold text-white transition hover:opacity-90"
              >
                <MessageCircle className="h-4 w-4" />
                <span>WhatsApp</span>
              </a>
              <a
                href={buildTelegramShareUrl(
                  `Pay ${requestPayload.handle} privately via GioPay (${requestPayload.memo})`,
                  requestLinkUrl
                )}
                target="_blank"
                rel="noreferrer"
                className="flex h-11 items-center justify-center gap-2 rounded-2xl bg-[#229ED9] text-xs font-semibold text-white transition hover:opacity-90"
              >
                <Send className="h-4 w-4" />
                <span>Telegram</span>
              </a>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => copyText("req", requestLinkUrl)}
                className="apple-btn-secondary flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl text-xs"
              >
                {copiedId === "req" ? (
                  <Check className="h-3.5 w-3.5 text-[var(--green)]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedId === "req" ? "Copied Link" : "Copy Link"}</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenPayPreview(requestPayload)}
                className="apple-btn-secondary flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl text-xs"
              >
                <span>Preview Sheet</span>
              </button>
            </div>
          </div>
        ) : generatedClaims.length > 0 && lastReceipt ? (
          <div className="animate-sheet-in space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold tracking-tight">
                  {generatedClaims.length > 1
                    ? `${generatedClaims.length} Private Split Links Ready`
                    : "Shielded Gift Envelope Sealed"}
                </h3>
                <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                  ARM Action Root{" "}
                  <span className="font-mono text-[var(--ink-primary)]">
                    {lastReceipt.actionTreeRootHex.slice(0, 14)}...
                  </span>
                </p>
              </div>
              <span className="rounded-full bg-[var(--green-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--green)]">
                AES-GCM Sealed
              </span>
            </div>

            <div className="max-h-[360px] space-y-3 overflow-y-auto pr-1">
              {generatedClaims.map((card, idx) => {
                const msg =
                  card.payload.kind === "split"
                    ? `Here is your private ${card.amount} ${card.token} share for "${card.payload.memo}" via GioPay (AnomaPay). Claim without exposing your main wallet:`
                    : `You received a private ${card.amount} ${card.token} gift on GioPay ("${card.payload.memo}"). Claim privately with zero BNB gas:`;
                return (
                  <div
                    key={card.payload.id + idx}
                    className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-inset)] p-3.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold">{card.label}</span>
                      <span className="tabular-nums text-sm font-bold text-[var(--green)]">
                        {card.amount} {card.token}
                      </span>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      <a
                        href={buildWhatsAppShareUrl(msg, card.url)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-8 items-center gap-1 rounded-xl bg-[#25D366] px-2.5 text-[11px] font-semibold text-white"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>WhatsApp</span>
                      </a>
                      <a
                        href={buildTelegramShareUrl(msg, card.url)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-8 items-center gap-1 rounded-xl bg-[#229ED9] px-2.5 text-[11px] font-semibold text-white"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>Telegram</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => copyText(card.payload.id, card.url)}
                        className="apple-btn-secondary inline-flex h-8 items-center gap-1 rounded-xl px-2.5 text-[11px]"
                      >
                        {copiedId === card.payload.id ? (
                          <Check className="h-3 w-3 text-[var(--green)]" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{copiedId === card.payload.id ? "Copied" : "Copy"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenClaimPreview(card.payload)}
                        className="apple-btn-secondary inline-flex h-8 items-center rounded-xl px-2.5 text-[11px]"
                      >
                        Test Claim
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center py-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--green-soft)] text-[var(--green)]">
              <MessageCircle className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-base font-semibold tracking-tight">
              Share Private Money in Any Chat
            </h3>
            <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-[var(--ink-secondary)]">
              Seal a shielded gift envelope, split a dinner bill atomically, or
              generate a QR tip link — ready in one tap for WhatsApp and
              Telegram.
            </p>
            <div className="mt-5 w-full space-y-2 rounded-2xl bg-[var(--bg-inset)] p-4 text-left text-xs text-[var(--ink-secondary)]">
              <p className="font-semibold text-[var(--ink-primary)]">
                How GioPay protects both sides:
              </p>
              <p>1. Sender&apos;s main wallet balance stays invisible.</p>
              <p>2. Recipient claims into a fresh Anoma Pay Address with zero BNB gas.</p>
              <p>3. Multi-person splits settle in a single atomic ARM ActionTree.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
