import {
  createPublicClient,
  createWalletClient,
  custom,
  encodeFunctionData,
  formatUnits,
  http,
  isAddress,
  parseAbi,
  parseUnits,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bsc } from "viem/chains";

export const BSC_CHAIN_ID = 56;
export const BSC_CHAIN_ID_HEX = "0x38";
export const BSCSCAN_TX_BASE = "https://bscscan.com/tx/";
export const BSCSCAN_ADDR_BASE = "https://bscscan.com/address/";

export const ANOMA_BSC_PROTOCOL_ADAPTER: Address =
  "0xFC44b66a39fe6923Ad8d3c93bFeC369728862B68";

export const PERMIT2_ADDRESS: Address =
  "0x000000000022D473030F116dDEE9F6B43aC78BA3";

// Official Chainlink BNB / USD Price Feed on BNB Smart Chain Mainnet
export const CHAINLINK_BNB_USD_FEED: Address =
  "0x0567F2323251f0Aab15c8dFb1967E4e8A7D42aeE";

export type MainnetTokenSymbol = "BNB" | "USDT" | "USDC" | "WBNB";

export interface BscTokenDef {
  symbol: "USDT" | "USDC" | "WBNB" | "FDUSD";
  name: string;
  address: Address;
  decimals: number;
  isStable: boolean;
}

export const BSC_MAINNET_TOKENS: BscTokenDef[] = [
  {
    symbol: "USDT",
    name: "Tether USD (BSC-USD)",
    address: "0x55d398326f99059fF775485246999027B3197955",
    decimals: 18,
    isStable: true,
  },
  {
    symbol: "USDC",
    name: "USD Coin",
    address: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d",
    decimals: 18,
    isStable: true,
  },
  {
    symbol: "WBNB",
    name: "Wrapped BNB",
    address: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
    decimals: 18,
    isStable: false,
  },
  {
    symbol: "FDUSD",
    name: "First Digital USD",
    address: "0xc5f0f7b66764F6ec8C8Dff7BA683102295E16409",
    decimals: 18,
    isStable: true,
  },
];

export const ERC20_ABI = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function transfer(address to, uint256 amount) returns (bool)",
  "function decimals() view returns (uint8)",
]);

const CHAINLINK_ABI = parseAbi([
  "function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
  "function decimals() view returns (uint8)",
]);

const MAINNET_RPCS = [
  "https://bsc-dataseed.bnbchain.org",
  "https://bsc-rpc.publicnode.com",
  "https://bsc-dataseed1.defibit.io",
  "https://bsc-dataseed2.defibit.io",
];

