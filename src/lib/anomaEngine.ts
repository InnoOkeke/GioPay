import {
  ActionTree,
  LEGACY_TRANSFER_LOGIC_REF,
  TransferBuilder,
  TransferLogic,
  aesDecrypt,
  aesEncrypt,
  authorizeActions,
  createUserKeyring,
  createUserKeyringFromIkm,
  createUserKeyringFromPasskey,
  decodePayAddress,
  fromUserKeyringJson,
  getPayAddressFromKeyring,
  getUserPublicKeysFromKeyring,
  initSdk,
  isValidPayAddress,
  toUserKeyringJson,
  type UserKeyring,
  type UserKeyringJson,
} from "@anomaorg/anoma-app-sdk";
import { bytesToHex, hexToBytes, parseUnits, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import {
  ANOMA_BSC_PROTOCOL_ADAPTER,
  getTokenContractAddress,
  sendFromConnectedWalletMainnet,
  sendFromLocalKeyMainnet,
  type MainnetTokenSymbol,
} from "./bsc";

const KEYRING_STORAGE_KEY = "giopay:anoma-keyring:v2";
const PROVER_SETTINGS_KEY = "giopay:prover-settings:v1";
const HISTORY_STORAGE_KEY = "giopay:mainnet-history:v2";

// Small gas stipend funded alongside BEP-20 stealth envelopes so recipients can claim with 0 BNB!
export const BEP20_CLAIM_GAS_STIPEND_BNB = "0.00018";

export type KeyringOrigin = "passkey-prf" | "passkey-derived" | "local-vault";

export interface VaultSession {
  keyring: UserKeyring;
  payAddress: string; // Real 135-byte Base64URL Anoma Pay Address
  stealthEvmAddress: Address; // Real BSC Mainnet address derived from authorityKeyPair
  stealthPrivateKeyHex: Hex; // Self-custodial secp256k1 private key (exportable by user!)
  origin: KeyringOrigin;
  label: string;
  createdAt: string;
}

export interface DecodedPayAddressDetails {
  valid: boolean;
  byteLength: number;
  authorityPublicKeyHex: string;
  discoveryPublicKeyHex: string;
  encryptionPublicKeyHex: string;
  nullifierKeyCommitmentHex: string;
}

export interface HeliaxProverSettings {
  backendUrl: string;
  apiKey: string;
}

export interface MainnetTxRecord {
  id: string;
  kind: "gift" | "split" | "send" | "claim" | "deposit" | "withdraw";
  amount: string;
  token: MainnetTokenSymbol;
  txHash: Hex;
  gasStipendTxHash?: Hex;
  targetAddress: Address;
  memo: string;
  actionTreeRootHex?: string;
  authorizationSigHex?: string;
  createdAt: string;
}

let sdkInitPromise: Promise<void> | null = null;
let sdkInitialized = false;
let transferBuilderCache: TransferBuilder | null = null;

export async function ensureAnomaSdk(): Promise<void> {
  if (sdkInitialized) return;
  if (!sdkInitPromise) {
    sdkInitPromise = initSdk()
      .then(() => {
        sdkInitialized = true;
      })
      .catch((err) => {
        sdkInitPromise = null;
        throw err;
      });
  }
  return sdkInitPromise;
}

async function getTransferBuilder(): Promise<TransferBuilder> {
  await ensureAnomaSdk();
  if (!transferBuilderCache) {
    const cleanHex = LEGACY_TRANSFER_LOGIC_REF.replace(/^0x/i, "");
    const logic = await TransferLogic.init(cleanHex);
    transferBuilderCache = new TransferBuilder(logic);
  }
  return transferBuilderCache;
}

function buildVaultSession(
  keyring: UserKeyring,
  origin: KeyringOrigin,
  label: string,
  createdAt = new Date().toISOString()
): VaultSession {
  const payAddress = getPayAddressFromKeyring(keyring);
  const stealthPrivateKeyHex = bytesToHex(keyring.authorityKeyPair.privateKey);
  const account = privateKeyToAccount(stealthPrivateKeyHex);
  return {
    keyring,
    payAddress,
    stealthEvmAddress: account.address,
    stealthPrivateKeyHex,
    origin,
    label,
    createdAt,
  };
}

function persistVaultSession(session: VaultSession): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(
    KEYRING_STORAGE_KEY,
    JSON.stringify({
      keyringJson: toUserKeyringJson(session.keyring),
      origin: session.origin,
      label: session.label,
      createdAt: session.createdAt,
    })
  );
}

