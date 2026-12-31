import { createPublicClient, formatUnits, http, isAddress, parseAbi, type Address } from "viem";
import { bsc, bscTestnet } from "viem/chains";

export const ANOMA_BSC_PROTOCOL_ADAPTER: Address =
  "0xFC44b66a39fe6923Ad8d3c93bFeC369728862B68";

export const PERMIT2_ADDRESS: Address =
  "0x000000000022D473030F116dDEE9F6B43aC78BA3";

export interface BscTokenDef {
  symbol: string;
  name: string;
  address: Address;
  decimals: number;
  usdPrice: number;
}

export const BSC_MAINNET_TOKENS: BscTokenDef[] = [
  {
    symbol: "USDT",
    name: "Tether USD",
    address: "0x55d398326f99059fF775485246999027B3197955",
    decimals: 18,
    usdPrice: 1,
  },
  {
    symbol: "USDC",
    name: "USD Coin",
    address: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d",
    decimals: 18,
    usdPrice: 1,
  },
  {
    symbol: "WBNB",
    name: "Wrapped BNB",
    address: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
    decimals: 18,
    usdPrice: 620,
  },
  {
    symbol: "FDUSD",
    name: "First Digital USD",
    address: "0xc5f0f7b66764F6ec8C8Dff7BA683102295E16409",
    decimals: 18,
    usdPrice: 1,
  },
];

export const BSC_TESTNET_TOKENS: BscTokenDef[] = [
  {
    symbol: "USDC",
    name: "Testnet USDC",
    address: "0x64544969ed7EBf5f083679233325356EbE738930",
    decimals: 18,
    usdPrice: 1,
  },
  {
    symbol: "WBNB",
    name: "Testnet WBNB",
    address: "0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd",
    decimals: 18,
    usdPrice: 620,
  },
];

const ERC20_ABI = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
]);

const MAINNET_RPCS = [
  "https://bsc-dataseed.bnbchain.org",
  "https://bsc-rpc.publicnode.com",
  "https://bsc-dataseed1.defibit.io",
];

const TESTNET_RPCS = [
  "https://bsc-testnet-dataseed.bnbchain.org",
  "https://bsc-testnet-rpc.publicnode.com",
];

export type BscNetworkMode = "mainnet" | "testnet";

