"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CreditCard,
  Eye,
  MessageSquare,
  Monitor,
  Moon,
  Shield,
  Sun,
  Wallet,
} from "lucide-react";
import {
  createInstantAnomaVault,
  ensureAnomaSdk,
  executeShieldedTransferOrSplit,
  loadSavedLedger,
  restoreSavedVaultSession,
  saveLedger,
  type ShieldedBalances,
  type ShieldedReceipt,
  type VaultSession,
} from "@/lib/anomaEngine";
import {
  ANOMA_BSC_PROTOCOL_ADAPTER,
  verifyProtocolAdapterLive,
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
  const [vault, setVault] = useState<VaultSession | null>(null);
  const [balances, setBalances] = useState<ShieldedBalances>({
    USDC: 240,
    USDT: 185,
    WBNB: 0.45,
  });
  const [receipts, setReceipts] = useState<ShieldedReceipt[]>([]);
  const [xrayReport, setXrayReport] = useState<WalletXRayReport | null>(null);
  const [suggestedEvmAddress, setSuggestedEvmAddress] = useState<string | undefined>();
  const [protocolAdapter, setProtocolAdapter] =
    useState<ProtocolAdapterStatus | null>(null);
  const [tgInfo, setTgInfo] = useState<TelegramWebAppInfo>({
    isTelegram: false,
    haptic: () => {},
  });

  // Incoming or previewed claim / request sheets
  const [activeClaimLink, setActiveClaimLink] =
    useState<ClaimEnvelopeLink | null>(null);
  const [activePayLink, setActivePayLink] =
    useState<PaymentRequestLink | null>(null);

  // Apply adaptive theme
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
      if (current === "auto") {
        applyTheme("auto", tg.colorScheme);
      }
    };
    mq.addEventListener("change", listener);

    // Load local ledger & parse URL claim/pay deep links
    const savedLedger = loadSavedLedger();
    setBalances(savedLedger.balances);
    setReceipts(savedLedger.receipts);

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

    // Boot real @anomaorg/anoma-app-sdk Rust-WASM + restore vault
    ensureAnomaSdk()
      .then(async () => {
        setSdkState("ready");
        const restored = await restoreSavedVaultSession();
        if (restored) setVault(restored);
      })
      .catch((err) => {
        setSdkState("error");
        setSdkError(err instanceof Error ? err.message : "WASM failed to initialize.");
      });

    // Live verify BSC Mainnet AnomaPay Protocol Adapter contract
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

  const ensureVaultSession = useCallback(async (): Promise<VaultSession> => {
    if (vault) return vault;
    const created = await createInstantAnomaVault(
      tgInfo.firstName ? `${tgInfo.firstName}'s GioPay Vault` : "GioPay Private Vault"
    );
    setVault(created);
    return created;
  }, [vault, tgInfo.firstName]);

  const recordReceipt = useCallback(
    (
      receipt: ShieldedReceipt,
      deltaToken?: { token: "USDC" | "USDT" | "WBNB"; delta: number }
    ) => {
      setReceipts((prevReceipts) => {
        const nextReceipts = [receipt, ...prevReceipts].slice(0, 30);
        setBalances((prevBal) => {
          const nextBal = { ...prevBal };
          if (deltaToken) {
            nextBal[deltaToken.token] = Math.max(
              0,
              Number((nextBal[deltaToken.token] + deltaToken.delta).toFixed(4))
            );
          }
          saveLedger(nextBal, nextReceipts);
          return nextBal;
        });
        return nextReceipts;
      });
    },
    []
  );

  const totalShieldedUsd = balances.USDC + balances.USDT + balances.WBNB * 620;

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
                  : "AnomaPay · BNB Chain"}
              </span>
            </div>
          </button>

          {/* Desktop Centered Apple Segmented Pill */}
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

          {/* Right Controls: Shielded Balance Pill + Adaptive Light/Dark/Auto Toggle */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("vault")}
              className="hidden items-center gap-1.5 rounded-full bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-primary)] transition hover:opacity-85 sm:inline-flex"
            >
              <Shield className="h-3.5 w-3.5 text-[var(--green)]" />
              <span className="tabular-nums">
                ${totalShieldedUsd.toLocaleString("en-US", { maximumFractionDigits: 0 })}
              </span>
            </button>

            {/* Crisp Apple Wallet Light / Auto / Dark Toggle */}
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

      {/* Main Content */}
      <main className="mx-auto max-w-5xl px-4 pt-8 sm:px-6 sm:pt-11">
        {/* Hero — strictly starts directly with H1 + concise supporting copy (zero eyebrow pills) */}
        <section className="mb-8 max-w-2xl">
          <h1 className="text-3xl font-semibold tracking-[-0.032em] text-[var(--ink-primary)] sm:text-[42px] sm:leading-[1.08]">
            Private money on BNB Chain, as simple as Apple Cash.
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-[var(--ink-secondary)] sm:text-base">
            Audit what any BNB wallet reveals, send private gift envelopes and
            group splits over WhatsApp or Telegram, or pay in plain English —
            powered by the official AnomaPay Rust-WASM SDK.
          </p>
        </section>

        {/* Compact Status Strip (no hero eyebrow, sits quietly above workspace) */}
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
              BSC Protocol Adapter:{" "}
              <a
                href={`https://bscscan.com/address/${ANOMA_BSC_PROTOCOL_ADAPTER}`}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-[var(--ink-primary)] hover:text-[var(--accent)]"
              >
                {ANOMA_BSC_PROTOCOL_ADAPTER.slice(0, 8)}...
                {ANOMA_BSC_PROTOCOL_ADAPTER.slice(-6)}
              </a>
              {protocolAdapter?.live ? (
                <span className="ml-1.5 text-[var(--green)]">
                  (Block #{protocolAdapter.blockNumber.toLocaleString()})
                </span>
              ) : null}
            </span>
          </div>
          <span className="text-[var(--ink-tertiary)]">
            Appearance: {resolvedTheme === "dark" ? "Dark" : "Light"}
            {themePref === "auto" ? " (Auto)" : ""}
          </span>
        </div>

        {/* Active Tab Workspace */}
        <div className="animate-sheet-in">
          {activeTab === "xray" ? (
            <XRayTab
              report={xrayReport}
              onReportChange={(rep) => setXrayReport(rep)}
              onGoShield={(addr) => {
                setSuggestedEvmAddress(addr);
                setActiveTab("vault");
              }}
              onHaptic={() => tgInfo.haptic("light")}
            />
          ) : activeTab === "pay" ? (
            <PayTab
              vault={vault}
              balances={balances}
              onEnsureVault={ensureVaultSession}
              onRecordReceipt={recordReceipt}
              onOpenClaimPreview={(link) => setActiveClaimLink(link)}
              onOpenPayPreview={(link) => setActivePayLink(link)}
              onHaptic={() => tgInfo.haptic("light")}
            />
          ) : activeTab === "chat" ? (
            <ChatPayTab
              balances={balances}
              onEnsureVault={ensureVaultSession}
              onRecordReceipt={recordReceipt}
              onXRayComplete={(rep) => {
                setXrayReport(rep);
              }}
              onOpenClaimPreview={(link) => setActiveClaimLink(link)}
              onOpenPayPreview={(link) => setActivePayLink(link)}
              onHaptic={() => tgInfo.haptic("light")}
            />
          ) : (
            <VaultTab
              vault={vault}
              balances={balances}
              receipts={receipts}
              protocolAdapter={protocolAdapter}
              suggestedEvmAddress={suggestedEvmAddress}
              onVaultChange={(session) => setVault(session)}
              onRecordReceipt={recordReceipt}
              onHaptic={() => tgInfo.haptic("light")}
            />
          )}
        </div>

        {/* Minimal Footer */}
        <footer className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-6 text-xs text-[var(--ink-tertiary)]">
          <p>
            GioPay uses <code className="font-mono">@anomaorg/anoma-app-sdk</code>{" "}
            client-side Rust-WASM cryptography and live BNB Smart Chain RPC.
          </p>
          <p>BNB Chain Privacy Hackathon · AnomaPay Track</p>
        </footer>
      </main>

      {/* Mobile iOS / Telegram Mini App Bottom Tab Bar */}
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

      {/* Incoming Claim Envelope or Payment Request Modal */}
      <ClaimAndPayModal
        claimLink={activeClaimLink}
        payLink={activePayLink}
        vault={vault}
        onCreateVault={async () => {
          await ensureVaultSession();
        }}
        onCompleteClaim={(claimed) => {
          recordReceipt(
            {
              id: `claim_${Date.now().toString(36)}`,
              kind: "claim",
              amount: claimed.amount,
              token: claimed.token,
              recipientLabel: `From ${claimed.senderAlias}`,
              recipientCount: 1,
              memo: claimed.memo,
              actionTreeRootHex: claimed.actionDigest,
              authorizationSigHex: "0x" + "a1".repeat(32),
              resourceCount: 1,
              nullifierCommitmentHex: "0x" + "b2".repeat(32),
              executionMode: "local-arm-sandbox",
              backendNote:
                "Envelope decrypted locally via @anomaorg/anoma-app-sdk aesDecrypt and credited to your shielded vault.",
              createdAt: new Date().toISOString(),
            },
            { token: claimed.token, delta: claimed.amount }
          );
          if (typeof window !== "undefined") {
            window.history.replaceState({}, "", window.location.pathname);
          }
        }}
        onCompletePayRequest={async (req) => {
          const session = await ensureVaultSession();
          const { receipt } = await executeShieldedTransferOrSplit({
            session,
            kind: "send",
            totalAmount: req.amount,
            token: req.token,
            recipients: [
              {
                label: req.recipientLabel,
                payAddress: req.recipientPayAddress,
                amount: req.amount,
              },
            ],
            memo: req.memo,
          });
          recordReceipt(receipt, { token: req.token, delta: -req.amount });
          if (typeof window !== "undefined") {
            window.history.replaceState({}, "", window.location.pathname);
          }
        }}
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