export async function restoreSavedVaultSession(): Promise<VaultSession | null> {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(KEYRING_STORAGE_KEY);
  if (!raw) return null;
  try {
    await ensureAnomaSdk();
    const parsed = JSON.parse(raw) as {
      keyringJson: UserKeyringJson;
      origin: KeyringOrigin;
      label: string;
      createdAt: string;
    };
    const keyring = fromUserKeyringJson(parsed.keyringJson);
    return buildVaultSession(keyring, parsed.origin, parsed.label, parsed.createdAt);
  } catch {
    return null;
  }
}

export function clearSavedVaultSession(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(KEYRING_STORAGE_KEY);
}

export async function createInstantAnomaVault(
  label = "GioPay Mainnet Vault"
): Promise<VaultSession> {
  await ensureAnomaSdk();
  const keyring = createUserKeyring();
  const session = buildVaultSession(keyring, "local-vault", label);
  persistVaultSession(session);
  return session;
}

export async function createPasskeyAnomaVault(
  displayName = "GioPay Mainnet Vault"
): Promise<VaultSession> {
  await ensureAnomaSdk();

  if (
    typeof window === "undefined" ||
    !window.PublicKeyCredential ||
    !navigator.credentials
  ) {
    return createInstantAnomaVault(displayName);
  }

  const saltText = "giopay:anoma-pay:bsc-mainnet:v1";
  const saltBytes = new TextEncoder().encode(saltText);
  const userId = crypto.getRandomValues(new Uint8Array(16));
  const challenge = crypto.getRandomValues(new Uint8Array(32));

  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { name: "GioPay (BSC Mainnet)" },
      user: {
        id: userId,
        name: displayName.toLowerCase().replace(/\s+/g, ".") + "@giopay.app",
        displayName,
      },
      pubKeyCredParams: [
        { alg: -7, type: "public-key" },
        { alg: -257, type: "public-key" },
      ],
      authenticatorSelection: {
        userVerification: "preferred",
        residentKey: "preferred",
      },
      extensions: {
        prf: { eval: { first: saltBytes } },
      } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error("Passkey prompt was cancelled.");
  }

  const extResults = credential.getClientExtensionResults() as {
    prf?: { results?: { first?: ArrayBuffer | ArrayBufferView } };
  };

  let keyring: UserKeyring;
  let origin: KeyringOrigin;

  if (extResults?.prf?.results?.first) {
    keyring = createUserKeyringFromPasskey(credential, saltText);
    origin = "passkey-prf";
  } else {
    const rawIdCopy = new Uint8Array(credential.rawId);
    const digest = await crypto.subtle.digest("SHA-256", rawIdCopy);
    keyring = createUserKeyringFromIkm(new Uint8Array(digest), saltText);
    origin = "passkey-derived";
  }

  const session = buildVaultSession(keyring, origin, displayName);
  persistVaultSession(session);
  return session;
}

export async function inspectAnomaPayAddress(
  payAddress: string
): Promise<DecodedPayAddressDetails | null> {
  await ensureAnomaSdk();
  const trimmed = payAddress.trim();
  if (!isValidPayAddress(trimmed)) return null;
  const decoded = decodePayAddress(trimmed);
  return {
    valid: true,
    byteLength: 135,
    authorityPublicKeyHex: bytesToHex(decoded.authorityPublicKey),
    discoveryPublicKeyHex: bytesToHex(decoded.discoveryPublicKey),
    encryptionPublicKeyHex: bytesToHex(decoded.encryptionPublicKey),
    nullifierKeyCommitmentHex: bytesToHex(decoded.nullifierKeyCommitment),
  };
}

export function loadMainnetHistory(): MainnetTxRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as MainnetTxRecord[];
  } catch {
    return [];
  }
}

export function saveMainnetHistory(records: MainnetTxRecord[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(records.slice(0, 40)));
}

export function loadProverSettings(): HeliaxProverSettings {
  if (typeof window === "undefined") return { backendUrl: "", apiKey: "" };
  try {
    const raw = localStorage.getItem(PROVER_SETTINGS_KEY);
    if (!raw) return { backendUrl: "", apiKey: "" };
    const p = JSON.parse(raw) as Partial<HeliaxProverSettings>;
    return { backendUrl: p.backendUrl || "", apiKey: p.apiKey || "" };
  } catch {
    return { backendUrl: "", apiKey: "" };
  }
}

