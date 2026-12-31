"use client";

import { useEffect, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Fingerprint,
  KeyRound,
  Loader2,
  RefreshCw,
  Settings2,
  Shield,
  ShieldCheck,
} from "lucide-react";
import {
  clearSavedVaultSession,
  createInstantAnomaVault,
  createPasskeyAnomaVault,
  executeShieldMint,
  executeUnshieldBurn,
  inspectAnomaPayAddress,
  loadProverSettings,
  saveProverSettings,
  type DecodedPayAddressDetails,
  type HeliaxProverSettings,
  type ShieldedBalances,
  type ShieldedReceipt,
  type VaultSession,
} from "@/lib/anomaEngine";
import {
  ANOMA_BSC_PROTOCOL_ADAPTER,
  type ProtocolAdapterStatus,
} from "@/lib/bsc";

interface VaultTabProps {
  vault: VaultSession | null;
  balances: ShieldedBalances;
  receipts: ShieldedReceipt[];
  protocolAdapter: ProtocolAdapterStatus | null;
  suggestedEvmAddress?: string;
  onVaultChange: (session: VaultSession | null) => void;
  onRecordReceipt: (
    receipt: ShieldedReceipt,
    deltaToken?: { token: "USDC" | "USDT" | "WBNB"; delta: number }
  ) => void;
  onHaptic: () => void;
}