async function withFallbackClient<T>(
  mode: BscNetworkMode,
  fn: (client: ReturnType<typeof createPublicClient>) => Promise<T>
): Promise<{ result: T; rpcUrl: string }> {
  const rpcs = mode === "mainnet" ? MAINNET_RPCS : TESTNET_RPCS;
  const chain = mode === "mainnet" ? bsc : bscTestnet;
  let lastError: unknown;
  for (const rpcUrl of rpcs) {
    try {
      const client = createPublicClient({
        chain,
        transport: http(rpcUrl, { timeout: 9000 }),
      });
      const result = await fn(client);
      return { result, rpcUrl };
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("Unable to reach BNB Chain RPC.");
}

export interface ProtocolAdapterStatus {
  live: boolean;
  address: Address;
  blockNumber: number;
  bytecodeBytes: number;
  rpcUrl: string;
  checkedAt: string;
}

export async function verifyProtocolAdapterLive(): Promise<ProtocolAdapterStatus> {
  const { result, rpcUrl } = await withFallbackClient("mainnet", async (client) => {
    const [block, code] = await Promise.all([
      client.getBlockNumber(),
      client.getCode({ address: ANOMA_BSC_PROTOCOL_ADAPTER }),
    ]);
    return { block, code };
  });

  const bytecodeBytes =
    result.code && result.code.startsWith("0x")
      ? (result.code.length - 2) / 2
      : 0;

  return {
    live: bytecodeBytes > 0,
    address: ANOMA_BSC_PROTOCOL_ADAPTER,
    blockNumber: Number(result.block),
    bytecodeBytes,
    rpcUrl,
    checkedAt: new Date().toISOString(),
  };
}

export interface TokenExposureRow {
  symbol: string;
  name: string;
  balanceFormatted: string;
  usdValue: number;
  address: string;
}

export interface ExposureFinding {
  id: string;
  title: string;
  severity: "high" | "medium" | "low";
  publicView: string;
  shieldedView: string;
}

export interface WalletXRayReport {
  address: Address;
  network: BscNetworkMode;
  rpcUrl: string;
  blockNumber: number;
  isContract: boolean;
  txCount: number;
  nativeBalanceFormatted: string;
  nativeUsdValue: number;
  tokens: TokenExposureRow[];
  totalVisibleUsd: number;
  exposureScore: number; // 0 (minimal) -> 100 (fully exposed)
  exposureGrade: "Critical" | "High" | "Moderate" | "Low";
  findings: ExposureFinding[];
  scannedAt: string;
}

export async function auditBnbWallet(
  rawAddress: string,
  network: BscNetworkMode = "mainnet"
): Promise<WalletXRayReport> {
  const trimmed = rawAddress.trim();
  if (!isAddress(trimmed)) {
    throw new Error("Enter a valid 0x BNB Smart Chain wallet address.");
  }
  const address = trimmed as Address;
  const tokenDefs = network === "mainnet" ? BSC_MAINNET_TOKENS : BSC_TESTNET_TOKENS;

  const { result, rpcUrl } = await withFallbackClient(network, async (client) => {
    const [blockNumber, nativeBal, txCount, code, ...erc20Results] =
      await Promise.all([
        client.getBlockNumber(),
        client.getBalance({ address }),
        client.getTransactionCount({ address }),
        client.getCode({ address }),
        ...tokenDefs.map((t) =>
          client
            .readContract({
              address: t.address,
              abi: ERC20_ABI,
              functionName: "balanceOf",
              args: [address],
            })
            .catch(() => 0n)
        ),
      ]);

    return {
      blockNumber: Number(blockNumber),
      nativeBal,
      txCount,
      isContract: Boolean(code && code !== "0x" && code.length > 2),
      erc20Balances: erc20Results as bigint[],
    };
  });

  const nativeNum = Number(formatUnits(result.nativeBal, 18));
  const nativeUsd = nativeNum * 620;

  const tokens: TokenExposureRow[] = tokenDefs.map((t, idx) => {
    const raw = result.erc20Balances[idx] ?? 0n;
    const val = Number(formatUnits(raw, t.decimals));
    return {
      symbol: t.symbol,
      name: t.name,
      balanceFormatted: val >= 1000 ? val.toLocaleString("en-US", { maximumFractionDigits: 2 }) : val.toFixed(val > 0 && val < 0.01 ? 4 : 2),
      usdValue: val * t.usdPrice,
      address: t.address,
    };
  });

  const stableUsd = tokens
    .filter((t) => ["USDT", "USDC", "FDUSD"].includes(t.symbol))
    .reduce((sum, t) => sum + t.usdValue, 0);

  const totalVisibleUsd = nativeUsd + tokens.reduce((s, t) => s + t.usdValue, 0);

  // Honest deterministic exposure model based on live public ledger visibility
  let score = 22; // Base public EVM address exposure
  if (result.txCount > 0) score += Math.min(30, Math.round(Math.log10(result.txCount + 1) * 14));
  if (totalVisibleUsd > 10) score += Math.min(26, Math.round(Math.log10(totalVisibleUsd + 1) * 6.5));
  if (stableUsd > 1) score += 14;
  if (tokens.filter((t) => t.usdValue > 0).length >= 2) score += 8;
  score = Math.min(99, Math.max(18, score));

  const exposureGrade: WalletXRayReport["exposureGrade"] =
    score >= 80 ? "Critical" : score >= 60 ? "High" : score >= 38 ? "Moderate" : "Low";

  const findings: ExposureFinding[] = [
    {
      id: "balance",
      title: "Full net worth is visible to every recipient",
      severity: totalVisibleUsd > 100 ? "high" : "medium",
      publicView: `Anyone you pay on BNB Chain can instantly look up \$${totalVisibleUsd.toLocaleString("en-US", { maximumFractionDigits: 2 })} across BNB & stablecoins.`,
      shieldedView: "AnomaPay encrypts every resource commitment — recipients only see the exact amount they received.",
    },
    {
      id: "history",
      title: `${result.txCount.toLocaleString()} public transactions form a traceable graph`,
      severity: result.txCount >= 10 ? "high" : result.txCount > 0 ? "medium" : "low",
      publicView:
        result.txCount > 0
          ? "Counterparties, payroll timings, swaps, and wallet clusters are permanently indexed on BscScan."
          : "Even a fresh 0-tx wallet becomes permanently linked the moment it receives or sends its first public transfer.",
      shieldedView: "AnomaPay nullifiers break the link between sender, recipient, and spending history.",
    },
    {
      id: "stables",
      title: "Stablecoin payments leak salary & spending habits",
      severity: stableUsd > 0 ? "high" : "medium",
      publicView:
        stableUsd > 0
          ? `\$${stableUsd.toLocaleString("en-US", { maximumFractionDigits: 2 })} in public USDT/USDC/FDUSD exposes exact everyday cash flow.`
          : "Paying friends or freelancers directly in public BEP-20 USDT/USDC reveals your whole wallet.",
      shieldedView: "GioPay wraps USDT, USDC, and WBNB into shielded AnomaPay resources with gas abstraction.",
    },
    {
      id: "claim",
      title: "Receiving links normally require exposing your main wallet",
      severity: "medium",
      publicView: "Sharing a 0x address in WhatsApp or Telegram lets the whole group monitor every future deposit.",
      shieldedView: "Share a GioPay 135-byte Anoma Pay Address or encrypted claim link — zero balance leakage.",
    },
  ];

  return {
    address,
    network,
    rpcUrl,
    blockNumber: result.blockNumber,
    isContract: result.isContract,
    txCount: result.txCount,
    nativeBalanceFormatted: nativeNum.toFixed(nativeNum > 0 && nativeNum < 0.001 ? 5 : 4),
    nativeUsdValue: nativeUsd,
    tokens,
    totalVisibleUsd,
    exposureScore: score,
    exposureGrade,
    findings,
    scannedAt: new Date().toISOString(),
  };
}

export async function connectBrowserWallet(): Promise<Address> {
  if (typeof window === "undefined") {
    throw new Error("Wallet connection is only available in the browser.");
  }
  const eth = (window as unknown as { ethereum?: { request: (args: { method: string }) => Promise<string[]> } }).ethereum;
  if (!eth) {
    throw new Error("No browser wallet detected. Paste any 0x BNB address instead.");
  }
  const accounts = await eth.request({ method: "eth_requestAccounts" });
  if (!accounts || !accounts[0] || !isAddress(accounts[0])) {
    throw new Error("Wallet did not return a valid BNB address.");
  }
  return accounts[0] as Address;
}

export const SAMPLE_XRAY_WALLETS = [
  {
    label: "Binance Hot Wallet",
    address: "0x8894E0a0c962CB723c1976a4421c95949bE2D4E3" as Address,
    note: "High-activity public BSC address",
  },
  {
    label: "AnomaPay Protocol Adapter",
    address: ANOMA_BSC_PROTOCOL_ADAPTER,
    note: "Live AnomaPay BSC contract",
  },
];