export function saveProverSettings(settings: HeliaxProverSettings): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(PROVER_SETTINGS_KEY, JSON.stringify(settings));
}

function digestToHex(digest: { toHex: () => string }): string {
  const hex = digest.toHex();
  return hex.startsWith("0x") ? hex : `0x${hex}`;
}

/**
 * Generates real ARM ActionTree + secp256k1 AuthoritySignature using @anomaorg/anoma-app-sdk
 * for any mainnet payment or multi-recipient split.
 */
async function buildArmCommitmentProof(params: {
  session: VaultSession;
  token: MainnetTokenSymbol;
  amounts: string[];
}): Promise<{ actionTreeRootHex: string; authorizationSigHex: string }> {
  const builder = await getTransferBuilder();
  const tokenAddr =
    params.token === "BNB"
      ? getTokenContractAddress("WBNB")
      : getTokenContractAddress(params.token);

  const createdResources = params.amounts.map((amt) =>
    builder.client.createTransferResource({
      forwarderAddress: ANOMA_BSC_PROTOCOL_ADAPTER,
      quantity: parseUnits(amt, 18),
      receiverPublicKeys: getUserPublicKeysFromKeyring(createUserKeyring()),
      token: tokenAddr,
    })
  );

  const actionTree = new ActionTree(createdResources.map((r) => r.commitment()));
  const root = actionTree.root();
  const authSig = authorizeActions(
    [root],
    params.session.keyring.authorityKeyPair.privateKey
  );

  return {
    actionTreeRootHex: digestToHex(root),
    authorizationSigHex: bytesToHex(authSig.toBytes()),
  };
}

export interface FundedMainnetEnvelope {
  slotIndex: number;
  totalSlots: number;
  label: string;
  amount: string;
  token: MainnetTokenSymbol;
  stealthAddress: Address;
  fundingTxHash: Hex;
  gasStipendTxHash?: Hex;
  ciphertext: string; // Real @anomaorg/anoma-app-sdk aesEncrypt of the ephemeral private key!
  linkSecretHex: Hex;
  actionTreeRootHex: string;
}

/**
 * Funds 1 or more REAL ephemeral BSC Mainnet stealth envelopes from either:
 * - Connected Browser Wallet (MetaMask / Rabby / OKX), OR
 * - GioPay Passkey Vault (signing locally with the vault's BSC key).
 *
 * Every envelope is backed by REAL confirmed mainnet BNB / USDT / USDC on BSC Mainnet (56)!
 */
