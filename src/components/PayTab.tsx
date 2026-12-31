"use client";

import { useState } from "react";
import { isAddress, type Address } from "viem";
import {
  Check,
  Copy,
  ExternalLink,
  Gift,
  Link2,
  Loader2,
  Lock,
  MessageCircle,
  Send,
  Share2,
  Users,
  Wallet,
} from "lucide-react";
import {
  BEP20_CLAIM_GAS_STIPEND_BNB,
  createFundedMainnetEnvelopes,
  type MainnetTxRecord,
  type VaultSession,
} from "@/lib/anomaEngine";
import {
  BSCSCAN_TX_BASE,
  sendFromConnectedWalletMainnet,
  sendFromLocalKeyMainnet,
  type LiveWalletBalances,
  type MainnetTokenSymbol,
} from "@/lib/bsc";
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
  connectedAddress: Address | null;
  connectedBalances: LiveWalletBalances | null;
  vaultBalances: LiveWalletBalances | null;
  onConnectWallet: () => Promise<Address>;
  onEnsureVault: () => Promise<VaultSession>;
  onRecordTx: (record: MainnetTxRecord) => void;
  onRefreshBalances: () => Promise<void>;
  onOpenClaimPreview: (link: ClaimEnvelopeLink) => void;
  onOpenPayPreview: (link: PaymentRequestLink) => void;
  onHaptic: () => void;
}

interface GeneratedClaimCard {
  label: string;
  amount: string;
  token: MainnetTokenSymbol;
  url: string;
  fundingTxHash: string;
  payload: ClaimEnvelopeLink;
}

