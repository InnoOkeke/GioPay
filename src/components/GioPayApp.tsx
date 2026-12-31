"use client";

import { useCallback, useEffect, useState } from "react";
import type { Address } from "viem";
import {
  CreditCard,
  Eye,
  MessageSquare,
  Monitor,
  Moon,
  Sun,
  Wallet,
} from "lucide-react";
import {
  createInstantAnomaVault,
  ensureAnomaSdk,
  loadMainnetHistory,
  restoreSavedVaultSession,
  saveMainnetHistory,
  type MainnetTxRecord,
  type VaultSession,
} from "@/lib/anomaEngine";
import {
  ANOMA_BSC_PROTOCOL_ADAPTER,
  BSCSCAN_ADDR_BASE,
  connectMainnetWallet,
  fetchLiveMainnetBalances,
  verifyProtocolAdapterLive,
  type LiveWalletBalances,
  type ProtocolAdapterStatus,
  type WalletXRayReport,
} from "@/lib/bsc";
import {
  decodeClaimLink,
  decodeRequestLink,
  initTelegramMiniApp,
  type ClaimEnvelopeLink,
  type PaymentRequestLink,
  type TelegramWebAppInfo,
} from "@/lib/shareLinks";
import { GioPayLogo } from "./GioPayLogo";
import { XRayTab } from "./XRayTab";
import { PayTab } from "./PayTab";
import { ChatPayTab } from "./ChatPayTab";
import { VaultTab } from "./VaultTab";
import { ClaimAndPayModal } from "./ClaimAndPayModal";

type ActiveTab = "xray" | "pay" | "chat" | "vault";
type ThemePreference = "light" | "dark" | "auto";

