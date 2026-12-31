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
  KeyRound,
  Loader2,
  RefreshCw,
  Shield,
  ShieldCheck,
} from "lucide-react";
import {
  clearSavedVaultSession,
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

interface VaultTabProps {
  vault: VaultSession | null;
  connectedAddress: Address | null;
  vaultBalances: LiveWalletBalances | null;
  loadingBalances: boolean;
  history: MainnetTxRecord[];
  protocolAdapter: ProtocolAdapterStatus | null;
  onConnectWallet: () => Promise<Address>;
  onVaultChange: (session: VaultSession | null) => void;
  onRecordTx: (record: MainnetTxRecord) => void;
  onRefreshBalances: () => Promise<void>;
  onHaptic: () => void;
}

export function VaultTab({
  vault,
  connectedAddress,
  vaultBalances,
  loadingBalances,
  history,
  protocolAdapter,
  onConnectWallet,
  onVaultChange,
  onRecordTx,
  onRefreshBalances,
  onHaptic,
}: VaultTabProps) {
  const [creating, setCreating] = useState(false);
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [decodedKeys, setDecodedKeys] =
    useState<DecodedPayAddressDetails | null>(null);
  const [showKeyInspector, setShowKeyInspector] = useState(false);
  const [showBackupKey, setShowBackupKey] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [opMode, setOpMode] = useState<"deposit" | "withdraw">("deposit");
  const [opToken, setOpToken] = useState<MainnetTokenSymbol>("BNB");
  const [opAmount, setOpAmount] = useState("");
  const [withdrawDest, setWithdrawDest] = useState(connectedAddress || "");
  const [opBusy, setOpBusy] = useState(false);
  const [opError, setOpError] = useState<string | null>(null);
  const [lastTxHash, setLastTxHash] = useState<string | null>(null);

  useEffect(() => {
    if (connectedAddress && !withdrawDest) {
      setWithdrawDest(connectedAddress);
    }
  }, [connectedAddress, withdrawDest]);

  useEffect(() => {
    if (!vault?.payAddress) {
      setDecodedKeys(null);
      return;
    }
    let active = true;
    inspectAnomaPayAddress(vault.payAddress)
      .then((res) => {
        if (active) setDecodedKeys(res);
      })
      .catch(() => {
        if (active) setDecodedKeys(null);
      });
    return () => {
      active = false;
    };
  }, [vault?.payAddress]);

  function copy(id: string, value: string) {
    navigator.clipboard.writeText(value).catch(() => {});
    setCopiedId(id);
    onHaptic();
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  }

  async function handleCreatePasskey() {
    setCreating(true);
    setVaultError(null);
    onHaptic();
    try {
      const session = await createPasskeyAnomaVault("GioPay Mainnet Vault");
      onVaultChange(session);
    } catch (err) {
      setVaultError(
        err instanceof Error ? err.message : "Passkey setup cancelled."
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleCreateInstant() {
    setCreating(true);
    setVaultError(null);
    onHaptic();
    try {
      const session = await createInstantAnomaVault("GioPay Mainnet Vault");
      onVaultChange(session);
    } catch (err) {
      setVaultError(
        err instanceof Error ? err.message : "Vault initialization failed."
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleExecuteVaultOp(e: React.FormEvent) {
    e.preventDefault();
    const amtNum = Number(opAmount);
    if (!Number.isFinite(amtNum) || amtNum <= 0) {
      setOpError("Enter a real mainnet amount greater than 0.");
      return;
    }
    setOpBusy(true);
    setOpError(null);
    setLastTxHash(null);
    onHaptic();
    try {
      let activeSession = vault;
      if (!activeSession) {
        activeSession = await createInstantAnomaVault("GioPay Mainnet Vault");
        onVaultChange(activeSession);
      }

      if (opMode === "deposit") {
        const from = connectedAddress || (await onConnectWallet());
        const hash = await sendFromConnectedWalletMainnet({
          from,
          to: activeSession.stealthEvmAddress,
          amount: opAmount,
          token: opToken,
        });
        setLastTxHash(hash);
        onRecordTx({
          id: `dep_${Date.now().toString(36)}`,
          kind: "deposit",
          amount: opAmount,
          token: opToken,
          txHash: hash,
          targetAddress: activeSession.stealthEvmAddress,
          memo: "Mainnet deposit to Passkey Vault",
          createdAt: new Date().toISOString(),
        });
        await onRefreshBalances();
      } else {
        const dest = withdrawDest.trim();
        if (!isAddress(dest)) {
          throw new Error("Enter a valid 0x BNB Smart Chain destination address.");
        }
        const { hash } = await sendFromLocalKeyMainnet({
          privateKeyHex: activeSession.stealthPrivateKeyHex,
          to: dest as Address,
          amount: opAmount,
          token: opToken,
        });
        setLastTxHash(hash);
        onRecordTx({
          id: `wd_${Date.now().toString(36)}`,
          kind: "withdraw",
          amount: opAmount,
          token: opToken,
          txHash: hash,
          targetAddress: dest as Address,
          memo: "Mainnet withdrawal from Passkey Vault",
          createdAt: new Date().toISOString(),
        });
        await onRefreshBalances();
      }
    } catch (err) {
      setOpError(err instanceof Error ? err.message : "Mainnet transfer failed.");
    } finally {
      setOpBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left: Apple Wallet Live Mainnet Card */}
        <div className="space-y-4 lg:col-span-6">
          <div className="wallet-card relative overflow-hidden rounded-[28px] p-6 text-white">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/12">
                  <Shield className="h-4 w-4 text-emerald-300" />
                </div>
                <div>
                  <p className="text-sm font-semibold tracking-tight">
                    GioPay Mainnet Vault
                  </p>
                  <p className="text-[11px] text-white/60">
                    BSC Mainnet (56) · Live On-Chain Balance
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onRefreshBalances()}
                disabled={loadingBalances || !vault}
                className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white/90 hover:bg-white/15 disabled:opacity-45"
              >
                <RefreshCw
                  className={`h-3 w-3 ${loadingBalances ? "animate-spin" : ""}`}
                />
                <span>Refresh</span>
              </button>
            </div>

            <div className="mt-7">
              <p className="text-xs text-white/60">
                Real BSC Mainnet Balance (Chainlink Oracle)
              </p>
              <p className="tabular-nums mt-1 text-4xl font-semibold tracking-tight">
                {vault
                  ? vaultBalances
                    ? `$${vaultBalances.totalUsd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                    : "Loading..."
                  : "$0.00"}
              </p>
            </div>

            <div className="mt-6 grid grid-cols-3 gap-2">
              <div className="rounded-2xl bg-white/8 p-3">
                <p className="text-[11px] text-white/60">BNB</p>
                <p className="tabular-nums mt-0.5 text-sm font-semibold">
                  {vaultBalances ? vaultBalances.bnb.toFixed(5) : "0.00000"}
                </p>
              </div>
              <div className="rounded-2xl bg-white/8 p-3">
                <p className="text-[11px] text-white/60">USDT</p>
                <p className="tabular-nums mt-0.5 text-sm font-semibold">
                  {vaultBalances ? vaultBalances.usdt.toFixed(2) : "0.00"}
                </p>
              </div>
              <div className="rounded-2xl bg-white/8 p-3">
                <p className="text-[11px] text-white/60">USDC</p>
                <p className="tabular-nums mt-0.5 text-sm font-semibold">
                  {vaultBalances ? vaultBalances.usdc.toFixed(2) : "0.00"}
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-[11px] text-white/65">
              <span>
                AnomaPay Adapter:{" "}
                <a
                  href={`${BSCSCAN_ADDR_BASE}${ANOMA_BSC_PROTOCOL_ADAPTER}`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-white/90 hover:underline"
                >
                  {ANOMA_BSC_PROTOCOL_ADAPTER.slice(0, 8)}...
                  {ANOMA_BSC_PROTOCOL_ADAPTER.slice(-6)}
                </a>
              </span>
              <span className="text-emerald-300">
                {protocolAdapter?.live
                  ? `BNB $${protocolAdapter.bnbUsdPrice.toFixed(2)}`
                  : "BSC Mainnet"}
              </span>
            </div>
          </div>

          {/* Passkey Vault Addresses & Self-Custodial Backup */}
          <div className="apple-surface rounded-3xl p-5">
            {!vault ? (
              <div className="space-y-3">
                <h3 className="text-base font-semibold tracking-tight">
                  Create Your Real Mainnet Passkey Vault
                </h3>
                <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                  Generates a self-custodial 4-key AnomaPay keyring (
                  <code className="font-mono">@anomaorg/anoma-app-sdk</code>) +
                  isolated BSC Mainnet stealth address starting at exact on-chain{" "}
                  <strong>$0.00</strong>.
                </p>
                <div className="flex flex-wrap gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={handleCreatePasskey}
                    disabled={creating}
                    className="apple-btn-primary flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl px-4 text-xs"
                  >
                    {creating ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Fingerprint className="h-4 w-4" />
                    )}
                    <span>Create With Passkey</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCreateInstant}
                    disabled={creating}
                    className="apple-btn-secondary flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl px-4 text-xs"
                  >
                    <KeyRound className="h-4 w-4" />
                    <span>Instant Vault</span>
                  </button>
                </div>
                {vaultError ? (
                  <p className="text-xs text-[var(--red)]">{vaultError}</p>
                ) : null}
              </div>
            ) : (
              <div className="space-y-4">
                {/* Real Mainnet BSC Stealth Address */}
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--ink-primary)]">
                      Vault BSC Mainnet Address (Deposit BNB / USDT / USDC)
                    </p>
                    <a
                      href={`${BSCSCAN_ADDR_BASE}${vault.stealthEvmAddress}`}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-0.5 inline-flex items-center gap-1 font-mono text-xs text-[var(--accent)] hover:underline"
                    >
                      <span>
                        {vault.stealthEvmAddress.slice(0, 14)}...
                        {vault.stealthEvmAddress.slice(-10)}
                      </span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <button
                    type="button"
                    onClick={() => copy("evm", vault.stealthEvmAddress)}
                    className="apple-btn-secondary flex h-9 shrink-0 items-center gap-1 rounded-xl px-3 text-xs"
                  >
                    {copiedId === "evm" ? (
                      <Check className="h-3.5 w-3.5 text-[var(--green)]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedId === "evm" ? "Copied" : "Copy 0x"}</span>
                  </button>
                </div>

                {/* 135-Byte Anoma Pay Address */}
                <div className="flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--green)]">
                      135-Byte AnomaPay Address (CRC32 Verified)
                    </p>
                    <p className="mt-0.5 truncate font-mono text-xs text-[var(--ink-secondary)]">
                      {vault.payAddress.slice(0, 26)}...{vault.payAddress.slice(-12)}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <button
                      type="button"
                      onClick={() => copy("pay", vault.payAddress)}
                      className="apple-btn-secondary flex h-9 items-center gap-1 rounded-xl px-3 text-xs"
                    >
                      {copiedId === "pay" ? (
                        <Check className="h-3.5 w-3.5 text-[var(--green)]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedId === "pay" ? "Copied" : "Copy"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowKeyInspector((v) => !v)}
                      className="apple-btn-secondary flex h-9 items-center gap-1 rounded-xl px-3 text-xs"
                    >
                      <span>Keys</span>
                      {showKeyInspector ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {showKeyInspector && decodedKeys ? (
                  <div className="space-y-2 rounded-2xl bg-[var(--bg-inset)] p-3.5 font-mono text-[11px]">
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--ink-tertiary)]">Authority (33B)</span>
                      <span className="truncate text-[var(--ink-primary)]">
                        {decodedKeys.authorityPublicKeyHex.slice(0, 22)}...
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--ink-tertiary)]">Discovery (33B)</span>
                      <span className="truncate text-[var(--ink-primary)]">
                        {decodedKeys.discoveryPublicKeyHex.slice(0, 22)}...
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--ink-tertiary)]">Encryption (33B)</span>
                      <span className="truncate text-[var(--ink-primary)]">
                        {decodedKeys.encryptionPublicKeyHex.slice(0, 22)}...
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--ink-tertiary)]">Nullifier Cmt (32B)</span>
                      <span className="truncate text-[var(--ink-primary)]">
                        {decodedKeys.nullifierKeyCommitmentHex.slice(0, 22)}...
                      </span>
                    </div>
                  </div>
                ) : null}

                {/* Self-Custodial Private Key Backup (Critical for real mainnet funds!) */}
                <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-inset)] p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-semibold text-[var(--ink-primary)]">
                      <AlertTriangle className="h-3.5 w-3.5 text-[var(--amber)]" />
                      <span>Self-Custodial Backup Key</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowBackupKey((v) => !v)}
                      className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline"
                    >
                      {showBackupKey ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          <span>Hide</span>
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          <span>Reveal Key</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--ink-secondary)]">
                    Back up this key before depositing real mainnet funds so you
                    can always import this vault into Rabby or MetaMask.
                  </p>
                  {showBackupKey ? (
                    <div className="mt-2.5 space-y-2">
                      <p className="break-all rounded-xl bg-[var(--bg-elevated)] p-2.5 font-mono text-[11px] text-[var(--ink-primary)]">
                        {vault.stealthPrivateKeyHex}
                      </p>
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => copy("pk", vault.stealthPrivateKeyHex)}
                          className="apple-btn-secondary inline-flex h-8 items-center gap-1 rounded-xl px-3 text-[11px]"
                        >
                          {copiedId === "pk" ? (
                            <Check className="h-3 w-3 text-[var(--green)]" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>
                            {copiedId === "pk" ? "Copied Key" : "Copy Private Key"}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            clearSavedVaultSession();
                            onVaultChange(null);
                          }}
                          className="text-[11px] font-medium text-[var(--red)] hover:underline"
                        >
                          Clear Local Vault
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Real BSC Mainnet Deposit & Withdraw */}
        <div className="space-y-4 lg:col-span-6">
          <div className="apple-surface rounded-3xl p-5 sm:p-6">
            <div className="grid grid-cols-2 rounded-2xl bg-[var(--bg-subtle)] p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setOpMode("deposit");
                  setOpError(null);
                }}
                className={`flex h-10 items-center justify-center gap-1.5 rounded-xl transition ${
                  opMode === "deposit"
                    ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-sm"
                    : "text-[var(--ink-secondary)]"
                }`}
              >
                <ArrowDownLeft className="h-4 w-4 text-[var(--green)]" />
                <span>Deposit Mainnet</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpMode("withdraw");
                  setOpError(null);
                }}
                className={`flex h-10 items-center justify-center gap-1.5 rounded-xl transition ${
                  opMode === "withdraw"
                    ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-sm"
                    : "text-[var(--ink-secondary)]"
                }`}
              >
                <ArrowUpRight className="h-4 w-4 text-[var(--accent)]" />
                <span>Withdraw Mainnet</span>
              </button>
            </div>

            <form onSubmit={handleExecuteVaultOp} className="mt-4 space-y-3.5">
              <div className="flex gap-2">
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={opAmount}
                  onChange={(e) => setOpAmount(e.target.value)}
                  className="apple-input tabular-nums h-12 flex-1 rounded-2xl px-4 text-xl font-semibold"
                  placeholder="0.00"
                />
                <select
                  value={opToken}
                  onChange={(e) =>
                    setOpToken(e.target.value as MainnetTokenSymbol)
                  }
                  className="apple-input h-12 rounded-2xl px-3.5 text-sm font-semibold"
                >
                  <option value="BNB">BNB</option>
                  <option value="USDT">USDT</option>
                  <option value="USDC">USDC</option>
                </select>
              </div>

              {opMode === "withdraw" ? (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                    Destination 0x BSC Mainnet Address
                  </label>
                  <input
                    type="text"
                    value={withdrawDest}
                    onChange={(e) => setWithdrawDest(e.target.value)}
                    placeholder="0x... destination wallet"
                    className="apple-input h-11 w-full rounded-2xl px-4 font-mono text-xs"
                  />
                </div>
              ) : (
                <p className="text-xs text-[var(--ink-secondary)]">
                  Transfers real {opToken} on BNB Smart Chain Mainnet from your
                  connected wallet directly into your isolated GioPay Vault.
                </p>
              )}

              {lastTxHash ? (
                <div className="flex items-center justify-between rounded-2xl bg-[var(--green-soft)] px-4 py-3 text-xs font-medium text-[var(--green)]">
                  <span>Confirmed on BSC Mainnet!</span>
                  <a
                    href={`${BSCSCAN_TX_BASE}${lastTxHash}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 underline"
                  >
                    <span>View BscScan</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              ) : null}

              {opError ? (
                <p className="text-xs text-[var(--red)]">{opError}</p>
              ) : null}

              <button
                type="submit"
                disabled={opBusy}
                className="apple-btn-primary flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm"
              >
                {opBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                <span>
                  {opBusy
                    ? "Waiting for BSC Mainnet..."
                    : opMode === "deposit"
                      ? `Deposit ${opAmount || "0"} ${opToken} on Mainnet`
                      : `Withdraw ${opAmount || "0"} ${opToken} on Mainnet`}
                </span>
              </button>
            </form>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-4 text-xs">
              <span className="text-[var(--ink-secondary)]">
                Need full ZK shielded pool swaps?
              </span>
              <a
                href="https://anomapay.app"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline"
              >
                <span>Open AnomaPay App</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* Confirmed BSC Mainnet Transaction History */}
      <div className="apple-surface rounded-3xl p-5 sm:p-6">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold tracking-tight">
              Confirmed BSC Mainnet Activity
            </h3>
            <p className="text-xs text-[var(--ink-secondary)]">
              Only real transactions confirmed on BNB Smart Chain Mainnet appear here.
            </p>
          </div>
          <span className="tabular-nums text-xs text-[var(--ink-tertiary)]">
            {history.length} txs
          </span>
        </div>

        {history.length === 0 ? (
          <p className="mt-4 rounded-2xl bg-[var(--bg-inset)] p-5 text-center text-xs text-[var(--ink-secondary)]">
            No mainnet transactions recorded yet. Fund a gift link, split a
            bill, or deposit real BNB/USDT above to see confirmed BscScan hashes.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-[var(--border-hairline)]">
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
                <div className="shrink-0 text-right">
                  <p
                    className={`tabular-nums text-sm font-semibold ${
                      item.kind === "deposit" || item.kind === "claim"
                        ? "text-[var(--green)]"
                        : "text-[var(--ink-primary)]"
                    }`}
                  >
                    {item.kind === "deposit" || item.kind === "claim" ? "+" : "-"}
                    {item.amount} {item.token}
                  </p>
                  <p className="text-[10px] text-[var(--ink-tertiary)]">
                    BSC Mainnet
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