export async function withMainnetClient<T>(
  fn: (client: ReturnType<typeof createPublicClient>) => Promise<T>
): Promise<{ result: T; rpcUrl: string }> {
  let lastError: unknown;
  for (const rpcUrl of MAINNET_RPCS) {
    try {
      const client = createPublicClient({
        chain: bsc,
        transport: http(rpcUrl, { timeout: 10000 }),
      });
      const result = await fn(client);
      return { result, rpcUrl };
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("Unable to reach BNB Smart Chain Mainnet RPC.");
}

export async function fetchLiveBnbUsdPrice(): Promise<number> {
  const { result } = await withMainnetClient(async (client) => {
    const [roundData, decimals] = await Promise.all([
      client.readContract({
        address: CHAINLINK_BNB_USD_FEED,
        abi: CHAINLINK_ABI,
        functionName: "latestRoundData",
      }),
      client.readContract({
        address: CHAINLINK_BNB_USD_FEED,
        abi: CHAINLINK_ABI,
        functionName: "decimals",
      }),
    ]);
    return Number(formatUnits(roundData[1], decimals));
  });
  return result;
}

export interface LiveWalletBalances {
  address: Address;
  bnb: number;
  bnbRaw: bigint;
  usdt: number;
  usdtRaw: bigint;
  usdc: number;
  usdcRaw: bigint;
  wbnb: number;
  wbnbRaw: bigint;
  fdusd: number;
  bnbUsdPrice: number;
  totalUsd: number;
  blockNumber: number;
  rpcUrl: string;
}

export async function fetchLiveMainnetBalances(
  address: Address
): Promise<LiveWalletBalances> {
  const { result, rpcUrl } = await withMainnetClient(async (client) => {
    const [blockNumber, bnbRaw, roundData, feedDecimals, ...erc20Raw] =
      await Promise.all([
        client.getBlockNumber(),
        client.getBalance({ address }),
        client.readContract({
          address: CHAINLINK_BNB_USD_FEED,
          abi: CHAINLINK_ABI,
          functionName: "latestRoundData",
        }),
        client.readContract({
          address: CHAINLINK_BNB_USD_FEED,
          abi: CHAINLINK_ABI,
          functionName: "decimals",
        }),
        ...BSC_MAINNET_TOKENS.map((t) =>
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

    const bnbUsdPrice = Number(formatUnits(roundData[1], feedDecimals));
    return {
      blockNumber: Number(blockNumber),
      bnbRaw,
      bnbUsdPrice,
      erc20Raw: erc20Raw as bigint[],
    };
  });

  const bnb = Number(formatUnits(result.bnbRaw, 18));
  const usdtRaw = result.erc20Raw[0] ?? 0n;
  const usdcRaw = result.erc20Raw[1] ?? 0n;
  const wbnbRaw = result.erc20Raw[2] ?? 0n;
  const fdusdRaw = result.erc20Raw[3] ?? 0n;

  const usdt = Number(formatUnits(usdtRaw, 18));
  const usdc = Number(formatUnits(usdcRaw, 18));
  const wbnb = Number(formatUnits(wbnbRaw, 18));
  const fdusd = Number(formatUnits(fdusdRaw, 18));

  const totalUsd =
    bnb * result.bnbUsdPrice +
    wbnb * result.bnbUsdPrice +
    usdt +
    usdc +
    fdusd;

  return {
    address,
    bnb,
    bnbRaw: result.bnbRaw,
    usdt,
    usdtRaw,
    usdc,
    usdcRaw,
    wbnb,
    wbnbRaw,
    fdusd,
    bnbUsdPrice: result.bnbUsdPrice,
    totalUsd,
    blockNumber: result.blockNumber,
    rpcUrl,
  };
}

export interface ProtocolAdapterStatus {
  live: boolean;
  address: Address;
  blockNumber: number;
  bytecodeBytes: number;
  bnbUsdPrice: number;
  rpcUrl: string;
  checkedAt: string;
}

export async function verifyProtocolAdapterLive(): Promise<ProtocolAdapterStatus> {
  const { result, rpcUrl } = await withMainnetClient(async (client) => {
    const [block, code, roundData, feedDecimals] = await Promise.all([
      client.getBlockNumber(),
      client.getCode({ address: ANOMA_BSC_PROTOCOL_ADAPTER }),
      client.readContract({
        address: CHAINLINK_BNB_USD_FEED,
        abi: CHAINLINK_ABI,
        functionName: "latestRoundData",
      }),
      client.readContract({
        address: CHAINLINK_BNB_USD_FEED,
        abi: CHAINLINK_ABI,
        functionName: "decimals",
      }),
    ]);
    return {
      block,
      code,
      bnbUsdPrice: Number(formatUnits(roundData[1], feedDecimals)),
    };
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
    bnbUsdPrice: result.bnbUsdPrice,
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
  rpcUrl: string;
  blockNumber: number;
  bnbUsdPrice: number;
  isContract: boolean;
  txCount: number;
  nativeBalanceFormatted: string;
  nativeUsdValue: number;
  tokens: TokenExposureRow[];
  totalVisibleUsd: number;
  exposureScore: number;
  exposureGrade: "Critical" | "High" | "Moderate" | "Low";
  findings: ExposureFinding[];
  scannedAt: string;
}

export async function auditBnbWallet(rawAddress: string): Promise<WalletXRayReport> {
  const trimmed = rawAddress.trim();
  if (!isAddress(trimmed)) {
    throw new Error("Enter a valid 0x BNB Smart Chain Mainnet address.");
  }
  const address = trimmed as Address;

  const [bal, meta] = await Promise.all([
    fetchLiveMainnetBalances(address),
    withMainnetClient(async (client) => {
      const [txCount, code] = await Promise.all([
        client.getTransactionCount({ address }),
        client.getCode({ address }),
      ]);
      return {
        txCount,
        isContract: Boolean(code && code !== "0x" && code.length > 2),
      };
    }),
  ]);

  const tokenValues = [bal.usdt, bal.usdc, bal.wbnb, bal.fdusd];
  const tokens: TokenExposureRow[] = BSC_MAINNET_TOKENS.map((t, idx) => {
    const val = tokenValues[idx] ?? 0;
    const usd = t.isStable ? val : val * bal.bnbUsdPrice;
    return {
      symbol: t.symbol,
      name: t.name,
      balanceFormatted:
        val >= 1000
          ? val.toLocaleString("en-US", { maximumFractionDigits: 2 })
          : val.toFixed(val > 0 && val < 0.01 ? 5 : 2),
      usdValue: usd,
      address: t.address,
    };
  });

  const stableUsd = bal.usdt + bal.usdc + bal.fdusd;
  const nativeUsd = bal.bnb * bal.bnbUsdPrice;

  let score = 20;
  if (meta.result.txCount > 0) {
    score += Math.min(32, Math.round(Math.log10(meta.result.txCount + 1) * 14));
  }
  if (bal.totalUsd > 1) {
    score += Math.min(28, Math.round(Math.log10(bal.totalUsd + 1) * 6.5));
  }
  if (stableUsd > 0.5) score += 12;
  if (tokens.filter((t) => t.usdValue > 0).length >= 2) score += 8;
  score = Math.min(99, Math.max(18, score));

  const exposureGrade: WalletXRayReport["exposureGrade"] =
    score >= 80
      ? "Critical"
      : score >= 60
        ? "High"
        : score >= 38
          ? "Moderate"
          : "Low";

  const findings: ExposureFinding[] = [
    {
      id: "balance",
      title: "Full net worth is visible to every recipient",
      severity: bal.totalUsd > 100 ? "high" : "medium",
      publicView: `Anyone you pay on BSC Mainnet can immediately read \$${bal.totalUsd.toLocaleString("en-US", { maximumFractionDigits: 2 })} across BNB and BEP-20 tokens.`,
      shieldedView:
        "GioPay isolates payments behind one-time stealth claim vaults and AnomaPay 135-byte Pay Addresses.",
    },
    {
      id: "history",
      title: `${meta.result.txCount.toLocaleString()} public transactions form a traceable graph`,
      severity:
        meta.result.txCount >= 10
          ? "high"
          : meta.result.txCount > 0
            ? "medium"
            : "low",
      publicView:
        meta.result.txCount > 0
          ? "Counterparties, payment timings, swaps, and wallet clusters remain permanently indexed on BscScan."
          : "Even a fresh wallet becomes linked the moment it sends or receives directly on BSC Mainnet.",
      shieldedView:
        "Claiming via an ephemeral GioPay envelope or AnomaPay shielded resource decouples your main wallet from the sender.",
    },
    {
      id: "stables",
      title: "Stablecoin transfers reveal exact cash flow",
      severity: stableUsd > 0 ? "high" : "medium",
      publicView:
        stableUsd > 0
          ? `\$${stableUsd.toLocaleString("en-US", { maximumFractionDigits: 2 })} in public USDT/USDC/FDUSD exposes spending power on BscScan.`
          : "Paying friends or freelancers directly from a main wallet exposes every future deposit and balance.",
      shieldedView:
        "Send real USDT, USDC, or BNB via encrypted WhatsApp/Telegram envelopes so recipients claim cleanly into any fresh address.",
    },
    {
      id: "receive",
      title: "Public receive links expose treasury and donors",
      severity: "medium",
      publicView:
        "Sharing a main 0x address in group chats lets everyone watch every incoming payment.",
      shieldedView:
        "GioPay Request/Tip links route to your isolated Passkey Vault stealth address + 135-byte AnomaPay Pay Address.",
    },
  ];

  return {
    address,
    rpcUrl: bal.rpcUrl,
    blockNumber: bal.blockNumber,
    bnbUsdPrice: bal.bnbUsdPrice,
    isContract: meta.result.isContract,
    txCount: meta.result.txCount,
    nativeBalanceFormatted: bal.bnb.toFixed(bal.bnb > 0 && bal.bnb < 0.001 ? 6 : 4),
    nativeUsdValue: nativeUsd,
    tokens,
    totalVisibleUsd: bal.totalUsd,
    exposureScore: score,
    exposureGrade,
    findings,
    scannedAt: new Date().toISOString(),
  };
}

interface Eip1193Provider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
}

function getInjectedEthereum(): Eip1193Provider {
  if (typeof window === "undefined") {
    throw new Error("Browser wallet is only available in the browser.");
  }
  const eth = (window as unknown as { ethereum?: Eip1193Provider }).ethereum;
  if (!eth) {
    throw new Error(
      "No Web3 wallet detected. Open in MetaMask, Rabby, OKX Wallet, or a wallet browser."
    );
  }
  return eth;
}

export async function ensureBscMainnetChain(eth: Eip1193Provider): Promise<void> {
  const currentChain = (await eth.request({ method: "eth_chainId" })) as string;
  if (currentChain?.toLowerCase() === BSC_CHAIN_ID_HEX) return;
  try {
    await eth.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: BSC_CHAIN_ID_HEX }],
    });
  } catch (err: unknown) {
    const code = (err as { code?: number })?.code;
    if (code === 4902) {
      await eth.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: BSC_CHAIN_ID_HEX,
            chainName: "BNB Smart Chain",
            nativeCurrency: { name: "BNB", symbol: "BNB", decimals: 18 },
            rpcUrls: ["https://bsc-dataseed.bnbchain.org"],
            blockExplorerUrls: ["https://bscscan.com"],
          },
        ],
      });
    } else {
      throw new Error("Please switch your wallet to BNB Smart Chain Mainnet (Chain ID 56).");
    }
  }
}