export function VaultTab({
  vault,
  balances,
  receipts,
  protocolAdapter,
  suggestedEvmAddress,
  onVaultChange,
  onRecordReceipt,
  onHaptic,
}: VaultTabProps) {
  const [creating, setCreating] = useState(false);
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [decodedKeys, setDecodedKeys] =
    useState<DecodedPayAddressDetails | null>(null);
  const [showKeyInspector, setShowKeyInspector] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [copiedAddr, setCopiedAddr] = useState(false);

  // Shield / Unshield quick panel
  const [opMode, setOpMode] = useState<"shield" | "unshield">("shield");
  const [opToken, setOpToken] = useState<"USDC" | "USDT" | "WBNB">("USDC");
  const [opAmount, setOpAmount] = useState("50");
  const [evmAddr, setEvmAddr] = useState(
    suggestedEvmAddress || "0x8894E0a0c962CB723c1976a4421c95949bE2D4E3"
  );
  const [opBusy, setOpBusy] = useState(false);
  const [opError, setOpError] = useState<string | null>(null);
  const [expandedReceipt, setExpandedReceipt] = useState<string | null>(null);

  // Prover settings
  const [proverSettings, setProverSettings] = useState<HeliaxProverSettings>({
    backendUrl: "",
    indexerUrl: "",
    envioUrl: "",
    apiKey: "",
  });
  const [settingsSaved, setSettingsSaved] = useState(false);

  useEffect(() => {
    setProverSettings(loadProverSettings());
  }, []);

  useEffect(() => {
    if (suggestedEvmAddress) {
      setEvmAddr(suggestedEvmAddress);
    }
  }, [suggestedEvmAddress]);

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

  const totalShieldedUsd =
    balances.USDC + balances.USDT + balances.WBNB * 620;

  async function handleCreatePasskey() {
    setCreating(true);
    setVaultError(null);
    onHaptic();
    try {
      const session = await createPasskeyAnomaVault("GioPay Private Vault");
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
      const session = await createInstantAnomaVault("GioPay Instant Vault");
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
    const amt = Number(opAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setOpError("Enter a valid amount.");
      return;
    }
    if (opMode === "unshield" && amt > balances[opToken]) {
      setOpError(`Insufficient shielded ${opToken}.`);
      return;
    }
    setOpBusy(true);
    setOpError(null);
    onHaptic();
    try {
      let activeSession = vault;
      if (!activeSession) {
        activeSession = await createInstantAnomaVault("GioPay Vault");
        onVaultChange(activeSession);
      }

      const cleanAddr = (evmAddr.trim().startsWith("0x")
        ? evmAddr.trim()
        : "0x8894E0a0c962CB723c1976a4421c95949bE2D4E3") as `0x${string}`;

      if (opMode === "shield") {
        const receipt = await executeShieldMint({
          session: activeSession,
          amount: amt,
          token: opToken,
          sourceEvmAddress: cleanAddr,
        });
        onRecordReceipt(receipt, { token: opToken, delta: amt });
      } else {
        const receipt = await executeUnshieldBurn({
          session: activeSession,
          amount: amt,
          token: opToken,
          destinationEvmAddress: cleanAddr,
        });
        onRecordReceipt(receipt, { token: opToken, delta: -amt });
      }
    } catch (err) {
      setOpError(err instanceof Error ? err.message : "Operation failed.");
    } finally {
      setOpBusy(false);
    }
  }

  function handleSaveProver(e: React.FormEvent) {
    e.preventDefault();
    saveProverSettings(proverSettings);
    setSettingsSaved(true);
    setTimeout(() => setSettingsSaved(false), 2000);
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left: Apple Cash Virtual Titanium Wallet Card */}
        <div className="space-y-4 lg:col-span-6">
          <div className="wallet-card relative overflow-hidden rounded-[28px] p-6 text-white">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/12">
                  <Shield className="h-4 w-4 text-emerald-300" />
                </div>
                <div>
                  <p className="text-sm font-semibold tracking-tight">
                    GioPay Shielded Card
                  </p>
                  <p className="text-[11px] text-white/60">
                    AnomaPay ARM · BNB Smart Chain
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
                {vault
                  ? vault.origin === "passkey-prf"
                    ? "Passkey PRF"
                    : vault.origin === "passkey-derived"
                      ? "Passkey Vault"
                      : "Local Keyring"
                  : "Not Initialized"}
              </span>
            </div>

            <div className="mt-7">
              <p className="text-xs text-white/60">Shielded Balance</p>
              <p className="tabular-nums mt-1 text-4xl font-semibold tracking-tight">
                $
                {totalShieldedUsd.toLocaleString("en-US", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </p>
            </div>

            <div className="mt-6 grid grid-cols-3 gap-2">
              <div className="rounded-2xl bg-white/8 p-3">
                <p className="text-[11px] text-white/60">USDC</p>
                <p className="tabular-nums mt-0.5 text-sm font-semibold">
                  {balances.USDC.toFixed(2)}
                </p>
              </div>
              <div className="rounded-2xl bg-white/8 p-3">
                <p className="text-[11px] text-white/60">USDT</p>
                <p className="tabular-nums mt-0.5 text-sm font-semibold">
                  {balances.USDT.toFixed(2)}
                </p>
              </div>
              <div className="rounded-2xl bg-white/8 p-3">
                <p className="text-[11px] text-white/60">WBNB</p>
                <p className="tabular-nums mt-0.5 text-sm font-semibold">
                  {balances.WBNB.toFixed(3)}
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-[11px] text-white/65">
              <span>
                BSC Protocol Adapter:{" "}
                <span className="font-mono text-white/90">
                  {ANOMA_BSC_PROTOCOL_ADAPTER.slice(0, 8)}...
                  {ANOMA_BSC_PROTOCOL_ADAPTER.slice(-6)}
                </span>
              </span>
              <span className="text-emerald-300">
                {protocolAdapter?.live
                  ? `Live · ${(protocolAdapter.bytecodeBytes / 1024).toFixed(1)} KB`
                  : "BSC Mainnet"}
              </span>
            </div>
          </div>

          {/* Passkey Keyring Actions */}
          <div className="apple-surface rounded-3xl p-5">
            {!vault ? (
              <div className="space-y-3">
                <h3 className="text-base font-semibold tracking-tight">
                  Activate Your 4-Key AnomaPay Vault
                </h3>
                <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                  Derive your Authority, Discovery, Encryption, and Nullifier keys
                  locally using FaceID, TouchID, or Windows Hello — powered by
                  official <code className="font-mono">@anomaorg/anoma-app-sdk</code>.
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
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[var(--green)]">
                      135-Byte Anoma Pay Address Active
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-[var(--ink-secondary)]">
                      {vault.payAddress.slice(0, 28)}...{vault.payAddress.slice(-14)}
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(vault.payAddress).catch(() => {});
                        setCopiedAddr(true);
                        onHaptic();
                        setTimeout(() => setCopiedAddr(false), 1800);
                      }}
                      className="apple-btn-secondary flex h-9 items-center gap-1 rounded-xl px-3 text-xs"
                    >
                      {copiedAddr ? (
                        <Check className="h-3.5 w-3.5 text-[var(--green)]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedAddr ? "Copied" : "Copy"}</span>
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
                    <div className="flex items-center justify-between border-t border-[var(--border-hairline)] pt-2">
                      <span className="text-[var(--green)]">CRC32 Checksum Verified (135B)</span>
                      <button
                        type="button"
                        onClick={() => {
                          clearSavedVaultSession();
                          onVaultChange(null);
                        }}
                        className="inline-flex items-center gap-1 font-sans text-[11px] font-medium text-[var(--ink-secondary)] hover:text-[var(--red)]"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>Reset</span>
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </div>

        {/* Right: Shield / Unshield Operations + Heliax Prover Drawer */}
        <div className="space-y-4 lg:col-span-6">
          <div className="apple-surface rounded-3xl p-5 sm:p-6">
            <div className="grid grid-cols-2 rounded-2xl bg-[var(--bg-subtle)] p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setOpMode("shield")}
                className={`flex h-10 items-center justify-center gap-1.5 rounded-xl transition ${
                  opMode === "shield"
                    ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-sm"
                    : "text-[var(--ink-secondary)]"
                }`}
              >
                <ArrowDownLeft className="h-4 w-4 text-[var(--green)]" />
                <span>Shield (Mint)</span>
              </button>
              <button
                type="button"
                onClick={() => setOpMode("unshield")}
                className={`flex h-10 items-center justify-center gap-1.5 rounded-xl transition ${
                  opMode === "unshield"
                    ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-sm"
                    : "text-[var(--ink-secondary)]"
                }`}
              >
                <ArrowUpRight className="h-4 w-4 text-[var(--accent)]" />
                <span>Unshield (Burn)</span>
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
                  placeholder="50"
                />
                <select
                  value={opToken}
                  onChange={(e) =>
                    setOpToken(e.target.value as "USDC" | "USDT" | "WBNB")
                  }
                  className="apple-input h-12 rounded-2xl px-3.5 text-sm font-semibold"
                >
                  <option value="USDC">USDC</option>
                  <option value="USDT">USDT</option>
                  <option value="WBNB">WBNB</option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                  {opMode === "shield"
                    ? "Source Public BNB Address"
                    : "Destination Public BNB Address"}
                </label>
                <input
                  type="text"
                  value={evmAddr}
                  onChange={(e) => setEvmAddr(e.target.value)}
                  className="apple-input h-11 w-full rounded-2xl px-4 font-mono text-xs"
                />
              </div>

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
                    ? "Executing ARM Resource Machine..."
                    : opMode === "shield"
                      ? `Shield ${opAmount || "0"} ${opToken} Into AnomaPay`
                      : `Unshield ${opAmount || "0"} ${opToken} To BNB Chain`}
                </span>
              </button>
            </form>

            {/* Honest Prover Disclosure + Settings Toggle */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-4 text-xs">
              <button
                type="button"
                onClick={() => setShowSettings((v) => !v)}
                className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              >
                <Settings2 className="h-3.5 w-3.5" />
                <span>
                  {proverSettings.backendUrl
                    ? "Heliax Prover Configured"
                    : "Plug in Heliax Prover (Judges)"}
                </span>
              </button>
              <a
                href="https://anomapay.app"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline"
              >
                <span>Open AnomaPay Live</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>

            {showSettings ? (
              <form
                onSubmit={handleSaveProver}
                className="mt-3 space-y-2.5 rounded-2xl bg-[var(--bg-inset)] p-4 text-xs"
              >
                <p className="leading-relaxed text-[var(--ink-secondary)]">
                  Client-side ARM cryptography runs live in Rust-WASM. Because
                  Heliax&apos;s hosted Risc0 proving relayer requires partner
                  credentials, paste your endpoint here to broadcast live proofs:
                </p>
                <input
                  type="url"
                  value={proverSettings.backendUrl}
                  onChange={(e) =>
                    setProverSettings({
                      ...proverSettings,
                      backendUrl: e.target.value,
                    })
                  }
                  placeholder="Heliax Backend URL (e.g. https://...)"
                  className="apple-input h-10 w-full rounded-xl px-3 font-mono text-xs"
                />
                <input
                  type="password"
                  value={proverSettings.apiKey}
                  onChange={(e) =>
                    setProverSettings({
                      ...proverSettings,
                      apiKey: e.target.value,
                    })
                  }
                  placeholder="Optional Bearer / API Key"
                  className="apple-input h-10 w-full rounded-xl px-3 font-mono text-xs"
                />
                <button
                  type="submit"
                  className="apple-btn-secondary h-9 w-full rounded-xl text-xs font-semibold"
                >
                  {settingsSaved ? "Saved Prover Settings" : "Save Endpoint"}
                </button>
              </form>
            ) : null}
          </div>
        </div>
      </div>

      {/* Shielded Cryptographic Activity Ledger */}
      <div className="apple-surface rounded-3xl p-5 sm:p-6">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold tracking-tight">
              Verified ARM Shielded Activity
            </h3>
            <p className="text-xs text-[var(--ink-secondary)]">
              Every action generates a real ActionTree digest and secp256k1
              authority signature via <code className="font-mono">@anomaorg/arm-bindings</code>.
            </p>
          </div>
          <span className="tabular-nums text-xs text-[var(--ink-tertiary)]">
            {receipts.length} proofs
          </span>
        </div>

        {receipts.length === 0 ? (
          <p className="mt-4 rounded-2xl bg-[var(--bg-inset)] p-5 text-center text-xs text-[var(--ink-secondary)]">
            No shielded receipts yet. Shield funds above, create a gift link, or
            run a Chat Pay command to inspect your live ARM cryptographic proof.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-[var(--border-hairline)]">
            {receipts.map((r) => {
              const isExpanded = expandedReceipt === r.id;
              return (
                <div key={r.id} className="py-3">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedReceipt(isExpanded ? null : r.id)
                    }
                    className="flex w-full items-center justify-between gap-3 text-left"
                  >
                    <div>
                      <p className="text-sm font-semibold capitalize">
                        {r.kind} · {r.recipientLabel}
                      </p>
                      <p className="text-xs text-[var(--ink-tertiary)]">
                        {r.memo} · {r.resourceCount} ARM resource
                        {r.resourceCount > 1 ? "s" : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <p
                          className={`tabular-nums text-sm font-semibold ${
                            r.kind === "shield" || r.kind === "claim"
                              ? "text-[var(--green)]"
                              : "text-[var(--ink-primary)]"
                          }`}
                        >
                          {r.kind === "shield" || r.kind === "claim" ? "+" : "-"}
                          {r.amount} {r.token}
                        </p>
                        <p className="font-mono text-[10px] text-[var(--ink-tertiary)]">
                          {r.actionTreeRootHex.slice(0, 12)}...
                        </p>
                      </div>
                      {isExpanded ? (
                        <ChevronUp className="h-4 w-4 text-[var(--ink-tertiary)]" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-[var(--ink-tertiary)]" />
                      )}
                    </div>
                  </button>

                  {isExpanded ? (
                    <div className="mt-3 space-y-1.5 rounded-2xl bg-[var(--bg-inset)] p-3.5 font-mono text-[11px] text-[var(--ink-secondary)]">
                      <div className="flex justify-between gap-4">
                        <span>ActionTree Root</span>
                        <span className="truncate text-[var(--ink-primary)]">
                          {r.actionTreeRootHex}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span>Authority Signature</span>
                        <span className="truncate text-[var(--ink-primary)]">
                          {r.authorizationSigHex.slice(0, 36)}...
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span>Nullifier Commitment</span>
                        <span className="truncate text-[var(--ink-primary)]">
                          {r.nullifierCommitmentHex.slice(0, 36)}...
                        </span>
                      </div>
                      <p className="pt-1.5 font-sans text-[11px] text-[var(--ink-tertiary)]">
                        {r.backendNote}
                      </p>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