export function PayTab({
  vault,
  connectedAddress,
  connectedBalances,
  vaultBalances,
  onConnectWallet,
  onEnsureVault,
  onRecordTx,
  onRefreshBalances,
  onOpenClaimPreview,
  onOpenPayPreview,
  onHaptic,
}: PayTabProps) {
  const [mode, setMode] = useState<PaySubMode>("gift");
  const [fundingSource, setFundingSource] = useState<"connected" | "vault">(
    "connected"
  );
  const [token, setToken] = useState<MainnetTokenSymbol>("BNB");
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [directRecipientAddr, setDirectRecipientAddr] = useState("");
  const [splitCount, setSplitCount] = useState(2);
  const [handle, setHandle] = useState("@giopay");

  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [directTxHash, setDirectTxHash] = useState<string | null>(null);
  const [generatedClaims, setGeneratedClaims] = useState<GeneratedClaimCard[]>(
    []
  );
  const [requestLinkUrl, setRequestLinkUrl] = useState<string | null>(null);
  const [requestPayload, setRequestPayload] =
    useState<PaymentRequestLink | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const activeBalObj =
    fundingSource === "connected" ? connectedBalances : vaultBalances;

  const availableForToken = activeBalObj
    ? token === "BNB"
      ? activeBalObj.bnb
      : token === "USDT"
        ? activeBalObj.usdt
        : token === "USDC"
          ? activeBalObj.usdc
          : activeBalObj.wbnb
    : null;

  function copyText(id: string, text: string) {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    onHaptic();
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  }

  async function resolveFundingAccount(): Promise<Address | undefined> {
    if (fundingSource === "connected") {
      return connectedAddress || (await onConnectWallet());
    }
    return undefined;
  }

  async function handleGiftOrDirectSend(e: React.FormEvent) {
    e.preventDefault();
    const amtNum = Number(amount);
    if (!Number.isFinite(amtNum) || amtNum <= 0) {
      setError("Enter a real mainnet amount greater than 0.");
      return;
    }

    setBusy(true);
    setError(null);
    setDirectTxHash(null);
    setProgressText(null);
    onHaptic();

    try {
      const trimmedDest = directRecipientAddr.trim();
      const fromAddr = await resolveFundingAccount();

      // Option 1: Direct BSC Mainnet transfer to a 0x address
      if (trimmedDest) {
        if (!isAddress(trimmedDest)) {
          throw new Error(
            "Enter a valid 0x BNB address, or leave blank to create a private WhatsApp/Telegram claim link."
          );
        }
        setProgressText(`Confirm ${amount} ${token} on BSC Mainnet...`);
        let hash: `0x${string}`;
        if (fundingSource === "connected" && fromAddr) {
          hash = await sendFromConnectedWalletMainnet({
            from: fromAddr,
            to: trimmedDest as Address,
            amount,
            token,
          });
        } else {
          const session = await onEnsureVault();
          const sent = await sendFromLocalKeyMainnet({
            privateKeyHex: session.stealthPrivateKeyHex,
            to: trimmedDest as Address,
            amount,
            token,
          });
          hash = sent.hash;
        }
        setDirectTxHash(hash);
        onRecordTx({
          id: `send_${Date.now().toString(36)}`,
          kind: "send",
          amount,
          token,
          txHash: hash,
          targetAddress: trimmedDest as Address,
          memo: memo.trim() || "Direct BSC Mainnet transfer",
          createdAt: new Date().toISOString(),
        });
        await onRefreshBalances();
        return;
      }

      // Option 2: Real BSC Mainnet Stealth Gift Envelope Link
      const session = await onEnsureVault();
      const { envelopes, records } = await createFundedMainnetEnvelopes({
        session,
        fundingSource,
        connectedAddress: fromAddr,
        token,
        recipients: [{ label: "Private Gift Envelope", amount }],
        memo: memo.trim() || "Private gift via GioPay",
        onProgress: setProgressText,
      });

      records.forEach((r) => onRecordTx(r));
      await onRefreshBalances();

      const origin =
        typeof window !== "undefined"
          ? window.location.origin
          : "https://giopay.vercel.app";

      const cards: GeneratedClaimCard[] = envelopes.map((env) => {
        const payload: ClaimEnvelopeLink = {
          v: 2,
          kind: "gift",
          id: `gift_${Date.now().toString(36)}`,
          amount: env.amount,
          token: env.token,
          memo: memo.trim() || "Private gift via GioPay",
          senderAlias: handle.trim() || "GioPay Sender",
          stealthAddress: env.stealthAddress,
          fundingTxHash: env.fundingTxHash,
          slotIndex: env.slotIndex,
          totalSlots: env.totalSlots,
          ciphertext: env.ciphertext,
          linkSecretHex: env.linkSecretHex,
          actionDigest: env.actionTreeRootHex,
          createdAt: new Date().toISOString(),
        };
        return {
          label: "Mainnet Gift Claim Link",
          amount: env.amount,
          token: env.token,
          url: encodeClaimLink(origin, payload),
          fundingTxHash: env.fundingTxHash,
          payload,
        };
      });

      setGeneratedClaims(cards);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Mainnet transaction failed.");
    } finally {
      setBusy(false);
      setProgressText(null);
    }
  }

  async function handleMainnetSplit(e: React.FormEvent) {
    e.preventDefault();
    const totalNum = Number(amount);
    if (!Number.isFinite(totalNum) || totalNum <= 0) {
      setError("Enter a real total amount greater than 0 to split.");
      return;
    }

    setBusy(true);
    setError(null);
    setProgressText(null);
    onHaptic();

    try {
      const fromAddr = await resolveFundingAccount();
      const session = await onEnsureVault();
      const each = Number((totalNum / splitCount).toFixed(6)).toString();
      const recipients = Array.from({ length: splitCount }, (_, i) => ({
        label: `Friend #${i + 1} Share`,
        amount: each,
      }));

      const { envelopes, records } = await createFundedMainnetEnvelopes({
        session,
        fundingSource,
        connectedAddress: fromAddr,
        token,
        recipients,
        memo: memo.trim() || `${splitCount}-way mainnet split`,
        onProgress: setProgressText,
      });

      records.forEach((r) => onRecordTx(r));
      await onRefreshBalances();

      const origin =
        typeof window !== "undefined"
          ? window.location.origin
          : "https://giopay.vercel.app";

      const cards: GeneratedClaimCard[] = envelopes.map((env) => {
        const payload: ClaimEnvelopeLink = {
          v: 2,
          kind: "split",
          id: `split_${Date.now().toString(36)}_${env.slotIndex}`,
          amount: env.amount,
          token: env.token,
          memo: memo.trim() || `${splitCount}-way split`,
          senderAlias: handle.trim() || "Group Split Host",
          stealthAddress: env.stealthAddress,
          fundingTxHash: env.fundingTxHash,
          slotIndex: env.slotIndex,
          totalSlots: splitCount,
          ciphertext: env.ciphertext,
          linkSecretHex: env.linkSecretHex,
          actionDigest: env.actionTreeRootHex,
          createdAt: new Date().toISOString(),
        };
        return {
          label: `Friend #${env.slotIndex} Mainnet Share`,
          amount: env.amount,
          token: env.token,
          url: encodeClaimLink(origin, payload),
          fundingTxHash: env.fundingTxHash,
          payload,
        };
      });

      setGeneratedClaims(cards);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Mainnet split failed.");
    } finally {
      setBusy(false);
      setProgressText(null);
    }
  }

  async function handleGenerateRequest(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    onHaptic();
    try {
      const session = await onEnsureVault();
      const origin =
        typeof window !== "undefined"
          ? window.location.origin
          : "https://giopay.vercel.app";
      const amtNum = Number(amount);
      const payload: PaymentRequestLink = {
        v: 2,
        handle: handle.trim() || "@giopay",
        payAddress: session.payAddress,
        stealthEvmAddress: session.stealthEvmAddress,
        amount: Number.isFinite(amtNum) && amtNum > 0 ? amount : undefined,
        token,
        memo: memo.trim() || "Private BSC Mainnet payment",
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
      ? Number((Number(amount) / splitCount).toFixed(6)).toString()
      : "0";

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* Left: Apple Cash Real Mainnet Sheet */}
      <div className="apple-surface rounded-3xl p-5 sm:p-6 lg:col-span-7">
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

        {/* Funding Source Toggle (Connected Mainnet Wallet vs Passkey Vault) */}
        {mode !== "request" ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[var(--bg-inset)] px-3.5 py-2.5 text-xs">
            <span className="font-medium text-[var(--ink-secondary)]">
              Pay From (BSC Mainnet):
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFundingSource("connected")}
                className={`rounded-full px-3 py-1 font-semibold transition ${
                  fundingSource === "connected"
                    ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-sm"
                    : "text-[var(--ink-secondary)]"
                }`}
              >
                {connectedAddress
                  ? `Wallet (${connectedAddress.slice(0, 6)}...)`
                  : "Browser Wallet"}
              </button>
              <button
                type="button"
                onClick={() => setFundingSource("vault")}
                className={`rounded-full px-3 py-1 font-semibold transition ${
                  fundingSource === "vault"
                    ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-sm"
                    : "text-[var(--ink-secondary)]"
                }`}
              >
                Passkey Vault
              </button>
            </div>
          </div>
        ) : null}

        <form
          onSubmit={
            mode === "gift"
              ? handleGiftOrDirectSend
              : mode === "split"
                ? handleMainnetSplit
                : handleGenerateRequest
          }
          className="mt-4 space-y-4"
        >
          {/* Real Amount Input */}
          <div className="rounded-2xl bg-[var(--bg-inset)] p-4">
            <div className="flex items-center justify-between text-xs text-[var(--ink-tertiary)]">
              <span>
                {mode === "split"
                  ? "Total Mainnet Amount"
                  : mode === "request"
                    ? "Requested Amount (Optional)"
                    : "BSC Mainnet Amount"}
              </span>
              <span className="tabular-nums">
                {availableForToken === null
                  ? fundingSource === "connected"
                    ? "Connect wallet to view live balance"
                    : "Activate vault to view live balance"
                  : `Live Balance: ${availableForToken.toFixed(token === "BNB" || token === "WBNB" ? 5 : 2)} ${token}`}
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
                {(["BNB", "USDT", "USDC"] as const).map((t) => (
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
          </div>

          {mode === "gift" ? (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                Direct 0x BNB Address (leave blank to fund a private WhatsApp/Telegram claim link)
              </label>
              <input
                type="text"
                value={directRecipientAddr}
                onChange={(e) => setDirectRecipientAddr(e.target.value)}
                placeholder="Optional 0x... recipient address"
                className="apple-input h-11 w-full rounded-2xl px-4 font-mono text-xs"
              />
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
                Each friend receives a freshly funded BSC Mainnet stealth claim
                address sealed with AnomaPay AES-256-GCM.
              </p>
            </div>
          ) : (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                Your Handle or Display Name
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

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
              Private Note (Encrypted Inside Envelope)
            </label>
            <input
              type="text"
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              placeholder="Optional note..."
              className="apple-input h-11 w-full rounded-2xl px-4 text-sm"
            />
          </div>

          {progressText ? (
            <div className="flex items-center gap-2 rounded-2xl bg-[var(--accent-soft)] px-4 py-3 text-xs font-medium text-[var(--accent)]">
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
              <span>{progressText}</span>
            </div>
          ) : null}

          {directTxHash ? (
            <div className="flex items-center justify-between rounded-2xl bg-[var(--green-soft)] px-4 py-3 text-xs font-medium text-[var(--green)]">
              <span>Confirmed on BSC Mainnet!</span>
              <a
                href={`${BSCSCAN_TX_BASE}${directTxHash}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 underline"
              >
                <span>BscScan TX</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          ) : null}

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
                ? "Waiting for BSC Mainnet..."
                : mode === "gift"
                  ? directRecipientAddr.trim()
                    ? `Send ${amount || "0"} ${token} on BSC Mainnet`
                    : `Fund ${amount || "0"} ${token} Private Gift on Mainnet`
                  : mode === "split"
                    ? `Fund ${splitCount}-Way Split on BSC Mainnet`
                    : "Generate Isolated Request & QR Link"}
            </span>
          </button>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ink-tertiary)]">
            <span className="flex items-center gap-1">
              <Lock className="h-3.5 w-3.5 text-[var(--green)]" />
              {token === "BNB"
                ? "Recipient claims directly on BSC Mainnet (gas deducted from envelope)"
                : `Includes ${BEP20_CLAIM_GAS_STIPEND_BNB} BNB gas stipend so recipient claims ${token} with 0 BNB`}
            </span>
            {!connectedAddress && fundingSource === "connected" && mode !== "request" ? (
              <button
                type="button"
                onClick={() => onConnectWallet().catch((e) => setError(e.message))}
                className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] hover:underline"
              >
                <Wallet className="h-3 w-3" />
                <span>Connect Wallet</span>
              </button>
            ) : null}
          </div>
        </form>
      </div>

      {/* Right: Shareable Mainnet Links Output */}
      <div className="apple-surface flex flex-col justify-between rounded-3xl p-5 sm:p-6 lg:col-span-5">
        {mode === "request" && requestLinkUrl && requestPayload ? (
          <div className="animate-sheet-in space-y-5">
            <div>
              <h3 className="text-base font-semibold tracking-tight">
                Private Mainnet Request Link Ready
              </h3>
              <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                Routes payments into your isolated GioPay Passkey Vault (
                <span className="font-mono">
                  {requestPayload.stealthEvmAddress.slice(0, 8)}...
                </span>
                ) paired with your 135-byte AnomaPay Pay Address.
              </p>
            </div>

            <div className="flex justify-center">
              <QrCodeBox
                value={requestLinkUrl}
                label={`Scan to pay ${requestPayload.handle} on BSC Mainnet`}
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <a
                href={buildWhatsAppShareUrl(
                  `Pay ${requestPayload.handle} on BNB Smart Chain via GioPay${requestPayload.amount ? ` (${requestPayload.amount} ${requestPayload.token})` : ""} — ${requestPayload.memo}`,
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
                  `Pay ${requestPayload.handle} on BNB Smart Chain via GioPay`,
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
                <span>{copiedId === "req" ? "Copied" : "Copy Link"}</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenPayPreview(requestPayload)}
                className="apple-btn-secondary flex h-10 flex-1 items-center justify-center rounded-xl text-xs"
              >
                Open Pay Sheet
              </button>
            </div>
          </div>
        ) : generatedClaims.length > 0 ? (
          <div className="animate-sheet-in space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold tracking-tight">
                  Funded on BSC Mainnet
                </h3>
                <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                  Real mainnet funds confirmed in fresh stealth escrow.
                </p>
              </div>
              <span className="rounded-full bg-[var(--green-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--green)]">
                Mainnet Live
              </span>
            </div>

            <div className="max-h-[360px] space-y-3 overflow-y-auto pr-1">
              {generatedClaims.map((card, idx) => {
                const msg =
                  card.payload.kind === "split"
                    ? `Here is your ${card.amount} ${card.token} BNB Smart Chain share ("${card.payload.memo}") via GioPay. Claim directly to any wallet:`
                    : `You received ${card.amount} ${card.token} on BNB Smart Chain ("${card.payload.memo}") via GioPay. Claim privately to any wallet:`;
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
                    <a
                      href={`${BSCSCAN_TX_BASE}${card.fundingTxHash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-flex items-center gap-1 font-mono text-[11px] text-[var(--accent)] hover:underline"
                    >
                      <span>BscScan: {card.fundingTxHash.slice(0, 14)}...</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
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
                        Claim / Reclaim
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
              Real BSC Mainnet Private Links
            </h3>
            <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-[var(--ink-secondary)]">
              Every gift link and split share is backed by real BNB, USDT, or
              USDC confirmed on BNB Smart Chain Mainnet — never simulated.
            </p>
            <div className="mt-5 w-full space-y-2 rounded-2xl bg-[var(--bg-inset)] p-4 text-left text-xs text-[var(--ink-secondary)]">
              <p className="font-semibold text-[var(--ink-primary)]">
                End-to-end Mainnet flow:
              </p>
              <p>1. Fund a fresh ephemeral stealth address on BSC Mainnet (56).</p>
              <p>2. Seal the claim key with AnomaPay AES-256-GCM inside the link.</p>
              <p>3. Share via WhatsApp or Telegram — recipient sweeps on-chain to any wallet.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