export async function connectMainnetWallet(): Promise<Address> {
  const eth = getInjectedEthereum();
  const accounts = (await eth.request({
    method: "eth_requestAccounts",
  })) as string[];
  if (!accounts || !accounts[0] || !isAddress(accounts[0])) {
    throw new Error("Wallet did not return a valid BNB Smart Chain address.");
  }
  await ensureBscMainnetChain(eth);
  return accounts[0] as Address;
}

export function getTokenContractAddress(
  symbol: "USDT" | "USDC" | "WBNB"
): Address {
  const found = BSC_MAINNET_TOKENS.find((t) => t.symbol === symbol);
  if (!found) throw new Error(`Unsupported token: ${symbol}`);
  return found.address;
}

/**
 * Sends REAL BNB or BEP-20 (USDT/USDC/WBNB) on BNB Smart Chain Mainnet (56)
 * using the user's connected browser wallet (MetaMask / Rabby / OKX).
 */
export async function sendFromConnectedWalletMainnet(params: {
  from: Address;
  to: Address;
  amount: string;
  token: MainnetTokenSymbol;
}): Promise<Hex> {
  const eth = getInjectedEthereum();
  await ensureBscMainnetChain(eth);

  const walletClient = createWalletClient({
    account: params.from,
    chain: bsc,
    transport: custom(eth),
  });

  const valueWei = parseUnits(params.amount, 18);
  let hash: Hex;

  if (params.token === "BNB") {
    hash = await walletClient.sendTransaction({
      account: params.from,
      to: params.to,
      value: valueWei,
    });
  } else {
    const tokenAddr = getTokenContractAddress(params.token);
    const data = encodeFunctionData({
      abi: ERC20_ABI,
      functionName: "transfer",
      args: [params.to, valueWei],
    });
    hash = await walletClient.sendTransaction({
      account: params.from,
      to: tokenAddr,
      data,
    });
  }

  await withMainnetClient((client) =>
    client.waitForTransactionReceipt({ hash, timeout: 60_000 })
  );
  return hash;
}