export async function createFundedMainnetEnvelopes(params: {
  session: VaultSession;
  fundingSource: "connected" | "vault";
  connectedAddress?: Address;
  token: MainnetTokenSymbol;
  recipients: Array<{ label: string; amount: string }>;
  memo: string;
  onProgress?: (status: string) => void;
}): Promise<{
  envelopes: FundedMainnetEnvelope[];
  records: MainnetTxRecord[];
  actionTreeRootHex: string;
  authorizationSigHex: string;
}> {
  if (params.fundingSource === "connected" && !params.connectedAddress) {
    throw new Error("Connect your BNB Smart Chain wallet first.");
  }

  params.onProgress?.("Building AnomaPay ARM commitment proof in WebAssembly...");
  const { actionTreeRootHex, authorizationSigHex } = await buildArmCommitmentProof({
    session: params.session,
    token: params.token,
    amounts: params.recipients.map((r) => r.amount),
  });

  const envelopes: FundedMainnetEnvelope[] = [];
  const records: MainnetTxRecord[] = [];

  for (let i = 0; i < params.recipients.length; i++) {
    const rec = params.recipients[i];
    const slotNum = i + 1;

    // 1. Fresh ephemeral BSC Mainnet stealth keypair for this recipient
    const ephemeralPrivateKey = generatePrivateKey();
    const ephemeralAccount = privateKeyToAccount(ephemeralPrivateKey);

    params.onProgress?.(
      params.recipients.length > 1
        ? `Confirm funding share ${slotNum}/${params.recipients.length} (${rec.amount} ${params.token}) on BSC Mainnet...`
        : `Confirm funding ${rec.amount} ${params.token} on BSC Mainnet...`
    );

    // 2. Fund real mainnet tokens to the fresh stealth address
    let fundingTxHash: Hex;
    let gasStipendTxHash: Hex | undefined;

    if (params.fundingSource === "connected" && params.connectedAddress) {
      fundingTxHash = await sendFromConnectedWalletMainnet({
        from: params.connectedAddress,
        to: ephemeralAccount.address,
        amount: rec.amount,
        token: params.token,
      });

      // If sending BEP-20 (USDT/USDC/WBNB), attach a tiny BNB gas stipend so recipient claims with 0 BNB!
      if (params.token !== "BNB") {
        params.onProgress?.(
          `Confirm tiny ${BEP20_CLAIM_GAS_STIPEND_BNB} BNB gas stipend so recipient claims gas-free...`
        );
        gasStipendTxHash = await sendFromConnectedWalletMainnet({
          from: params.connectedAddress,
          to: ephemeralAccount.address,
          amount: BEP20_CLAIM_GAS_STIPEND_BNB,
          token: "BNB",
        });
      }
    } else {
      const sent = await sendFromLocalKeyMainnet({
        privateKeyHex: params.session.stealthPrivateKeyHex,
        to: ephemeralAccount.address,
        amount: rec.amount,
        token: params.token,
      });
      fundingTxHash = sent.hash;

      if (params.token !== "BNB") {
        const stipend = await sendFromLocalKeyMainnet({
          privateKeyHex: params.session.stealthPrivateKeyHex,
          to: ephemeralAccount.address,
          amount: BEP20_CLAIM_GAS_STIPEND_BNB,
          token: "BNB",
        });
        gasStipendTxHash = stipend.hash;
      }
    }

    // 3. Encrypt the ephemeral stealth private key + metadata using real @anomaorg/anoma-app-sdk aesEncrypt
    const linkSecret = crypto.getRandomValues(new Uint8Array(32));
    const plaintext = JSON.stringify({
      ephemeralPrivateKey,
      stealthAddress: ephemeralAccount.address,
      amount: rec.amount,
      token: params.token,
      memo: params.memo,
      slotIndex: slotNum,
      totalSlots: params.recipients.length,
      fundingTxHash,
      actionTreeRootHex,
    });
    const ciphertext = await aesEncrypt(linkSecret, plaintext);

    envelopes.push({
      slotIndex: slotNum,
      totalSlots: params.recipients.length,
      label: rec.label,
      amount: rec.amount,
      token: params.token,
      stealthAddress: ephemeralAccount.address,
      fundingTxHash,
      gasStipendTxHash,
      ciphertext,
      linkSecretHex: bytesToHex(linkSecret),
      actionTreeRootHex,
    });

    records.push({
      id: `tx_${Date.now().toString(36)}_${slotNum}`,
      kind: params.recipients.length > 1 ? "split" : "gift",
      amount: rec.amount,
      token: params.token,
      txHash: fundingTxHash,
      gasStipendTxHash,
      targetAddress: ephemeralAccount.address,
      memo: params.memo,
      actionTreeRootHex,
      authorizationSigHex,
      createdAt: new Date().toISOString(),
    });
  }

  return { envelopes, records, actionTreeRootHex, authorizationSigHex };
}

export interface DecryptedMainnetEnvelope {
  ephemeralPrivateKey: Hex;
  stealthAddress: Address;
  amount: string;
  token: MainnetTokenSymbol;
  memo: string;
  slotIndex: number;
  totalSlots: number;
  fundingTxHash: Hex;
  actionTreeRootHex: string;
}

export async function decryptMainnetEnvelope(
  ciphertext: string,
  linkSecretHex: Hex
): Promise<DecryptedMainnetEnvelope> {
  await ensureAnomaSdk();
  const rawBytes = hexToBytes(linkSecretHex);
  const keyBytes = new Uint8Array(new ArrayBuffer(rawBytes.length));
  keyBytes.set(rawBytes);
  const decrypted = await aesDecrypt(keyBytes, ciphertext);
  return JSON.parse(decrypted) as DecryptedMainnetEnvelope;
}

/**
 * Sweeps the REAL confirmed BSC Mainnet balance out of a decrypted Gift/Split stealth address
 * directly to the recipient's chosen destination address (returns real BscScan Mainnet TX hash!).
 */
export async function sweepClaimEnvelopeOnMainnet(params: {
  envelope: DecryptedMainnetEnvelope;
  destinationAddress: Address;
}): Promise<{ claimTxHash: Hex; claimedAmount: string }> {
  const { hash, sentFormatted } = await sendFromLocalKeyMainnet({
    privateKeyHex: params.envelope.ephemeralPrivateKey,
    to: params.destinationAddress,
    token: params.envelope.token,
    sweepAll: true,
  });
  return { claimTxHash: hash, claimedAmount: sentFormatted };
}