export function GioPayApp() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("pay");
  const [themePref, setThemePref] = useState<ThemePreference>("auto");
  const [resolvedTheme, setResolvedTheme] = useState<"light" | "dark">("light");

  const [sdkState, setSdkState] = useState<"loading" | "ready" | "error">("loading");
  const [sdkError, setSdkError] = useState<string | null>(null);

  const [connectedAddress, setConnectedAddress] = useState<Address | null>(null);
  const [connectedBalances, setConnectedBalances] =
    useState<LiveWalletBalances | null>(null);

  const [vault, setVault] = useState<VaultSession | null>(null);
  const [vaultBalances, setVaultBalances] = useState<LiveWalletBalances | null>(
    null
  );
  const [loadingBalances, setLoadingBalances] = useState(false);

  const [history, setHistory] = useState<MainnetTxRecord[]>([]);
  const [xrayReport, setXrayReport] = useState<WalletXRayReport | null>(null);
  const [protocolAdapter, setProtocolAdapter] =
    useState<ProtocolAdapterStatus | null>(null);
  const [tgInfo, setTgInfo] = useState<TelegramWebAppInfo>({
    isTelegram: false,
    haptic: () => {},
  });

  const [activeClaimLink, setActiveClaimLink] =
    useState<ClaimEnvelopeLink | null>(null);
  const [activePayLink, setActivePayLink] =
    useState<PaymentRequestLink | null>(null);

  const applyTheme = useCallback(
    (pref: ThemePreference, tgScheme?: "light" | "dark") => {
      let resolved: "light" | "dark";
      if (pref === "auto") {
        if (tgScheme) {
          resolved = tgScheme;
        } else if (typeof window !== "undefined") {
          resolved = window.matchMedia("(prefers-color-scheme: dark)").matches
            ? "dark"
            : "light";
        } else {
          resolved = "light";
        }
      } else {
        resolved = pref;
      }
      setResolvedTheme(resolved);
      if (typeof document !== "undefined") {
        document.documentElement.setAttribute("data-theme", resolved);
      }
    },
    []
  );

  const refreshAllBalances = useCallback(
    async (overrideConn?: Address | null, overrideVault?: VaultSession | null) => {
      const targetConn =
        overrideConn !== undefined ? overrideConn : connectedAddress;
      const targetVault = overrideVault !== undefined ? overrideVault : vault;
      if (!targetConn && !targetVault) return;

      setLoadingBalances(true);
      try {
        await Promise.all([
          targetConn
            ? fetchLiveMainnetBalances(targetConn)
                .then((b) => setConnectedBalances(b))
                .catch(() => {})
            : Promise.resolve(),
          targetVault
            ? fetchLiveMainnetBalances(targetVault.stealthEvmAddress)
                .then((b) => setVaultBalances(b))
                .catch(() => {})
            : Promise.resolve(),
        ]);
      } finally {
        setLoadingBalances(false);
      }
    },
    [connectedAddress, vault]
  );

  useEffect(() => {
    const savedTheme =
      (localStorage.getItem("giopay:theme") as ThemePreference | null) || "auto";
    setThemePref(savedTheme);

    const tg = initTelegramMiniApp();
    setTgInfo(tg);
    applyTheme(savedTheme, tg.colorScheme);

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = () => {
      const current =
        (localStorage.getItem("giopay:theme") as ThemePreference | null) || "auto";
      if (current === "auto") applyTheme("auto", tg.colorScheme);
    };
    mq.addEventListener("change", listener);

    setHistory(loadMainnetHistory());

    const params = new URLSearchParams(window.location.search);
    const claimParam = params.get("claim");
    const payParam = params.get("pay");
    if (claimParam) {
      const decoded = decodeClaimLink(claimParam);
      if (decoded) setActiveClaimLink(decoded);
    } else if (payParam) {
      const decoded = decodeRequestLink(payParam);
      if (decoded) setActivePayLink(decoded);
    }

    ensureAnomaSdk()
      .then(async () => {
        setSdkState("ready");
        const restored = await restoreSavedVaultSession();
        if (restored) {
          setVault(restored);
          fetchLiveMainnetBalances(restored.stealthEvmAddress)
            .then((b) => setVaultBalances(b))
            .catch(() => {});
        }
      })
      .catch((err) => {
        setSdkState("error");
        setSdkError(
          err instanceof Error ? err.message : "WASM failed to initialize."
        );
      });

    verifyProtocolAdapterLive()
      .then((status) => setProtocolAdapter(status))
      .catch(() => {});

    return () => {
      mq.removeEventListener("change", listener);
    };
  }, [applyTheme]);

  function selectTheme(next: ThemePreference) {
    setThemePref(next);
    localStorage.setItem("giopay:theme", next);
    applyTheme(next, tgInfo.colorScheme);
    tgInfo.haptic("light");
  }

  const handleConnectWallet = useCallback(async (): Promise<Address> => {
    const addr = await connectMainnetWallet();
    setConnectedAddress(addr);
    fetchLiveMainnetBalances(addr)
      .then((b) => setConnectedBalances(b))
      .catch(() => {});
    return addr;
  }, []);

  const ensureVaultSession = useCallback(async (): Promise<VaultSession> => {
    if (vault) return vault;
    const created = await createInstantAnomaVault(
      tgInfo.firstName ? `${tgInfo.firstName}'s GioPay Vault` : "GioPay Mainnet Vault"
    );
    setVault(created);
    fetchLiveMainnetBalances(created.stealthEvmAddress)
      .then((b) => setVaultBalances(b))
      .catch(() => {});
    return created;
  }, [vault, tgInfo.firstName]);

  const recordTx = useCallback((record: MainnetTxRecord) => {
    setHistory((prev) => {
      const next = [record, ...prev].slice(0, 40);
      saveMainnetHistory(next);
      return next;
    });
  }, []);

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: typeof Eye;
  }> = [
    { id: "xray", label: "X-Ray", icon: Eye },
    { id: "pay", label: "Pay", icon: CreditCard },
    { id: "chat", label: "Chat Pay", icon: MessageSquare },
    { id: "vault", label: "Vault", icon: Wallet },
  ];

  return (
    <div className="min-h-screen pb-24 sm:pb-14">
      {/* Top Frosted Apple Wallet Header */}
      <header className="apple-glass sticky top-0 z-40 border-x-0 border-t-0">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveTab("pay")}
            className="flex items-center gap-2.5 text-left"
          >
            <GioPayLogo className="h-8 w-8" />
            <div>
              <span className="block text-[15px] font-semibold tracking-tight leading-none">
                GioPay
              </span>
              <span className="mt-0.5 block text-[11px] text-[var(--ink-tertiary)] leading-none">
                {tgInfo.isTelegram
                  ? `Telegram Mini App${tgInfo.username ? ` · @${tgInfo.username}` : ""}`
                  : "BNB Smart Chain Mainnet"}
              </span>
            </div>
          </button>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-1 rounded-full bg-[var(--bg-subtle)] p-1 md:flex"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    tgInfo.haptic("light");
                  }}
                  className={`flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition ${
                    active
                      ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-sm"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleConnectWallet().catch(() => {})}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--bg-subtle)] px-3.5 text-xs font-semibold text-[var(--ink-primary)] transition hover:opacity-85"
            >
              <Wallet className="h-3.5 w-3.5 text-[var(--accent)]" />
              {connectedAddress ? (
                <span className="tabular-nums font-mono">
                  {connectedAddress.slice(0, 6)}...{connectedAddress.slice(-4)}
                </span>
              ) : (
                <span>Connect Wallet</span>
              )}
            </button>

            <div
              role="group"
              aria-label="Appearance"
              className="inline-flex items-center rounded-full bg-[var(--bg-subtle)] p-0.5"
            >
              {(
                [
                  { id: "light", label: "Light mode", Icon: Sun },
                  { id: "auto", label: "Adaptive system mode", Icon: Monitor },
                  { id: "dark", label: "Dark mode", Icon: Moon },
                ] as const
              ).map(({ id, label, Icon }) => {
                const selected = themePref === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => selectTheme(id)}
                    aria-label={label}
                    title={label}
                    className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
                      selected
                        ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-sm"
                        : "text-[var(--ink-tertiary)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-8 sm:px-6 sm:pt-11">
        {/* Hero — strictly starts directly with H1 + concise supporting copy */}
        <section className="mb-8 max-w-2xl">
          <h1 className="text-3xl font-semibold tracking-[-0.032em] text-[var(--ink-primary)] sm:text-[42px] sm:leading-[1.08]">
            Private money on BNB Chain, as simple as Apple Cash.
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-[var(--ink-secondary)] sm:text-base">
            Audit live BNB Smart Chain exposure, fund real mainnet gift
            envelopes and group splits over WhatsApp or Telegram, or pay in
            plain English — powered by the official AnomaPay Rust-WASM SDK.
          </p>
        </section>

        {/* Live Mainnet & SDK Telemetry Strip */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[var(--ink-secondary)]">
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-primary)]">
              <span
                className="h-2 w-2 rounded-full"
                style={{
                  background:
                    sdkState === "ready"
                      ? "var(--green)"
                      : sdkState === "error"
                        ? "var(--red)"
                        : "var(--amber)",
                }}
              />
              {sdkState === "ready"
                ? "AnomaPay Rust-WASM Ready"
                : sdkState === "error"
                  ? `SDK Error: ${sdkError}`
                  : "Loading AnomaPay WASM..."}
            </span>
            <span className="hidden text-[var(--ink-tertiary)] sm:inline">|</span>
            <span>
              BSC Mainnet Protocol Adapter:{" "}
              <a
                href={`${BSCSCAN_ADDR_BASE}${ANOMA_BSC_PROTOCOL_ADAPTER}`}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-[var(--ink-primary)] hover:text-[var(--accent)]"
              >
                {ANOMA_BSC_PROTOCOL_ADAPTER.slice(0, 8)}...
                {ANOMA_BSC_PROTOCOL_ADAPTER.slice(-6)}
              </a>
              {protocolAdapter?.live ? (
                <span className="tabular-nums ml-1.5 text-[var(--green)]">
                  (Block #{protocolAdapter.blockNumber.toLocaleString()} · BNB $
                  {protocolAdapter.bnbUsdPrice.toFixed(2)})
                </span>
              ) : null}
            </span>
          </div>
          <span className="text-[var(--ink-tertiary)]">
            {resolvedTheme === "dark" ? "Dark" : "Light"}
            {themePref === "auto" ? " (Auto)" : ""}
          </span>
        </div>

        <div className="animate-sheet-in">
          {activeTab === "xray" ? (
            <XRayTab
              connectedAddress={connectedAddress}
              report={xrayReport}
              onConnectWallet={handleConnectWallet}
              onReportChange={(rep) => setXrayReport(rep)}
              onGoVault={() => setActiveTab("vault")}
              onHaptic={() => tgInfo.haptic("light")}
            />
          ) : activeTab === "pay" ? (
            <PayTab
              vault={vault}
              connectedAddress={connectedAddress}
              connectedBalances={connectedBalances}
              vaultBalances={vaultBalances}
              onConnectWallet={handleConnectWallet}
              onEnsureVault={ensureVaultSession}
              onRecordTx={recordTx}
              onRefreshBalances={() => refreshAllBalances()}
              onOpenClaimPreview={(link) => setActiveClaimLink(link)}
              onOpenPayPreview={(link) => setActivePayLink(link)}
              onHaptic={() => tgInfo.haptic("light")}
            />
          ) : activeTab === "chat" ? (
            <ChatPayTab
              connectedAddress={connectedAddress}
              onConnectWallet={handleConnectWallet}
              onEnsureVault={ensureVaultSession}
              onRecordTx={recordTx}
              onRefreshBalances={() => refreshAllBalances()}
              onXRayComplete={(rep) => setXrayReport(rep)}
              onOpenClaimPreview={(link) => setActiveClaimLink(link)}
              onOpenPayPreview={(link) => setActivePayLink(link)}
              onHaptic={() => tgInfo.haptic("light")}
            />
          ) : (
            <VaultTab
              vault={vault}
              connectedAddress={connectedAddress}
              vaultBalances={vaultBalances}
              loadingBalances={loadingBalances}
              history={history}
              protocolAdapter={protocolAdapter}
              onConnectWallet={handleConnectWallet}
              onVaultChange={(session) => {
                setVault(session);
                if (session) {
                  refreshAllBalances(undefined, session);
                } else {
                  setVaultBalances(null);
                }
              }}
              onRecordTx={recordTx}
              onRefreshBalances={() => refreshAllBalances()}
              onHaptic={() => tgInfo.haptic("light")}
            />
          )}
        </div>

        <footer className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-6 text-xs text-[var(--ink-tertiary)]">
          <p>
            100% live BNB Smart Chain Mainnet (Chain ID 56) · Chainlink oracle
            pricing · Official <code className="font-mono">@anomaorg/anoma-app-sdk</code>{" "}
            Rust-WASM.
          </p>
          <p>BNB Chain Privacy Hackathon · AnomaPay Track</p>
        </footer>
      </main>

      <nav
        aria-label="Mobile navigation"
        className="apple-glass fixed inset-x-0 bottom-0 z-40 border-x-0 border-b-0 px-3 pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className="mx-auto grid h-16 max-w-md grid-cols-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  tgInfo.haptic("light");
                }}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition ${
                  active
                    ? "text-[var(--accent)]"
                    : "text-[var(--ink-tertiary)]"
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <ClaimAndPayModal
        claimLink={activeClaimLink}
        payLink={activePayLink}
        vault={vault}
        connectedAddress={connectedAddress}
        onConnectWallet={handleConnectWallet}
        onEnsureVault={ensureVaultSession}
        onRecordTx={recordTx}
        onRefreshBalances={() => refreshAllBalances()}
        onClose={() => {
          setActiveClaimLink(null);
          setActivePayLink(null);
          if (typeof window !== "undefined" && window.location.search) {
            window.history.replaceState({}, "", window.location.pathname);
          }
        }}
      />
    </div>
  );
}
