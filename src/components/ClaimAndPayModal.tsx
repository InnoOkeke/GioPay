"use client";

import { useEffect, useState } from "react";
import { isAddress, type Address, type Hex } from "viem";
import {
  CheckCircle2,
  ExternalLink,
  Gift,
  Loader2,
  Lock,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import {
  decryptMainnetEnvelope,
  inspectAnomaPayAddress,
  sweepClaimEnvelopeOnMainnet,
  type DecodedPayAddressDetails,
  type DecryptedMainnetEnvelope,
  type MainnetTxRecord,
  type VaultSession,
} from "@/lib/anomaEngine";
import {
  BSCSCAN_TX_BASE,
  fetchLiveMainnetBalances,
  sendFromConnectedWalletMainnet,
  type LiveWalletBalances,
} from "@/lib/bsc";
import type { ClaimEnvelopeLink, PaymentRequestLink } from "@/lib/shareLinks";

interface ClaimAndPayModalProps {
  claimLink: ClaimEnvelopeLink | null;
  payLink: PaymentRequestLink | null;
  vault: VaultSession | null;
  connectedAddress: Address | null;
  onConnectWallet: () => Promise<Address>;
  onEnsureVault: () => Promise<VaultSession>;
  onRecordTx: (record: MainnetTxRecord) => void;
  onRefreshBalances: () => Promise<void>;
  onClose: () => void;
}

export function ClaimAndPayModal({
  claimLink,
  payLink,
  vault,
  connectedAddress,
  onConnectWallet,
  onEnsureVault,
  onRecordTx,
  onRefreshBalances,
  onClose,
}: ClaimAndPayModalProps) {
  const [decrypted, setDecrypted] = useState<DecryptedMainnetEnvelope | null>(null);
  const [liveEnvelopeBalances, setLiveEnvelopeBalances] =
    useState<LiveWalletBalances | null>(null);
  const [destinationAddr, setDestinationAddr] = useState<string>("");
  const [decryptError, setDecryptError] = useState<string | null>(null);
  const [claimTxHash, setClaimTxHash] = useState<Hex | null>(null);
  const [claimedAmount, setClaimedAmount] = useState<string | null>(null);

  const [payAmount, setPayAmount] = useState<string>(payLink?.amount || "0.002");
  const [payDetails, setPayDetails] = useState<DecodedPayAddressDetails | null>(
    null
  );
  const [payTxHash, setPayTxHash] = useState<Hex | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!claimLink) return;
    let active = true;
    setDecryptError(null);
    setActionError(null);
    setClaimTxHash(null);
    setClaimedAmount(null);
    setLiveEnvelopeBalances(null);
    setDestinationAddr(vault?.stealthEvmAddress || connectedAddress || "");

    decryptMainnetEnvelope(claimLink.ciphertext, claimLink.linkSecretHex)
      .then(async (env) => {
        if (!active) return;
        setDecrypted(env);
        const liveBal = await fetchLiveMainnetBalances(env.stealthAddress);
        if (active) setLiveEnvelopeBalances(liveBal);
      })
      .catch((err) => {
        if (active) {
          setDecryptError(
            err instanceof Error ? err.message : "Could not decrypt envelope."
          );
        }
      });

    return () => {
      active = false;
    };
  }, [claimLink, vault?.stealthEvmAddress, connectedAddress]);

  useEffect(() => {
    if (!payLink) return;
    let active = true;
    setPayAmount(payLink.amount || (payLink.token === "BNB" ? "0.002" : "5"));
    setPayTxHash(null);
    setActionError(null);
    inspectAnomaPayAddress(payLink.payAddress)
      .then((d) => {
        if (active) setPayDetails(d);
      })
      .catch(() => {
        if (active) setPayDetails(null);
      });
    return () => {
      active = false;
    };
  }, [payLink]);

  if (!claimLink && !payLink) return null;

  const liveTokenAvailable =
    decrypted && liveEnvelopeBalances
      ? decrypted.token === "BNB"
        ? liveEnvelopeBalances.bnb
        : decrypted.token === "USDT"
          ? liveEnvelopeBalances.usdt
          : decrypted.token === "USDC"
            ? liveEnvelopeBalances.usdc
            : liveEnvelopeBalances.wbnb
      : null;

  async function handleClaimOnMainnet() {
    if (!claimLink || !decrypted) return;
    setActionError(null);
    setBusy(true);
    try {
      let dest = destinationAddr.trim();
      if (!dest) {
        const session = await onEnsureVault();
        dest = session.stealthEvmAddress;
        setDestinationAddr(dest);
      }
      if (!isAddress(dest)) {
        throw new Error("Enter a valid 0x BNB Smart Chain destination address.");
      }

      const { claimTxHash: hash, claimedAmount: swept } =
        await sweepClaimEnvelopeOnMainnet({
          envelope: decrypted,
          destinationAddress: dest as Address,
        });

      setClaimTxHash(hash);
      setClaimedAmount(swept);
      onRecordTx({
        id: `claim_${Date.now().toString(36)}`,
        kind: "claim",
        amount: Number(swept).toFixed(6).replace(/\.?0+$/, ""),
        token: decrypted.token,
        txHash: hash,
        targetAddress: dest as Address,
        memo: decrypted.memo,
        actionTreeRootHex: decrypted.actionTreeRootHex,
        createdAt: new Date().toISOString(),
      });
      await onRefreshBalances();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Mainnet claim failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePayRequestMainnet() {
    if (!payLink) return;
    const amtNum = Number(payAmount);
    if (!Number.isFinite(amtNum) || amtNum <= 0) {
      setActionError("Enter a valid mainnet amount greater than 0.");
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      const from = connectedAddress || (await onConnectWallet());
      const hash = await sendFromConnectedWalletMainnet({
        from,
        to: payLink.stealthEvmAddress,
        amount: payAmount,
        token: payLink.token,
      });
      setPayTxHash(hash);
      onRecordTx({
        id: `pay_${Date.now().toString(36)}`,
        kind: "send",
        amount: payAmount,
        token: payLink.token,
        txHash: hash,
        targetAddress: payLink.stealthEvmAddress,
        memo: `${payLink.handle}: ${payLink.memo}`,
        createdAt: new Date().toISOString(),
      });
      await onRefreshBalances();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Payment failed.");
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
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--green-soft)] text-[var(--green)]">
                <Gift className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-lg font-semibold tracking-tight">
                  {claimLink.kind === "split"
                    ? "BSC Mainnet Split Share"
                    : "BSC Mainnet Gift Envelope"}
                </h2>
                <p className="text-xs text-[var(--ink-secondary)]">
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
                Decrypting stealth envelope & checking live BSC Mainnet balance...
              </div>
            ) : claimTxHash ? (
              <div className="space-y-4 rounded-2xl bg-[var(--green-soft)] p-5 text-center">
                <CheckCircle2 className="mx-auto h-10 w-10 text-[var(--green)]" />
                <div>
                  <p className="text-lg font-semibold text-[var(--ink-primary)]">
                    Claimed on BSC Mainnet
                  </p>
                  <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                    {claimedAmount} {decrypted.token} swept on-chain to your
                    chosen address.
                  </p>
                </div>
                <a
                  href={`${BSCSCAN_TX_BASE}${claimTxHash}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] hover:underline"
                >
                  <span>View Claim TX on BscScan</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <button
                  onClick={onClose}
                  className="apple-btn-primary h-11 w-full rounded-full text-sm"
                >
                  Done
                </button>
              </div>
            ) : (
              <>
                <div className="wallet-card rounded-2xl p-5 text-white">
                  <div className="flex items-center justify-between text-xs text-white/65">
                    <span>Live BSC Mainnet Balance</span>
                    {decrypted.totalSlots > 1 ? (
                      <span>
                        Share {decrypted.slotIndex} of {decrypted.totalSlots}
                      </span>
                    ) : (
                      <span>Mainnet Escrow</span>
                    )}
                  </div>
                  <div className="tabular-nums mt-2 text-3xl font-semibold tracking-tight">
                    {liveTokenAvailable === null
                      ? "Checking chain..."
                      : `${liveTokenAvailable.toFixed(decrypted.token === "BNB" ? 5 : 2)} ${decrypted.token}`}
                  </div>
                  <p className="mt-1.5 text-xs text-white/80">{decrypted.memo}</p>
                  <div className="mt-4 flex items-center justify-between text-[11px] text-emerald-300">
                    <span className="inline-flex items-center gap-1">
                      <Lock className="h-3.5 w-3.5" />
                      <span>Gas covered by stealth envelope</span>
                    </span>
                    <a
                      href={`${BSCSCAN_TX_BASE}${decrypted.fundingTxHash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 underline"
                    >
                      <span>Funding TX</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>

                {liveTokenAvailable !== null && liveTokenAvailable <= 0 ? (
                  <div className="rounded-2xl bg-[var(--amber-soft)] p-4 text-xs text-[var(--amber)]">
                    This stealth envelope currently holds <strong>0 {decrypted.token}</strong> on
                    BNB Smart Chain Mainnet (already claimed or swept).
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <label className="font-medium text-[var(--ink-secondary)]">
                          Claim To Any 0x BNB Address (or leave blank for GioPay Vault)
                        </label>
                      </div>
                      <input
                        type="text"
                        value={destinationAddr}
                        onChange={(e) => setDestinationAddr(e.target.value)}
                        placeholder="0x... destination address"
                        className="apple-input h-11 w-full rounded-2xl px-4 font-mono text-xs"
                      />
                    </div>

                    {actionError ? (
                      <p className="text-xs text-[var(--red)]">{actionError}</p>
                    ) : null}

                    <button
                      onClick={handleClaimOnMainnet}
                      disabled={busy || liveTokenAvailable === null}
                      className="apple-btn-primary flex h-12 w-full items-center justify-center gap-2 rounded-full text-sm"
                    >
                      {busy ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <ShieldCheck className="h-4 w-4" />
                      )}
                      <span>
                        {busy
                          ? "Broadcasting Mainnet Sweep..."
                          : `Claim ${decrypted.token} on BSC Mainnet`}
                      </span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        ) : payLink ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <Sparkles className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-lg font-semibold tracking-tight">
                  Pay {payLink.handle} on BSC Mainnet
                </h2>
                <p className="text-xs text-[var(--ink-secondary)]">
                  {payLink.memo}
                </p>
              </div>
            </div>

            {payTxHash ? (
              <div className="space-y-4 rounded-2xl bg-[var(--green-soft)] p-5 text-center">
                <CheckCircle2 className="mx-auto h-10 w-10 text-[var(--green)]" />
                <div>
                  <p className="text-lg font-semibold">Confirmed on BSC Mainnet</p>
                  <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                    Sent {payAmount} {payLink.token} to {payLink.handle}&apos;s
                    isolated vault address.
                  </p>
                </div>
                <a
                  href={`${BSCSCAN_TX_BASE}${payTxHash}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] hover:underline"
                >
                  <span>View TX on BscScan</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <button
                  onClick={onClose}
                  className="apple-btn-primary h-11 w-full rounded-full text-sm"
                >
                  Done
                </button>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[var(--ink-secondary)]">
                    Amount ({payLink.token} · BSC Mainnet)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="apple-input tabular-nums h-12 w-full rounded-2xl px-4 text-xl font-semibold"
                  />
                </div>

                <div className="space-y-1.5 rounded-2xl bg-[var(--bg-subtle)] p-3.5 text-xs">
                  <div className="flex items-center justify-between text-[var(--ink-secondary)]">
                    <span>Isolated Receive Vault</span>
                    <span className="font-mono text-[var(--ink-primary)]">
                      {payLink.stealthEvmAddress.slice(0, 8)}...
                      {payLink.stealthEvmAddress.slice(-6)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[var(--ink-secondary)]">
                    <span>AnomaPay Identity</span>
                    <span className="font-medium text-[var(--green)]">
                      {payDetails?.valid ? "CRC32 Verified (135B)" : "Verifying..."}
                    </span>
                  </div>
                </div>

                {actionError ? (
                  <p className="text-xs text-[var(--red)]">{actionError}</p>
                ) : null}

                <button
                  onClick={handlePayRequestMainnet}
                  disabled={busy}
                  className="apple-btn-primary flex h-12 w-full items-center justify-center gap-2 rounded-full text-sm"
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Lock className="h-4 w-4" />
                  )}
                  <span>
                    {busy
                      ? "Confirm in Wallet..."
                      : `Send ${payAmount || "0"} ${payLink.token} on BSC Mainnet`}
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