/**
 * Sends REAL BNB or BEP-20 (USDT/USDC/WBNB) on BNB Smart Chain Mainnet (56)
 * directly from a local secp256k1 private key (Passkey Vault OR decrypted Gift Envelope).
 */
export async function sendFromLocalKeyMainnet(params: {
  privateKeyHex: Hex;
  to: Address;
  amount?: string; // If omitted on BNB, sweeps entire balance minus exact live gas!
  token: MainnetTokenSymbol;
  sweepAll?: boolean;
}): Promise<{ hash: Hex; sentFormatted: string }> {
  const account = privateKeyToAccount(params.privateKeyHex);
  const { result } = await withMainnetClient(async (publicClient) => {
    const gasPrice = await publicClient.getGasPrice();
    const walletClient = createWalletClient({
      account,
      chain: bsc,
      transport: http(MAINNET_RPCS[0], { timeout: 15_000 }),
    });

    if (params.token === "BNB") {
      const balance = await publicClient.getBalance({ address: account.address });
      const gasLimit = 21_000n;
      const gasCost = gasLimit * ((gasPrice * 115n) / 100n); // 15% safety buffer
      const sendVal = params.sweepAll
        ? balance - gasCost
        : parseUnits(params.amount || "0", 18);

      if (sendVal <= 0n) {
        throw new Error(
          `Insufficient BNB to cover gas (${formatUnits(gasCost, 18)} BNB required).`
        );
      }
      if (sendVal + gasCost > balance) {
        throw new Error(
          `Insufficient BNB balance (${formatUnits(balance, 18)} BNB available).`
        );
      }

      const hash = await walletClient.sendTransaction({
        account,
        to: params.to,
        value: sendVal,
        gas: gasLimit,
        gasPrice,
      });
      await publicClient.waitForTransactionReceipt({ hash, timeout: 60_000 });
      return { hash, sentFormatted: formatUnits(sendVal, 18) };
    }

    // BEP-20 transfer / sweep
    const tokenAddr = getTokenContractAddress(params.token);
    const tokenBal = await publicClient.readContract({
      address: tokenAddr,
      abi: ERC20_ABI,
      functionName: "balanceOf",
      args: [account.address],
    });
    const sendVal = params.sweepAll
      ? tokenBal
      : parseUnits(params.amount || "0", 18);

    if (sendVal <= 0n) {
      throw new Error(`No ${params.token} balance available to send.`);
    }
    if (sendVal > tokenBal) {
      throw new Error(
        `Insufficient ${params.token} (${formatUnits(tokenBal, 18)} available).`
      );
    }

    const data = encodeFunctionData({
      abi: ERC20_ABI,
      functionName: "transfer",
      args: [params.to, sendVal],
    });
    const estimatedGas = await publicClient.estimateGas({
      account: account.address,
      to: tokenAddr,
      data,
    });
    const gasLimit = (estimatedGas * 120n) / 100n;
    const bnbBal = await publicClient.getBalance({ address: account.address });
    if (bnbBal < gasLimit * gasPrice) {
      throw new Error(
        `This address needs ~${formatUnits(gasLimit * gasPrice, 18)} BNB for BSC Mainnet gas to move ${params.token}.`
      );
    }

    const hash = await walletClient.sendTransaction({
      account,
      to: tokenAddr,
      data,
      gas: gasLimit,
      gasPrice,
    });
    await publicClient.waitForTransactionReceipt({ hash, timeout: 60_000 });
    return { hash, sentFormatted: formatUnits(sendVal, 18) };
  });

  return result;
}
