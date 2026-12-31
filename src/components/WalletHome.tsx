"use client";

import { useEffect, useState } from "react";
import { isAddress, type Address } from "viem";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Fingerprint,
  Gift,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  MessageCircle,
  QrCode,
  RefreshCw,
  Send,
  Shield,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react";
import {
  BEP20_CLAIM_GAS_STIPEND_BNB,
  clearSavedVaultSession,
  createFundedMainnetEnvelopes,
  createInstantAnomaVault,
  createPasskeyAnomaVault,
  inspectAnomaPayAddress,
  type DecodedPayAddressDetails,
  type MainnetTxRecord,
  type VaultSession,
} from "@/lib/anomaEngine";
import {
  ANOMA_BSC_PROTOCOL_ADAPTER,
  BSCSCAN_ADDR_BASE,
  BSCSCAN_TX_BASE,
  sendFromConnectedWalletMainnet,
  sendFromLocalKeyMainnet,
  type LiveWalletBalances,
  type MainnetTokenSymbol,
  type ProtocolAdapterStatus,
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

export type AccountMode = "passkey" | "wallet" | null;
type ActiveSheet = "send" | "split" | "request" | "receive";

interface GeneratedClaimCard {
  label: string;
  amount: string;
  token: MainnetTokenSymbol;
  url: string;
  fundingTxHash: string;
  payload: ClaimEnvelopeLink;
}

interface WalletHomeProps {
  accountMode: AccountMode;
  vault: VaultSession | null;
  connectedAddress: Address | null;
  activeBalances: LiveWalletBalances | null;
  loadingBalances: boolean;
  history: MainnetTxRecord[];
  protocolAdapter: ProtocolAdapterStatus | null;
  onSelectMode: (mode: AccountMode) => void;
  onConnectWallet: () => Promise<Address>;
  onVaultChange: (session: VaultSession | null) => void;
  onEnsureVault: () => Promise<VaultSession>;
  onRecordTx: (record: MainnetTxRecord) => void;
  onRefreshBalances: () => Promise<void>;
  onOpenClaimPreview: (link: ClaimEnvelopeLink) => void;
  onOpenPayPreview: (link: PaymentRequestLink) => void;
  onHaptic: () => void;
}

export function WalletHome({
  accountMode,
  vault,
  connectedAddress,
  activeBalances,
  loadingBalances,
  history,
  protocolAdapter,
  onSelectMode,
  onConnectWallet,
  onVaultChange,
  onEnsureVault,
  onRecordTx,
  onRefreshBalances,
  onOpenClaimPreview,
  onOpenPayPreview,
  onHaptic,
}: WalletHomeProps) {
  const [onboardingBusy, setOnboardingBusy] = useState<"passkey" | "instant" | "wallet" | null>(null);
  const [onboardingError, setOnboardingError] = useState<string | null>(null);

  // Active Apple Cash sheet
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>("send");
  const [sendStyle, setSendStyle] = useState<"gift" | "direct">("gift");
  const [token, setToken] = useState<MainnetTokenSymbol>("BNB");
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [directDest, setDirectDest] = useState("");
  const [splitCount, setSplitCount] = useState(2);
  const [handle, setHandle] = useState("@giopay");

  // Execution state & 3-step Apple progress
  const [busy, setBusy] = useState(false);
  const [stepIndex, setStepIndex] = useState<0 | 1 | 2 | 3>(0);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [directTxHash, setDirectTxHash] = useState<string | null>(null);
  const [generatedClaims, setGeneratedClaims] = useState<GeneratedClaimCard[]>([]);
  const [requestLinkUrl, setRequestLinkUrl] = useState<string | null>(null);
  const [requestPayload, setRequestPayload] = useState<PaymentRequestLink | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Quick Deposit from Browser Wallet into Passkey Vault
  const [depositAmount, setDepositAmount] = useState("");
  const [depositToken, setDepositToken] = useState<MainnetTokenSymbol>("BNB");
  const [depositBusy, setDepositBusy] = useState(false);
  const [depositTx, setDepositTx] = useState<string | null>(null);
  const [depositError, setDepositError] = useState<string | null>(null);

  // Collapsible Security & Keys drawer (keeps main UI calm & clutter-free)
  const [showSecurity, setShowSecurity] = useState(false);
  const [showBackupKey, setShowBackupKey] = useState(false);
  const [decodedKeys, setDecodedKeys] = useState<DecodedPayAddressDetails | null>(null);

  useEffect(() => {
    if (!vault?.payAddress) {
      setDecodedKeys(null);
      return;
    }
    let active = true;
    inspectAnomaPayAddress(vault.payAddress)
      .then((d) => {
        if (active) setDecodedKeys(d);
      })
      .catch(() => {
        if (active) setDecodedKeys(null);
      });
    return () => {
      active = false;
    };
  }, [vault?.payAddress]);

  function copy(id: string, val: string) {
    navigator.clipboard.writeText(val).catch(() => {});
    setCopiedId(id);
    onHaptic();
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  }

  // Onboarding handlers
  async function handleChoosePasskey() {
    setOnboardingBusy("passkey");
    setOnboardingError(null);
    onHaptic();
    try {
      const session = await createPasskeyAnomaVault("GioPay Mainnet Vault");
      onVaultChange(session);
      onSelectMode("passkey");
    } catch (err) {
      setOnboardingError(
        err instanceof Error ? err.message : "Passkey sign-in was cancelled."
      );
    } finally {
      setOnboardingBusy(null);
    }
  }

  async function handleChooseInstantVault() {
    setOnboardingBusy("instant");
    setOnboardingError(null);
    onHaptic();
    try {
      const session = await createInstantAnomaVault("GioPay Mainnet Vault");
      onVaultChange(session);
      onSelectMode("passkey");
    } catch (err) {
      setOnboardingError(
        err instanceof Error ? err.message : "Could not initialize vault."
      );
    } finally {
      setOnboardingBusy(null);
    }
  }

  async function handleChooseBrowserWallet() {
    setOnboardingBusy("wallet");
    setOnboardingError(null);
    onHaptic();
    try {
      await onConnectWallet();
      onSelectMode("wallet");
    } catch (err) {
      setOnboardingError(
        err instanceof Error ? err.message : "Could not connect wallet."
      );
    } finally {
      setOnboardingBusy(null);
    }
  }

  // ---------------------------------------------------------------------------
  // STATE A: UNIFIED ONE-STEP ENTRY CHOICE (ZERO CONFUSION!)
  // ---------------------------------------------------------------------------
  if (!accountMode) {
    return (
      <div className="space-y-5">
        <div className="grid gap-4 md:grid-cols-2">
          {/* Option 1: Passkey Vault */}
          <div className="apple-surface flex flex-col justify-between rounded-3xl p-6">
            <div>
              <div className="flex items-center justify-between">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Fingerprint className="h-6 w-6" />
                </div>
                <span className="rounded-full bg-[var(--green-soft)] px-3 py-1 text-xs font-semibold text-[var(--green)]">
                  No Wallet Needed
                </span>
              </div>
              <h2 className="mt-5 text-xl font-semibold tracking-tight">
                Continue with Passkey
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
                Sign in with FaceID, TouchID, or Windows Hello. GioPay creates
                your own private BNB Smart Chain Mainnet address and 135-byte
                AnomaPay identity automatically.
              </p>
            </div>

            <div className="mt-6 space-y-2.5">
              <button
                type="button"
                onClick={handleChoosePasskey}
                disabled={onboardingBusy !== null}
                className="apple-btn-primary flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm"
              >
                {onboardingBusy === "passkey" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Fingerprint className="h-4 w-4" />
                )}
                <span>Create Passkey Vault</span>
              </button>
              <button
                type="button"
                onClick={handleChooseInstantVault}
                disabled={onboardingBusy !== null}
                className="w-full py-1.5 text-xs font-medium text-[var(--ink-tertiary)] transition hover:text-[var(--ink-primary)]"
              >
                {onboardingBusy === "instant"
                  ? "Creating local vault..."
                  : "Or start instant local vault without biometrics"}
              </button>
            </div>
          </div>

          {/* Option 2: Existing Wallet */}
          <div className="apple-surface flex flex-col justify-between rounded-3xl p-6">
            <div>
              <div className="flex items-center justify-between">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-subtle)] text-[var(--ink-primary)]">
                  <Wallet className="h-6 w-6" />
                </div>
                <span className="rounded-full bg-[var(--bg-subtle)] px-3 py-1 text-xs font-semibold text-[var(--ink-secondary)]">
                  MetaMask · Rabby · OKX
                </span>
              </div>
              <h2 className="mt-5 text-xl font-semibold tracking-tight">
                Connect Existing Wallet
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
                Already hold BNB, USDT, or USDC? Connect in one tap to fund
                WhatsApp and Telegram gift links, split bills, or audit your
                wallet&apos;s public exposure.
              </p>
            </div>

            <div className="mt-6 space-y-2.5">
              <button
                type="button"
                onClick={handleChooseBrowserWallet}
                disabled={onboardingBusy !== null}
                className="apple-btn-secondary flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold"
              >
                {onboardingBusy === "wallet" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Wallet className="h-4 w-4" />
                )}
                <span>Connect Browser Wallet</span>
              </button>
              <p className="py-1.5 text-center text-xs text-[var(--ink-tertiary)]">
                Auto-switches to BNB Smart Chain Mainnet (Chain ID 56)
              </p>
            </div>
          </div>
        </div>

        {onboardingError ? (
          <div className="flex items-center gap-2 rounded-2xl bg-[var(--red-soft)] px-4 py-3 text-sm text-[var(--red)]">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{onboardingError}</span>
          </div>
        ) : null}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // STATE B: PURE APPLE CASH HOME (ONE CARD + 3 BIG BUTTONS + GUIDED SHEET)
  // ---------------------------------------------------------------------------
  const activeAddress =
    accountMode === "passkey" ? vault?.stealthEvmAddress : connectedAddress;
  const fundingSource: "connected" | "vault" =
    accountMode === "passkey" ? "vault" : "connected";

  const availableForToken = activeBalances
    ? token === "BNB"
      ? activeBalances.bnb
      : token === "USDT"
        ? activeBalances.usdt
        : activeBalances.usdc
    : 0;

  const isVaultEmpty =
    accountMode === "passkey" &&
    activeBalances !== null &&
    activeBalances.totalUsd < 0.01;

  const perPerson =
    Number.isFinite(Number(amount)) && Number(amount) > 0
      ? Number((Number(amount) / splitCount).toFixed(6)).toString()
      : "0";

  async function handleSendOrGift(e: React.FormEvent) {
    e.preventDefault();
    const amtNum = Number(amount);
    if (!Number.isFinite(amtNum) || amtNum <= 0) {
      setError("Enter an amount greater than 0.");
      return;
    }

    setBusy(true);
    setError(null);
    setDirectTxHash(null);
    setGeneratedClaims([]);
    setStepIndex(1);
    onHaptic();

    try {
      const fromAddr =
        fundingSource === "connected"
          ? connectedAddress || (await onConnectWallet())
          : undefined;

      if (sendStyle === "direct") {
        const dest = directDest.trim();
        if (!isAddress(dest)) {
          throw new Error("Enter a valid 0x BNB Smart Chain address.");
        }
        setStepIndex(2);
        setProgressText(`Confirm ${amount} ${token} on BSC Mainnet...`);

        let hash: `0x${string}`;
        if (fundingSource === "connected" && fromAddr) {
          hash = await sendFromConnectedWalletMainnet({
            from: fromAddr,
            to: dest as Address,
            amount,
            token,
          });
        } else {
          const session = await onEnsureVault();
          const sent = await sendFromLocalKeyMainnet({
            privateKeyHex: session.stealthPrivateKeyHex,
            to: dest as Address,
            amount,
            token,
          });
          hash = sent.hash;
        }
        setStepIndex(3);
        setDirectTxHash(hash);
        onRecordTx({
          id: `send_${Date.now().toString(36)}`,
          kind: "send",
          amount,
          token,
          txHash: hash,
          targetAddress: dest as Address,
          memo: memo.trim() || "Direct BSC Mainnet transfer",
          createdAt: new Date().toISOString(),
        });
        await onRefreshBalances();
        return;
      }

      // Private WhatsApp / Telegram Gift Link
      const session = await onEnsureVault();
      setStepIndex(2);
      const { envelopes, records } = await createFundedMainnetEnvelopes({
        session,
        fundingSource,
        connectedAddress: fromAddr,
        token,
        recipients: [{ label: "Private Gift Link", amount }],
        memo: memo.trim() || "Private gift via GioPay",
        onProgress: setProgressText,
      });

      records.forEach((r) => onRecordTx(r));
      await onRefreshBalances();
      setStepIndex(3);

      const origin =
        typeof window !== "undefined"
          ? window.location.origin
          : "https://giopay.vercel.app";

      setGeneratedClaims(
        envelopes.map((env) => {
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
            label: "Private Mainnet Gift Link",
            amount: env.amount,
            token: env.token,
            url: encodeClaimLink(origin, payload),
            fundingTxHash: env.fundingTxHash,
            payload,
          };
        })
      );
    } catch (err) {
      setStepIndex(0);
      setError(err instanceof Error ? err.message : "Transaction failed.");
    } finally {
      setBusy(false);
      setProgressText(null);
    }
  }

  async function handleSplit(e: React.FormEvent) {
    e.preventDefault();
    const totalNum = Number(amount);
    if (!Number.isFinite(totalNum) || totalNum <= 0) {
      setError("Enter a total amount greater than 0.");
      return;
    }

    setBusy(true);
    setError(null);
    setGeneratedClaims([]);
    setStepIndex(1);
    onHaptic();

    try {
      const fromAddr =
        fundingSource === "connected"
          ? connectedAddress || (await onConnectWallet())
          : undefined;
      const session = await onEnsureVault();
      const each = Number((totalNum / splitCount).toFixed(6)).toString();
      const recipients = Array.from({ length: splitCount }, (_, i) => ({
        label: `Friend #${i + 1}`,
        amount: each,
      }));

      setStepIndex(2);
      const { envelopes, records } = await createFundedMainnetEnvelopes({
        session,
        fundingSource,
        connectedAddress: fromAddr,
        token,
        recipients,
        memo: memo.trim() || `${splitCount}-way split`,
        onProgress: setProgressText,
      });

      records.forEach((r) => onRecordTx(r));
      await onRefreshBalances();
      setStepIndex(3);

      const origin =
        typeof window !== "undefined"
          ? window.location.origin
          : "https://giopay.vercel.app";

      setGeneratedClaims(
        envelopes.map((env) => {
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
            label: `Friend #${env.slotIndex} Share`,
            amount: env.amount,
            token: env.token,
            url: encodeClaimLink(origin, payload),
            fundingTxHash: env.fundingTxHash,
            payload,
          };
        })
      );
    } catch (err) {
      setStepIndex(0);
      setError(err instanceof Error ? err.message : "Split failed.");
    } finally {
      setBusy(false);
      setProgressText(null);
    }
  }

  async function handleRequest(e: React.FormEvent) {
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

  async function handleDepositFromMetaMask(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(depositAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setDepositError("Enter an amount greater than 0.");
      return;
    }
    setDepositBusy(true);
    setDepositError(null);
    setDepositTx(null);
    try {
      const from = connectedAddress || (await onConnectWallet());
      const session = await onEnsureVault();
      const hash = await sendFromConnectedWalletMainnet({
        from,
        to: session.stealthEvmAddress,
        amount: depositAmount,
        token: depositToken,
      });
      setDepositTx(hash);
      onRecordTx({
        id: `dep_${Date.now().toString(36)}`,
        kind: "deposit",
        amount: depositAmount,
        token: depositToken,
        txHash: hash,
        targetAddress: session.stealthEvmAddress,
        memo: "Funded Passkey Vault on BSC Mainnet",
        createdAt: new Date().toISOString(),
      });
      await onRefreshBalances();
    } catch (err) {
      setDepositError(err instanceof Error ? err.message : "Deposit failed.");
    } finally {
      setDepositBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-5 lg:grid-cols-12">
        {/* LEFT COLUMN: Single Apple Cash Card + 3 Big Action Buttons */}
        <div className="space-y-4 lg:col-span-5">
          {/* Apple Cash Card */}
          <div className="wallet-card rounded-[28px] p-6 text-white">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/12">
                  {accountMode === "passkey" ? (
                    <Fingerprint className="h-4 w-4 text-emerald-300" />
                  ) : (
                    <Wallet className="h-4 w-4 text-sky-300" />
                  )}
                </div>
                <div>
                  <p className="text-sm font-semibold tracking-tight">
                    {accountMode === "passkey"
                      ? "Passkey Vault"
                      : "Connected Wallet"}
                  </p>
                  <p className="font-mono text-[11px] text-white/60">
                    {activeAddress
                      ? `${activeAddress.slice(0, 8)}...${activeAddress.slice(-6)}`
                      : "BSC Mainnet"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onRefreshBalances()}
                disabled={loadingBalances}
                className="inline-flex h-8 items-center gap-1 rounded-full bg-white/10 px-2.5 text-[11px] font-medium text-white/90 hover:bg-white/15"
              >
                <RefreshCw
                  className={`h-3 w-3 ${loadingBalances ? "animate-spin" : ""}`}
                />
                <span>Refresh</span>
              </button>
            </div>

            <div className="mt-7">
              <p className="text-xs text-white/60">Live BSC Mainnet Balance</p>
              <p className="tabular-nums mt-1 text-4xl font-semibold tracking-tight">
                {activeBalances
                  ? `$${activeBalances.totalUsd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                  : loadingBalances
                    ? "Checking..."
                    : "$0.00"}
              </p>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-2">
              <div className="rounded-2xl bg-white/8 p-3">
                <p className="text-[11px] text-white/60">BNB</p>
                <p className="tabular-nums mt-0.5 text-sm font-semibold">
                  {activeBalances ? activeBalances.bnb.toFixed(4) : "0.0000"}
                </p>
              </div>
              <div className="rounded-2xl bg-white/8 p-3">
                <p className="text-[11px] text-white/60">USDT</p>
                <p className="tabular-nums mt-0.5 text-sm font-semibold">
                  {activeBalances ? activeBalances.usdt.toFixed(2) : "0.00"}
                </p>
              </div>
              <div className="rounded-2xl bg-white/8 p-3">
                <p className="text-[11px] text-white/60">USDC</p>
                <p className="tabular-nums mt-0.5 text-sm font-semibold">
                  {activeBalances ? activeBalances.usdc.toFixed(2) : "0.00"}
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-4 text-xs">
              <button
                type="button"
                onClick={() => {
                  setActiveSheet("receive");
                  onHaptic();
                }}
                className="inline-flex items-center gap-1.5 font-medium text-white/90 hover:text-white"
              >
                <QrCode className="h-3.5 w-3.5" />
                <span>Add Funds / QR</span>
              </button>
              <button
                type="button"
                onClick={() => setShowSecurity((v) => !v)}
                className="inline-flex items-center gap-1 font-medium text-white/75 hover:text-white"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Security &amp; Keys</span>
                {showSecurity ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* 3 Giant Apple Cash Action Buttons */}
          <div className="grid grid-cols-3 gap-2.5">
            {(
              [
                { id: "send", label: "Send / Gift", Icon: Gift },
                { id: "split", label: "Split Bill", Icon: Users },
                { id: "request", label: "Request", Icon: Link2 },
              ] as const
            ).map(({ id, label, Icon }) => {
              const selected = activeSheet === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setActiveSheet(id);
                    setError(null);
                    setStepIndex(0);
                    onHaptic();
                  }}
                  className={`flex flex-col items-center justify-center gap-2 rounded-3xl border py-4 text-xs font-semibold transition ${
                    selected
                      ? "border-[var(--accent)] bg-[var(--accent)] text-white shadow-sm"
                      : "apple-surface text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          {/* Friendly $0.00 Guidance for Passkey Users */}
          {isVaultEmpty && activeSheet !== "receive" && activeSheet !== "request" ? (
            <div className="apple-surface rounded-3xl p-4 text-xs">
              <p className="font-semibold text-[var(--ink-primary)]">
                Your Passkey Vault is at $0.00
              </p>
              <p className="mt-1 text-[var(--ink-secondary)]">
                Add real BNB, USDT, or USDC to start sending — either deposit
                via QR or switch to your MetaMask / Rabby wallet.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setActiveSheet("receive")}
                  className="apple-btn-primary h-9 rounded-xl px-3.5 text-xs"
                >
                  Add Funds Now
                </button>
                <button
                  type="button"
                  onClick={handleChooseBrowserWallet}
                  className="apple-btn-secondary h-9 rounded-xl px-3.5 text-xs"
                >
                  Switch to MetaMask / Rabby
                </button>
              </div>
            </div>
          ) : null}

          {/* Collapsible Security & Keys Drawer (tucked away cleanly!) */}
          {showSecurity ? (
            <div className="apple-surface animate-sheet-in space-y-4 rounded-3xl p-5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[var(--ink-primary)]">
                  Security &amp; AnomaPay Keys
                </span>
                <button
                  type="button"
                  onClick={() =>
                    accountMode === "passkey"
                      ? handleChooseBrowserWallet()
                      : vault
                        ? onSelectMode("passkey")
                        : handleChoosePasskey()
                  }
                  className="font-semibold text-[var(--accent)] hover:underline"
                >
                  Switch to{" "}
                  {accountMode === "passkey" ? "Browser Wallet" : "Passkey Vault"}
                </button>
              </div>

              {vault ? (
                <>
                  <div className="space-y-2 rounded-2xl bg-[var(--bg-inset)] p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[var(--green)]">
                        135-Byte AnomaPay Address
                      </span>
                      <button
                        type="button"
                        onClick={() => copy("anoma", vault.payAddress)}
                        className="inline-flex items-center gap-1 font-medium text-[var(--ink-primary)]"
                      >
                        {copiedId === "anoma" ? (
                          <Check className="h-3.5 w-3.5 text-[var(--green)]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedId === "anoma" ? "Copied" : "Copy"}</span>
                      </button>
                    </div>
                    <p className="truncate font-mono text-[11px] text-[var(--ink-secondary)]">
                      {vault.payAddress}
                    </p>
                    {decodedKeys ? (
                      <div className="space-y-1 border-t border-[var(--border-hairline)] pt-2 font-mono text-[10px] text-[var(--ink-tertiary)]">
                        <p>Authority (33B): {decodedKeys.authorityPublicKeyHex.slice(0, 24)}...</p>
                        <p>Discovery (33B): {decodedKeys.discoveryPublicKeyHex.slice(0, 24)}...</p>
                        <p>Encryption (33B): {decodedKeys.encryptionPublicKeyHex.slice(0, 24)}...</p>
                        <p>Nullifier Cmt (32B): {decodedKeys.nullifierKeyCommitmentHex.slice(0, 24)}...</p>
                      </div>
                    ) : null}
                  </div>

                  <div className="space-y-2 rounded-2xl bg-[var(--bg-inset)] p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">Self-Custodial Backup Key</span>
                      <button
                        type="button"
                        onClick={() => setShowBackupKey((v) => !v)}
                        className="inline-flex items-center gap-1 font-medium text-[var(--accent)]"
                      >
                        {showBackupKey ? (
                          <>
                            <EyeOff className="h-3.5 w-3.5" />
                            <span>Hide</span>
                          </>
                        ) : (
                          <>
                            <Eye className="h-3.5 w-3.5" />
                            <span>Reveal</span>
                          </>
                        )}
                      </button>
                    </div>
                    {showBackupKey ? (
                      <div className="space-y-2">
                        <p className="break-all rounded-xl bg-[var(--bg-elevated)] p-2.5 font-mono text-[11px]">
                          {vault.stealthPrivateKeyHex}
                        </p>
                        <div className="flex justify-between">
                          <button
                            type="button"
                            onClick={() => copy("pk", vault.stealthPrivateKeyHex)}
                            className="apple-btn-secondary h-8 rounded-xl px-3 text-[11px]"
                          >
                            {copiedId === "pk" ? "Copied Key" : "Copy Private Key"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              clearSavedVaultSession();
                              onVaultChange(null);
                              onSelectMode(null);
                            }}
                            className="text-[11px] font-medium text-[var(--red)] hover:underline"
                          >
                            Sign Out &amp; Reset
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-[11px] text-[var(--ink-secondary)]">
                        Back up your key anytime to import your vault into Rabby or MetaMask.
                      </p>
                    )}
                  </div>
                </>
              ) : null}

              <div className="flex items-center justify-between border-t border-[var(--border-hairline)] pt-3 text-[11px] text-[var(--ink-secondary)]">
                <a
                  href={`${BSCSCAN_ADDR_BASE}${ANOMA_BSC_PROTOCOL_ADAPTER}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono hover:text-[var(--accent)]"
                >
                  <span>
                    AnomaPay Adapter: {ANOMA_BSC_PROTOCOL_ADAPTER.slice(0, 8)}...
                  </span>
                  <ExternalLink className="h-3 w-3" />
                </a>
                <a
                  href="https://anomapay.app"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] hover:underline"
                >
                  <span>anomapay.app</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          ) : null}
        </div>

        {/* RIGHT COLUMN: Single Focused Action Sheet */}
        <div className="apple-surface rounded-3xl p-5 sm:p-6 lg:col-span-7">
          {activeSheet === "receive" ? (
            <div className="animate-sheet-in space-y-5">
              <div>
                <h2 className="text-lg font-semibold tracking-tight">
                  Add Real Mainnet Funds
                </h2>
                <p className="mt-0.5 text-sm text-[var(--ink-secondary)]">
                  Send BNB, USDT, or USDC on BNB Smart Chain Mainnet (BEP-20) to
                  your address below.
                </p>
              </div>

              {activeAddress ? (
                <div className="flex flex-col items-center gap-4 rounded-2xl bg-[var(--bg-inset)] p-5 sm:flex-row">
                  <QrCodeBox value={activeAddress} size={136} />
                  <div className="min-w-0 flex-1 space-y-2.5 text-center sm:text-left">
                    <p className="text-xs font-semibold text-[var(--ink-secondary)]">
                      {accountMode === "passkey"
                        ? "Your GioPay Passkey Vault (BSC Mainnet)"
                        : "Your Connected Wallet (BSC Mainnet)"}
                    </p>
                    <p className="break-all font-mono text-xs text-[var(--ink-primary)]">
                      {activeAddress}
                    </p>
                    <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
                      <button
                        type="button"
                        onClick={() => copy("addr", activeAddress)}
                        className="apple-btn-primary inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-xs"
                      >
                        {copiedId === "addr" ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {copiedId === "addr" ? "Copied Address" : "Copy 0x Address"}
                        </span>
                      </button>
                      <a
                        href={`${BSCSCAN_ADDR_BASE}${activeAddress}`}
                        target="_blank"
                        rel="noreferrer"
                        className="apple-btn-secondary inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs"
                      >
                        <span>BscScan</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </div>
                </div>
              ) : null}

              {accountMode === "passkey" ? (
                <form
                  onSubmit={handleDepositFromMetaMask}
                  className="space-y-3 rounded-2xl border border-[var(--border-hairline)] p-4"
                >
                  <div className="flex items-center gap-2">
                    <ArrowDownLeft className="h-4 w-4 text-[var(--green)]" />
                    <p className="text-sm font-semibold">
                      Or Fund Directly From MetaMask / Rabby
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={depositAmount}
                      onChange={(e) => setDepositAmount(e.target.value)}
                      placeholder="0.00"
                      className="apple-input tabular-nums h-11 flex-1 rounded-xl px-3.5 text-base font-semibold"
                    />
                    <select
                      value={depositToken}
                      onChange={(e) =>
                        setDepositToken(e.target.value as MainnetTokenSymbol)
                      }
                      className="apple-input h-11 rounded-xl px-3 text-xs font-semibold"
                    >
                      <option value="BNB">BNB</option>
                      <option value="USDT">USDT</option>
                      <option value="USDC">USDC</option>
                    </select>
                  </div>
                  {depositError ? (
                    <p className="text-xs text-[var(--red)]">{depositError}</p>
                  ) : null}
                  {depositTx ? (
                    <a
                      href={`${BSCSCAN_TX_BASE}${depositTx}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--green)] underline"
                    >
                      <span>Deposited! View BscScan TX</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  ) : null}
                  <button
                    type="submit"
                    disabled={depositBusy}
                    className="apple-btn-secondary flex h-11 w-full items-center justify-center gap-2 rounded-xl text-xs font-semibold"
                  >
                    {depositBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Wallet className="h-4 w-4" />
                    )}
                    <span>
                      {depositBusy
                        ? "Confirming on BSC Mainnet..."
                        : `Deposit ${depositAmount || "0"} ${depositToken} From Wallet`}
                    </span>
                  </button>
                </form>
              ) : null}
            </div>
          ) : activeSheet === "request" ? (
            <div className="animate-sheet-in space-y-5">
              <div>
                <h2 className="text-lg font-semibold tracking-tight">
                  Request Money Privately
                </h2>
                <p className="mt-0.5 text-sm text-[var(--ink-secondary)]">
                  Share a clean QR code or link — payments land in your isolated
                  GioPay vault without exposing your main wallet.
                </p>
              </div>

              <form onSubmit={handleRequest} className="space-y-3.5">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                      Your Name / Handle
                    </label>
                    <input
                      type="text"
                      value={handle}
                      onChange={(e) => setHandle(e.target.value)}
                      className="apple-input h-11 w-full rounded-2xl px-4 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                      Amount (Optional)
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        placeholder="Any"
                        className="apple-input tabular-nums h-11 w-full rounded-2xl px-3.5 text-sm font-semibold"
                      />
                      <select
                        value={token}
                        onChange={(e) =>
                          setToken(e.target.value as MainnetTokenSymbol)
                        }
                        className="apple-input h-11 rounded-2xl px-2.5 text-xs font-semibold"
                      >
                        <option value="BNB">BNB</option>
                        <option value="USDT">USDT</option>
                        <option value="USDC">USDC</option>
                      </select>
                    </div>
                  </div>
                </div>

                <input
                  type="text"
                  value={memo}
                  onChange={(e) => setMemo(e.target.value)}
                  placeholder="What is it for? (optional)"
                  className="apple-input h-11 w-full rounded-2xl px-4 text-sm"
                />

                <button
                  type="submit"
                  disabled={busy}
                  className="apple-btn-primary flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm"
                >
                  <QrCode className="h-4 w-4" />
                  <span>Generate Private Request Link &amp; QR</span>
                </button>
              </form>

              {requestLinkUrl && requestPayload ? (
                <div className="animate-sheet-in flex flex-col items-center gap-4 rounded-2xl bg-[var(--bg-inset)] p-5 sm:flex-row">
                  <QrCodeBox value={requestLinkUrl} size={136} />
                  <div className="flex-1 space-y-2.5">
                    <p className="text-sm font-semibold">
                      Ready to share with anyone
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={buildWhatsAppShareUrl(
                          `Pay ${requestPayload.handle} privately via GioPay`,
                          requestLinkUrl
                        )}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#25D366] px-4 text-xs font-semibold text-white"
                      >
                        <MessageCircle className="h-4 w-4" />
                        <span>WhatsApp</span>
                      </a>
                      <a
                        href={buildTelegramShareUrl(
                          `Pay ${requestPayload.handle} privately via GioPay`,
                          requestLinkUrl
                        )}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#229ED9] px-4 text-xs font-semibold text-white"
                      >
                        <Send className="h-4 w-4" />
                        <span>Telegram</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => copy("req", requestLinkUrl)}
                        className="apple-btn-secondary inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs"
                      >
                        {copiedId === "req" ? (
                          <Check className="h-3.5 w-3.5 text-[var(--green)]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedId === "req" ? "Copied" : "Copy"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenPayPreview(requestPayload)}
                        className="apple-btn-secondary inline-flex h-10 items-center rounded-xl px-3.5 text-xs"
                      >
                        Preview
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            /* SEND / GIFT OR SPLIT SHEET */
            <div className="animate-sheet-in space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold tracking-tight">
                    {activeSheet === "send"
                      ? "Send or Gift Privately"
                      : "Split a Bill Privately"}
                  </h2>
                  <p className="mt-0.5 text-sm text-[var(--ink-secondary)]">
                    {activeSheet === "send"
                      ? "Create a WhatsApp/Telegram gift link or send directly on BSC Mainnet."
                      : "Fund private claim links for each friend — no one sees each other's wallet."}
                  </p>
                </div>

                {activeSheet === "send" ? (
                  <div className="inline-flex rounded-full bg-[var(--bg-subtle)] p-1 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setSendStyle("gift")}
                      className={`rounded-full px-3 py-1 transition ${
                        sendStyle === "gift"
                          ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-sm"
                          : "text-[var(--ink-secondary)]"
                      }`}
                    >
                      Gift Link
                    </button>
                    <button
                      type="button"
                      onClick={() => setSendStyle("direct")}
                      className={`rounded-full px-3 py-1 transition ${
                        sendStyle === "direct"
                          ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-sm"
                          : "text-[var(--ink-secondary)]"
                      }`}
                    >
                      Direct 0x
                    </button>
                  </div>
                ) : null}
              </div>

              <form
                onSubmit={
                  activeSheet === "send" ? handleSendOrGift : handleSplit
                }
                className="space-y-4"
              >
                {/* Big Apple Cash Amount Dial */}
                <div className="rounded-2xl bg-[var(--bg-inset)] p-4">
                  <div className="flex items-center justify-between text-xs text-[var(--ink-tertiary)]">
                    <span>
                      {activeSheet === "split" ? "Total Amount" : "Amount"}
                    </span>
                    <span className="tabular-nums">
                      Available:{" "}
                      {availableForToken.toFixed(token === "BNB" ? 5 : 2)}{" "}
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
                      placeholder="0.00"
                      className="tabular-nums w-full bg-transparent text-4xl font-semibold tracking-tight text-[var(--ink-primary)] focus:outline-none"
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

                {activeSheet === "send" && sendStyle === "direct" ? (
                  <input
                    type="text"
                    value={directDest}
                    onChange={(e) => setDirectDest(e.target.value)}
                    placeholder="Recipient 0x BNB Smart Chain address"
                    className="apple-input h-11 w-full rounded-2xl px-4 font-mono text-xs"
                  />
                ) : activeSheet === "split" ? (
                  <div className="rounded-2xl bg-[var(--bg-inset)] p-4">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--ink-secondary)]">
                        How many friends?
                      </span>
                      <span className="tabular-nums font-semibold text-[var(--accent)]">
                        {perPerson} {token} each
                      </span>
                    </div>
                    <div className="mt-2.5 flex gap-2">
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
                  </div>
                ) : null}

                <input
                  type="text"
                  value={memo}
                  onChange={(e) => setMemo(e.target.value)}
                  placeholder="Add a private note (optional)..."
                  className="apple-input h-11 w-full rounded-2xl px-4 text-sm"
                />

                {/* Clean 3-Step Apple Progress Bar */}
                {stepIndex > 0 ? (
                  <div className="grid grid-cols-3 gap-2 rounded-2xl bg-[var(--bg-inset)] p-3 text-[11px] font-medium">
                    {[
                      "1. Seal envelope",
                      "2. Confirm mainnet",
                      "3. Ready to share",
                    ].map((label, idx) => {
                      const active = stepIndex >= idx + 1;
                      return (
                        <div
                          key={label}
                          className={`flex items-center gap-1.5 ${
                            active
                              ? "text-[var(--green)]"
                              : "text-[var(--ink-tertiary)]"
                          }`}
                        >
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{
                              background: active
                                ? "var(--green)"
                                : "var(--border-strong)",
                            }}
                          />
                          <span className="truncate">{label}</span>
                        </div>
                      );
                    })}
                    {progressText ? (
                      <p className="col-span-3 pt-1 text-[var(--ink-secondary)]">
                        {progressText}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {error ? (
                  <div className="rounded-2xl bg-[var(--red-soft)] px-4 py-3 text-sm text-[var(--red)]">
                    {error}
                  </div>
                ) : null}

                {directTxHash ? (
                  <div className="flex items-center justify-between rounded-2xl bg-[var(--green-soft)] px-4 py-3 text-xs font-semibold text-[var(--green)]">
                    <span>Confirmed on BSC Mainnet!</span>
                    <a
                      href={`${BSCSCAN_TX_BASE}${directTxHash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 underline"
                    >
                      <span>View BscScan</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                ) : null}

                <button
                  type="submit"
                  disabled={busy}
                  className="apple-btn-primary flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm"
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : activeSheet === "split" ? (
                    <Users className="h-4 w-4" />
                  ) : sendStyle === "direct" ? (
                    <ArrowUpRight className="h-4 w-4" />
                  ) : (
                    <ShieldCheck className="h-4 w-4" />
                  )}
                  <span>
                    {busy
                      ? "Confirming on BSC Mainnet..."
                      : activeSheet === "split"
                        ? `Create ${splitCount} Mainnet Split Links`
                        : sendStyle === "direct"
                          ? `Send ${amount || "0"} ${token} Now`
                          : `Create ${amount || "0"} ${token} Gift Link`}
                  </span>
                </button>

                <p className="flex items-center gap-1.5 text-[11px] text-[var(--ink-tertiary)]">
                  <Lock className="h-3.5 w-3.5 text-[var(--green)]" />
                  <span>
                    {token === "BNB"
                      ? "Recipient claims directly on BSC Mainnet — zero setup required."
                      : `Adds ${BEP20_CLAIM_GAS_STIPEND_BNB} BNB gas stipend so recipient claims ${token} with 0 BNB.`}
                  </span>
                </p>
              </form>

              {/* Shareable WhatsApp / Telegram Output */}
              {generatedClaims.length > 0 ? (
                <div className="animate-sheet-in space-y-3 border-t border-[var(--border-hairline)] pt-4">
                  <p className="text-sm font-semibold text-[var(--green)]">
                    Funded on BSC Mainnet — Tap to Share:
                  </p>
                  {generatedClaims.map((card, idx) => {
                    const msg =
                      card.payload.kind === "split"
                        ? `Here is your ${card.amount} ${card.token} share via GioPay. Claim directly on BNB Smart Chain:`
                        : `You received a ${card.amount} ${card.token} private gift via GioPay. Claim directly on BNB Smart Chain:`;
                    return (
                      <div
                        key={card.payload.id + idx}
                        className="rounded-2xl bg-[var(--bg-inset)] p-3.5"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold">{card.label}</span>
                          <span className="tabular-nums font-bold text-[var(--green)]">
                            {card.amount} {card.token}
                          </span>
                        </div>
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          <a
                            href={buildWhatsAppShareUrl(msg, card.url)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-8 items-center gap-1 rounded-xl bg-[#25D366] px-3 text-[11px] font-semibold text-white"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            <span>WhatsApp</span>
                          </a>
                          <a
                            href={buildTelegramShareUrl(msg, card.url)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-8 items-center gap-1 rounded-xl bg-[#229ED9] px-3 text-[11px] font-semibold text-white"
                          >
                            <Send className="h-3.5 w-3.5" />
                            <span>Telegram</span>
                          </a>
                          <button
                            type="button"
                            onClick={() => copy(card.payload.id, card.url)}
                            className="apple-btn-secondary inline-flex h-8 items-center gap-1 rounded-xl px-2.5 text-[11px]"
                          >
                            {copiedId === card.payload.id ? (
                              <Check className="h-3 w-3 text-[var(--green)]" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            <span>
                              {copiedId === card.payload.id ? "Copied" : "Copy"}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenClaimPreview(card.payload)}
                            className="apple-btn-secondary inline-flex h-8 items-center rounded-xl px-2.5 text-[11px]"
                          >
                            Claim / Reclaim
                          </button>
                          <a
                            href={`${BSCSCAN_TX_BASE}${card.fundingTxHash}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-8 items-center gap-1 px-2 text-[11px] text-[var(--accent)] hover:underline"
                          >
                            <span>BscScan</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>

      {/* Confirmed Mainnet Activity (Clean, Real BscScan Hashes Only) */}
      <div className="apple-surface rounded-3xl p-5 sm:p-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[var(--green)]" />
            <h3 className="text-base font-semibold tracking-tight">
              Recent Mainnet Activity
            </h3>
          </div>
          {protocolAdapter?.live ? (
            <span className="tabular-nums text-xs text-[var(--ink-tertiary)]">
              BSC Block #{protocolAdapter.blockNumber.toLocaleString()} · BNB $
              {protocolAdapter.bnbUsdPrice.toFixed(2)}
            </span>
          ) : null}
        </div>

        {history.length === 0 ? (
          <p className="mt-3 text-xs text-[var(--ink-tertiary)]">
            No confirmed mainnet transactions yet. Your funded gifts, splits,
            deposits, and claims will appear here with direct BscScan links.
          </p>
        ) : (
          <div className="mt-3 divide-y divide-[var(--border-hairline)]">
            {history.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold capitalize">
                    {item.kind} · {item.memo}
                  </p>
                  <a
                    href={`${BSCSCAN_TX_BASE}${item.txHash}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-xs text-[var(--accent)] hover:underline"
                  >
                    <span>
                      {item.txHash.slice(0, 14)}...{item.txHash.slice(-8)}
                    </span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <p
                  className={`tabular-nums shrink-0 text-sm font-semibold ${
                    item.kind === "deposit" || item.kind === "claim"
                      ? "text-[var(--green)]"
                      : "text-[var(--ink-primary)]"
                  }`}
                >
                  {item.kind === "deposit" || item.kind === "claim" ? "+" : "-"}
                  {item.amount} {item.token}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
