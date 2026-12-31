# GioPay

**Private money on BNB Chain, as simple as Apple Cash — powered by the official AnomaPay Rust-WASM SDK.**

Built for the **BNB Chain Privacy Hackathon — AnomaPay Track ("Onchain Privacy Made Easy")**.

## What GioPay Does

GioPay combines four everyday privacy experiences into one Apple Wallet–inspired consumer app that runs natively in **any browser** and as a **Telegram Mini App**, with **1-tap WhatsApp & Telegram sharing**:

1. **X-Ray (Live BNB Wallet Exposure Audit):** Paste or connect any BNB Smart Chain wallet (`BSC Mainnet` or `Testnet`) to query live balances (`BNB`, `USDT`, `USDC`, `WBNB`, `FDUSD`) and transaction history directly from BNB Chain RPC, producing a transparent `0–100` Public Exposure Score and side-by-side comparison of what BscScan reveals vs. what AnomaPay shields.
2. **Pay (Apple Cash Sheet — Send/Gift, Split Bill, Request/Tip):**
   - **Send & Gift Envelopes:** Send directly to any 135-byte CRC32-verified Anoma Pay Address, or seal an AES-256-GCM encrypted gift link (`?claim=...`) ready for WhatsApp and Telegram. Recipients claim into their own shielded vault without exposing their main BNB wallet.
   - **Group Split (Private Splitwise):** Split any stablecoin bill across 2–6 friends inside a single atomic multi-receiver ARM `ActionTree` and generate private claim links for each participant.
   - **Request / Creator Tip Links:** Generate a shareable payment link (`?pay=...`) and scannable QR code backed by your verified 135-byte Anoma Pay Address.
3. **Chat Pay (Local Plain-English Privacy Concierge):** Type natural English commands (*"Split \$120 USDT across 4 friends for dinner on WhatsApp"*, *"Create a \$25 USDC gift envelope for Telegram"*, *"Shield 50 USDC"*, *"Audit 0x..."*) parsed 100% locally in the browser with zero prompt data sent to external servers, rendering tactile Apple Pay–style confirm sheets.
4. **Vault (Passkey 4-Key AnomaPay Shielded Wallet):** WebAuthn Passkey PRF (FaceID / TouchID / Windows Hello) or instant local derivation of AnomaPay's 4-key hierarchy (`Authority`, `Discovery`, `Encryption`, `Nullifier`) via `@anomaorg/anoma-app-sdk@2.0.1`, live 135-byte Pay Address key inspector, Shield (Mint) / Unshield (Burn) ARM proof generation, and verified BSC Protocol Adapter status.

## Architecture & Honest Scope

| Layer | Implementation | Status |
| :--- | :--- | :--- |
| **Client-Side Cryptography** | `@anomaorg/anoma-app-sdk@2.0.1` + `@anomaorg/arm-bindings@2.0.0` (536 KB Rust-WASM) | **100% Live in Browser** |
| **Keyring & Pay Addresses** | WebAuthn Passkey PRF (`createUserKeyringFromPasskey`), 135B Base64URL + CRC32 (`encodePayAddress` / `decodePayAddress`) | **100% Live** |
| **ARM Resource Intents** | `TransferLogic`, `TransferBuilder`, `ActionTree`, `authorizeActions`, `NullifierKey`, `aesEncrypt` / `aesDecrypt` | **100% Live** |
| **BNB Chain X-Ray & Contract Check** | Live `viem` RPC reads on BSC Mainnet (`56`) & Testnet (`97`), verifying AnomaPay Protocol Adapter `0xFC44b66a39fe6923Ad8d3c93bFeC369728862B68` | **100% Live** |
| **Heliax Risc0 Prover Relayer** | Official AnomaPay docs require partner credentials from Heliax (`docs.anoma.net/build-simple-app`). GioPay runs verifiable ARM execution locally by default and includes a **Heliax Prover Settings** drawer so judges with credentials can plug in a live backend URL, plus a 1-click handoff to `anomapay.app`. | **Plug-in Ready + Local ARM Sandbox** |

## Telegram Mini App + WhatsApp Integration

- **Telegram Mini App:** Loads `telegram-web-app.js`, auto-expands inside Telegram (`WebApp.ready()` + `WebApp.expand()`), syncs GioPay's adaptive Light/Dark theme to Telegram's color scheme, and triggers native Telegram HapticFeedback. Point any `@BotFather` Web App button directly to your deployed GioPay HTTPS URL.
- **WhatsApp & Telegram Sharing:** Every Gift Envelope, Group Split share, and Request/Tip link includes 1-tap `wa.me` and `t.me/share/url` share buttons.

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3001`.

## Build & Typecheck

```bash
npm run typecheck
npm run build
```

## License

Apache-2.0
