"use client";

import { useCallback, useEffect, useState } from "react";
import type { Address } from "viem";
import {
  Eye,
  Fingerprint,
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
import { WalletHome, type AccountMode } from "./WalletHome";
import { ChatPayTab } from "./ChatPayTab";
import { XRayTab } from "./XRayTab";
import { ClaimAndPayModal } from "./ClaimAndPayModal";

type ActiveTab = "wallet" | "chat" | "xray";
type ThemePreference = "light" | "dark" | "auto";

export function GioPayApp() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("wallet");
  const [themePref, setThemePref] = useState<ThemePreference>("auto");
  const [accountMode, setAccountMode] = useState<AccountMode>(null);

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
        const restored = await restoreSavedVaultSession();
        if (restored) {
          setVault(restored);
          setAccountMode("passkey");
          fetchLiveMainnetBalances(restored.stealthEvmAddress)
            .then((b) => setVaultBalances(b))
            .catch(() => {});
        }
      })
      .catch(() => {});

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

  const activeBalances =
    accountMode === "passkey" ? vaultBalances : connectedBalances;

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: typeof Wallet;
  }> = [
    { id: "wallet", label: "Wallet", icon: Wallet },
    { id: "chat", label: "Chat Pay", icon: MessageSquare },
    { id: "xray", label: "X-Ray", icon: Eye },
  ];

  return (
    <div className="min-h-screen pb-24 sm:pb-14">
      {/* Clean Top Frosted Apple Wallet Header */}
      <header className="apple-glass sticky top-0 z-40 border-x-0 border-t-0">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveTab("wallet")}
            className="flex items-center gap-2.5 text-left"
          >
            <GioPayLogo className="h-8 w-8" />
            <div>
              <span className="block text-[15px] font-semibold tracking-tight leading-none">
                GioPay
              </span>
              <span className="mt-0.5 block text-[11px] text-[var(--ink-tertiary)] leading-none">
                {tgInfo.isTelegram ? "Telegram Mini App" : "BNB Chain Mainnet"}
              </span>
            </div>
          </button>

          {/* 3-Tab Apple Segmented Nav */}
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
                  className={`flex h-9 items-center gap-1.5 rounded-full px-5 text-xs font-semibold transition ${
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

          {/* Right: Single Account Pill (only when signed in) + Light/Auto/Dark */}
          <div className="flex items-center gap-2">
            {accountMode ? (
              <button
                type="button"
                onClick={() => {
                  setAccountMode(null);
                  setActiveTab("wallet");
                  tgInfo.haptic("light");
                }}
                title="Switch Passkey or Wallet"
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--bg-subtle)] px-3.5 text-xs font-semibold text-[var(--ink-primary)] transition hover:opacity-85"
              >
                {accountMode === "passkey" ? (
                  <Fingerprint className="h-3.5 w-3.5 text-[var(--green)]" />
                ) : (
                  <Wallet className="h-3.5 w-3.5 text-[var(--accent)]" />
                )}
                <span>
                  {accountMode === "passkey"
                    ? "Passkey"
                    : connectedAddress
                      ? `${connectedAddress.slice(0, 6)}...${connectedAddress.slice(-4)}`
                      : "Wallet"}
                </span>
              </button>
            ) : null}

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
            Send WhatsApp and Telegram gift links, split bills privately, or
            audit any wallet&apos;s exposure — live on BNB Smart Chain Mainnet
            with the official AnomaPay SDK.
          </p>
        </section>

        <div className="animate-sheet-in">
          {activeTab === "wallet" ? (
            <WalletHome
              accountMode={accountMode}
              vault={vault}
              connectedAddress={connectedAddress}
              activeBalances={activeBalances}
              loadingBalances={loadingBalances}
              history={history}
              protocolAdapter={protocolAdapter}
              onSelectMode={(mode) => {
                setAccountMode(mode);
                if (mode === "passkey" && vault) {
                  refreshAllBalances(undefined, vault);
                } else if (mode === "wallet" && connectedAddress) {
                  refreshAllBalances(connectedAddress, undefined);
                }
              }}
              onConnectWallet={handleConnectWallet}
              onVaultChange={(session) => {
                setVault(session);
                if (session) {
                  refreshAllBalances(undefined, session);
                } else {
                  setVaultBalances(null);
                }
              }}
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
            <XRayTab
              connectedAddress={connectedAddress}
              report={xrayReport}
              onConnectWallet={handleConnectWallet}
              onReportChange={(rep) => setXrayReport(rep)}
              onGoVault={() => setActiveTab("wallet")}
              onHaptic={() => tgInfo.haptic("light")}
            />
          )}
        </div>

        <footer className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-6 text-xs text-[var(--ink-tertiary)]">
          <p>
            GioPay · BNB Smart Chain Mainnet (56) · Powered by{" "}
            <code className="font-mono">@anomaorg/anoma-app-sdk</code>
          </p>
          <p>BNB Chain Privacy Hackathon · AnomaPay Track</p>
        </footer>
      </main>

      {/* Mobile 3-Tab iOS Bottom Bar */}
      <nav
        aria-label="Mobile navigation"
        className="apple-glass fixed inset-x-0 bottom-0 z-40 border-x-0 border-b-0 px-3 pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className="mx-auto grid h-16 max-w-md grid-cols-3">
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
