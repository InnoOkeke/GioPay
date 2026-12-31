"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Search,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import {
  SAMPLE_XRAY_WALLETS,
  auditBnbWallet,
  connectBrowserWallet,
  type BscNetworkMode,
  type WalletXRayReport,
} from "@/lib/bsc";

interface XRayTabProps {
  report: WalletXRayReport | null;
  onReportChange: (report: WalletXRayReport) => void;
  onGoShield: (suggestedAddress: string) => void;
  onHaptic: () => void;
}

export function XRayTab({
  report,
  onReportChange,
  onGoShield,
  onHaptic,
}: XRayTabProps) {
  const [addressInput, setAddressInput] = useState<string>(
    report?.address || SAMPLE_XRAY_WALLETS[0].address
  );
  const [network, setNetwork] = useState<BscNetworkMode>(
    report?.network || "mainnet"
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runScan(targetAddr?: string, targetNet?: BscNetworkMode) {
    const addr = (targetAddr ?? addressInput).trim();
    const net = targetNet ?? network;
    if (!addr) return;
    onHaptic();
    setLoading(true);
    setError(null);
    try {
      const result = await auditBnbWallet(addr, net);
      onReportChange(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scan failed.");
    } finally {
      setLoading(false);
    }
  }

  async function handleConnectWallet() {
    setError(null);
    try {
      const addr = await connectBrowserWallet();
      setAddressInput(addr);
      await runScan(addr, network);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Wallet connection failed.");
    }
  }

  const scoreColor =
    !report
      ? "var(--accent)"
      : report.exposureScore >= 80
        ? "var(--red)"
        : report.exposureScore >= 60
          ? "var(--amber)"
          : "var(--green)";

  const ringCircumference = 2 * Math.PI * 44;
  const ringOffset = report
    ? ringCircumference * (1 - report.exposureScore / 100)
    : ringCircumference;

  return (
    <div className="space-y-5">
      {/* Scanner Card */}
      <div className="apple-surface rounded-3xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">
              BNB Wallet Privacy X-Ray
            </h2>
            <p className="mt-0.5 text-sm text-[var(--ink-secondary)]">
              See everything a stranger can trace about any BNB wallet on BscScan in seconds.
            </p>
          </div>
          <div className="inline-flex rounded-full bg-[var(--bg-subtle)] p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setNetwork("mainnet")}
              className={`rounded-full px-3 py-1.5 transition ${
                network === "mainnet"
                  ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-sm"
                  : "text-[var(--ink-secondary)]"
              }`}
            >
              BSC Mainnet
            </button>
            <button
              type="button"
              onClick={() => setNetwork("testnet")}
              className={`rounded-full px-3 py-1.5 transition ${
                network === "testnet"
                  ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-sm"
                  : "text-[var(--ink-secondary)]"
              }`}
            >
              Testnet
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runScan();
          }}
          className="mt-4 flex flex-col gap-2.5 sm:flex-row"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-tertiary)]" />
            <input
              type="text"
              value={addressInput}
              onChange={(e) => setAddressInput(e.target.value)}
              placeholder="Paste any 0x BNB Smart Chain address..."
              className="apple-input h-12 w-full rounded-2xl pl-10 pr-4 font-mono text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="apple-btn-primary flex h-12 shrink-0 items-center justify-center gap-2 rounded-2xl px-6 text-sm"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
            <span>{loading ? "Scanning..." : "Scan Wallet"}</span>
          </button>
          <button
            type="button"
            onClick={handleConnectWallet}
            disabled={loading}
            className="apple-btn-secondary flex h-12 shrink-0 items-center justify-center gap-2 rounded-2xl px-4 text-sm"
          >
            <Wallet className="h-4 w-4" />
            <span>My Wallet</span>
          </button>
        </form>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-tertiary)]">
          <span>Try live address:</span>
          {SAMPLE_XRAY_WALLETS.map((sample) => (
            <button
              key={sample.address}
              type="button"
              onClick={() => {
                setAddressInput(sample.address);
                setNetwork("mainnet");
                runScan(sample.address, "mainnet");
              }}
              className="rounded-full bg-[var(--bg-subtle)] px-3 py-1 text-[var(--ink-secondary)] transition hover:text-[var(--ink-primary)]"
            >
              {sample.label}
            </button>
          ))}
        </div>

        {error ? (
          <div className="mt-4 flex items-center gap-2 rounded-2xl bg-[var(--red-soft)] px-4 py-3 text-sm text-[var(--red)]">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}
      </div>

      {/* Live Report Results */}
      {report ? (
        <div className="animate-sheet-in space-y-5">
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Score Card */}
            <div className="apple-surface flex flex-col justify-between rounded-3xl p-6 lg:col-span-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--ink-tertiary)]">
                  PUBLIC EXPOSURE SCORE
                </span>
                <span
                  className="rounded-full px-2.5 py-0.5 text-xs font-semibold"
                  style={{
                    color: scoreColor,
                    background:
                      report.exposureScore >= 80
                        ? "var(--red-soft)"
                        : report.exposureScore >= 60
                          ? "var(--amber-soft)"
                          : "var(--green-soft)",
                  }}
                >
                  {report.exposureGrade} Exposure
                </span>
              </div>

              <div className="my-5 flex items-center gap-6">
                <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
                  <svg className="h-28 w-28 -rotate-90" viewBox="0 0 100 100">
                    <circle
                      cx="50"
                      cy="50"
                      r="44"
                      fill="none"
                      stroke="var(--bg-subtle)"
                      strokeWidth="9"
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r="44"
                      fill="none"
                      stroke={scoreColor}
                      strokeWidth="9"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringOffset}
                      style={{ transition: "stroke-dashoffset 500ms ease" }}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="tabular-nums text-3xl font-bold tracking-tight">
                      {report.exposureScore}
                    </span>
                    <span className="text-[10px] font-medium text-[var(--ink-tertiary)]">
                      OUT OF 100
                    </span>
                  </div>
                </div>

                <div className="min-w-0 space-y-1.5">
                  <p className="font-mono text-xs text-[var(--ink-secondary)]">
                    {report.address.slice(0, 10)}...{report.address.slice(-8)}
                  </p>
                  <p className="tabular-nums text-2xl font-semibold tracking-tight">
                    $
                    {report.totalVisibleUsd.toLocaleString("en-US", {
                      maximumFractionDigits: 2,
                    })}
                  </p>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Visible on public BNB ledger ·{" "}
                    <span className="tabular-nums font-medium text-[var(--ink-primary)]">
                      {report.txCount.toLocaleString()} txs
                    </span>
                  </p>
                  <p className="text-[11px] text-[var(--ink-tertiary)]">
                    Live block #{report.blockNumber.toLocaleString()}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onGoShield(report.address)}
                className="apple-btn-primary flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>Shield With AnomaPay</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            {/* Live Token Exposure Breakdown */}
            <div className="apple-surface rounded-3xl p-6 lg:col-span-7">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold tracking-tight">
                  Public Balances Anyone Can Inspect
                </h3>
                <span className="text-xs text-[var(--ink-tertiary)]">
                  {report.network === "mainnet" ? "BSC Mainnet" : "BSC Testnet"}
                </span>
              </div>

              <div className="mt-4 divide-y divide-[var(--border-hairline)]">
                <div className="flex items-center justify-between py-3">
                  <div>
                    <p className="text-sm font-semibold">BNB</p>
                    <p className="text-xs text-[var(--ink-tertiary)]">
                      Native BNB Smart Chain balance
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="tabular-nums text-sm font-semibold">
                      {report.nativeBalanceFormatted} BNB
                    </p>
                    <p className="tabular-nums text-xs text-[var(--ink-tertiary)]">
                      ~$
                      {report.nativeUsdValue.toLocaleString("en-US", {
                        maximumFractionDigits: 2,
                      })}
                    </p>
                  </div>
                </div>

                {report.tokens.map((tok) => (
                  <div
                    key={tok.symbol}
                    className="flex items-center justify-between py-3"
                  >
                    <div>
                      <p className="text-sm font-semibold">{tok.symbol}</p>
                      <p className="text-xs text-[var(--ink-tertiary)]">
                        {tok.name}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="tabular-nums text-sm font-semibold">
                        {tok.balanceFormatted} {tok.symbol}
                      </p>
                      <p className="tabular-nums text-xs text-[var(--ink-tertiary)]">
                        ~$
                        {tok.usdValue.toLocaleString("en-US", {
                          maximumFractionDigits: 2,
                        })}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Public vs Shielded Findings */}
          <div className="apple-surface rounded-3xl p-6">
            <h3 className="text-base font-semibold tracking-tight">
              What Strangers See Today vs. What GioPay Shields
            </h3>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {report.findings.map((finding) => (
                <div
                  key={finding.id}
                  className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-inset)] p-4"
                >
                  <p className="text-sm font-semibold text-[var(--ink-primary)]">
                    {finding.title}
                  </p>
                  <div className="mt-3 space-y-2.5 text-xs">
                    <div className="flex gap-2.5">
                      <Eye className="mt-0.5 h-4 w-4 shrink-0 text-[var(--amber)]" />
                      <p className="leading-relaxed text-[var(--ink-secondary)]">
                        <span className="font-semibold text-[var(--ink-primary)]">
                          Public BSC:{" "}
                        </span>
                        {finding.publicView}
                      </p>
                    </div>
                    <div className="flex gap-2.5">
                      <EyeOff className="mt-0.5 h-4 w-4 shrink-0 text-[var(--green)]" />
                      <p className="leading-relaxed text-[var(--ink-secondary)]">
                        <span className="font-semibold text-[var(--green)]">
                          AnomaPay:{" "}
                        </span>
                        {finding.shieldedView}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="apple-surface rounded-3xl p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <Search className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-semibold">
            Paste any BNB address to run a live exposure audit
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[var(--ink-secondary)]">
            GioPay queries live BNB Smart Chain RPC directly from your browser —
            zero third-party trackers, instant results.
          </p>
        </div>
      )}
    </div>
  );
}
