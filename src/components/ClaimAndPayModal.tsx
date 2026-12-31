"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Gift, Lock, ShieldCheck, Sparkles, X } from "lucide-react";
import {
  decryptClaimEnvelope,
  inspectAnomaPayAddress,
  type DecodedPayAddressDetails,
  type VaultSession,
} from "@/lib/anomaEngine";
import type { ClaimEnvelopeLink, PaymentRequestLink } from "@/lib/shareLinks";

interface ClaimAndPayModalProps {
  claimLink: ClaimEnvelopeLink | null;
  payLink: PaymentRequestLink | null;
  vault: VaultSession | null;
  onCreateVault: () => Promise<void>;
  onCompleteClaim: (claimed: {
    amount: number;
    token: "USDC" | "USDT" | "WBNB";
    memo: string;
    senderAlias: string;
    actionDigest: string;
  }) => void;
  onCompletePayRequest: (req: {
    amount: number;
    token: "USDC" | "USDT" | "WBNB";
    recipientLabel: string;
    recipientPayAddress: string;
    memo: string;
  }) => Promise<void>;
  onClose: () => void;
}

export function ClaimAndPayModal({
  claimLink,
  payLink,
  vault,
  onCreateVault,
  onCompleteClaim,
  onCompletePayRequest,
  onClose,
}: ClaimAndPayModalProps) {
  const [decrypted, setDecrypted] = useState<{
    amount: number;
    token: "USDC" | "USDT" | "WBNB";
    memo: string;
    slotIndex: number;
    totalSlots: number;
    actionDigest: string;
  } | null>(null);
  const [decryptError, setDecryptError] = useState<string | null>(null);
  const [claimedDone, setClaimedDone] = useState(false);

  const [payAmount, setPayAmount] = useState<string>(
    payLink?.amount ? String(payLink.amount) : "25"
  );
  const [payDetails, setPayDetails] = useState<DecodedPayAddressDetails | null>(
    null
  );
  const [busy, setBusy] = useState(false);
  const [payDone, setPayDone] = useState(false);

  useEffect(() => {
    if (!claimLink) return;
    let active = true;
    setDecryptError(null);
    setClaimedDone(false);
    decryptClaimEnvelope(claimLink.ciphertext, claimLink.ephemeralKeyHex)
      .then((res) => {
        if (active) setDecrypted(res);
      })
      .catch((err) => {
        if (active)
          setDecryptError(
            err instanceof Error ? err.message : "Could not decrypt envelope."
          );
      });
    return () => {
      active = false;
    };
  }, [claimLink]);

  useEffect(() => {
    if (!payLink) return;
    let active = true;
    setPayAmount(payLink.amount ? String(payLink.amount) : "25");
    setPayDone(false);
    inspectAnomaPayAddress(payLink.payAddress)
      .then((details) => {
        if (active) setPayDetails(details);
      })
      .catch(() => {
        if (active) setPayDetails(null);
      });
    return () => {
      active = false;
    };
  }, [payLink]);

  if (!claimLink && !payLink) return null;

  async function handleClaim() {
    if (!claimLink || !decrypted) return;
    setBusy(true);
    try {
      if (!vault) {
        await onCreateVault();
      }
      onCompleteClaim({
        amount: decrypted.amount,
        token: decrypted.token,
        memo: decrypted.memo,
        senderAlias: claimLink.senderAlias,
        actionDigest: decrypted.actionDigest,
      });
      setClaimedDone(true);
    } finally {
      setBusy(false);
    }
  }

  async function handlePayNow() {
    if (!payLink) return;
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    setBusy(true);
    try {
      if (!vault) {
        await onCreateVault();
      }
      await onCompletePayRequest({
        amount: amt,
        token: payLink.token,
        recipientLabel: payLink.handle,
        recipientPayAddress: payLink.payAddress,
        memo: payLink.memo,
      });
      setPayDone(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
    >
      <div className="apple-surface animate-sheet-in relative w-full max-w-md rounded-3xl p-6">
        <button
          onClick={onClose}
          className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>

        {claimLink ? (
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--green-soft)] text-[var(--green)]">
                <Gift className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-lg font-semibold tracking-tight">
                  {claimLink.kind === "split"
                    ? "Private Group Split Share"
                    : "Shielded Gift Envelope"}
                </h2>
                <p className="text-sm text-[var(--ink-secondary)]">
                  From {claimLink.senderAlias} · AES-256-GCM Sealed
                </p>
              </div>
            </div>

            {decryptError ? (
              <div className="rounded-2xl bg-[var(--red-soft)] p-4 text-sm text-[var(--red)]">
                {decryptError}
              </div>
            ) : !decrypted ? (
              <div className="rounded-2xl bg-[var(--bg-subtle)] p-5 text-center text-sm text-[var(--ink-secondary)]">
                Decrypting AnomaPay envelope locally in WebAssembly...
              </div>
            ) : claimedDone ? (
              <div className="space-y-4 rounded-2xl bg-[var(--green-soft)] p-5 text-center">
                <CheckCircle2 className="mx-auto h-10 w-10 text-[var(--green)]" />
                <div>
                  <p className="text-lg font-semibold text-[var(--ink-primary)]">
                    Claimed Privately to Your Vault
                  </p>
                  <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                    +{decrypted.amount} {decrypted.token} added without exposing
                    your main BNB wallet to the sender.
                  </p>
                </div>
                <button
                  onClick={onClose}
                  className="apple-btn-primary h-11 w-full rounded-full text-sm"
                >
                  Open My Vault
                </button>
              </div>
            ) : (
              <>
                <div className="wallet-card rounded-2xl p-5 text-white">
                  <div className="flex items-center justify-between text-xs text-white/65">
                    <span>AnomaPay Shielded Claim</span>
                    {decrypted.totalSlots > 1 ? (
                      <span>
                        Share {decrypted.slotIndex} of {decrypted.totalSlots}
                      </span>
                    ) : (
                      <span>Private Envelope</span>
                    )}
                  </div>
                  <div className="tabular-nums mt-3 text-4xl font-semibold tracking-tight">
                    {decrypted.amount} {decrypted.token}
                  </div>
                  <p className="mt-2 text-sm text-white/80">{decrypted.memo}</p>
                  <div className="mt-4 flex items-center gap-1.5 text-[11px] text-emerald-300">
                    <Lock className="h-3.5 w-3.5" />
                    <span>Zero native BNB gas needed · Sender never sees your balance</span>
                  </div>
                </div>

                <div className="rounded-2xl bg-[var(--bg-subtle)] p-3.5 text-xs text-[var(--ink-secondary)]">
                  <div className="flex items-center justify-between">
                    <span>ARM Action Root</span>
                    <span className="font-mono text-[var(--ink-primary)]">
                      {decrypted.actionDigest.slice(0, 14)}...
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between">
                    <span>Claim Destination</span>
                    <span className="text-[var(--ink-primary)]">
                      {vault ? "Your GioPay Passkey Vault" : "Instant Auto-Vault"}
                    </span>
                  </div>
                </div>

                <button
                  onClick={handleClaim}
                  disabled={busy}
                  className="apple-btn-primary flex h-12 w-full items-center justify-center gap-2 rounded-full text-sm"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>
                    {busy
                      ? "Claiming Privately..."
                      : `Claim ${decrypted.amount} ${decrypted.token} Privately`}
                  </span>
                </button>
              </>
            )}
          </div>
        ) : payLink ? (
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <Sparkles className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-lg font-semibold tracking-tight">
                  Pay {payLink.handle} Privately
                </h2>
                <p className="text-sm text-[var(--ink-secondary)]">
                  {payLink.memo}
                </p>
              </div>
            </div>

            {payDone ? (
              <div className="space-y-4 rounded-2xl bg-[var(--green-soft)] p-5 text-center">
                <CheckCircle2 className="mx-auto h-10 w-10 text-[var(--green)]" />
                <div>
                  <p className="text-lg font-semibold">Shielded Payment Sent</p>
                  <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                    {payAmount} {payLink.token} sealed to {payLink.handle}&apos;s
                    135-byte Anoma Pay Address.
                  </p>
                </div>
                <button
                  onClick={onClose}
                  className="apple-btn-primary h-11 w-full rounded-full text-sm"
                >
                  Done
                </button>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <label className="text-xs font-medium text-[var(--ink-secondary)]">
                    Amount ({payLink.token})
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="apple-input tabular-nums h-12 w-full rounded-2xl px-4 text-xl font-semibold"
                  />
                </div>

                <div className="rounded-2xl bg-[var(--bg-subtle)] p-3.5 text-xs">
                  <div className="flex items-center justify-between text-[var(--ink-secondary)]">
                    <span>Anoma Pay Address</span>
                    <span className="font-medium text-[var(--green)]">
                      {payDetails?.valid ? "CRC32 Verified (135B)" : "Checking..."}
                    </span>
                  </div>
                  <p className="mt-1.5 break-all font-mono text-[11px] text-[var(--ink-primary)]">
                    {payLink.payAddress.slice(0, 52)}...
                  </p>
                </div>

                <button
                  onClick={handlePayNow}
                  disabled={busy || !payDetails?.valid}
                  className="apple-btn-primary flex h-12 w-full items-center justify-center gap-2 rounded-full text-sm"
                >
                  <Lock className="h-4 w-4" />
                  <span>
                    {busy
                      ? "Building ARM Shielded Proof..."
                      : `Send ${payAmount || "0"} ${payLink.token} Privately`}
                  </span>
                </button>
              </>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
