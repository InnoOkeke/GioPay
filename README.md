# GioPay

**Private money on BNB Smart Chain Mainnet, as simple as Apple Cash — powered by the official AnomaPay Rust-WASM SDK.**

- **Live Production App:** https://giopay.vercel.app
- **Repository:** https://github.com/InnoOkeke/GioPay
- **Hackathon:** BNB Chain Privacy Hackathon — **AnomaPay Track ("Onchain Privacy Made Easy")**

---

## Overview

Every normal on-chain payment exposes your full wallet balance, counterparties, and transaction history on BscScan. **GioPay** makes private BNB Chain payments effortless for everyday users — combining Apple Wallet simplicity (adaptive Light, Dark, and System appearance) with the official **AnomaPay Rust-WASM SDK (`@anomaorg/anoma-app-sdk@2.0.1`)**, **1-tap WhatsApp and Telegram sharing**, and native **Telegram Mini App** support.

There are **zero pre-seeded balances, zero hardcoded prices, and zero simulated figures** anywhere in the app. Every balance, USD conversion, address audit, gift envelope, group split, and claim runs **live on BNB Smart Chain Mainnet (Chain ID `56`)**.

---

## How Users Start (One Clear Choice)

When opening GioPay, users pick one simple path — and can switch anytime from the top-right account pill:

1. **Continue with Passkey (No Wallet Needed):** Sign in with Face ID, Touch ID, or Windows Hello (or instant local vault). GioPay derives your self-custodial 4-key AnomaPay keyring, 135-byte CRC32 Pay Address, and isolated BSC Mainnet address automatically starting at exact on-chain `$0.00`. Includes a revealable self-custodial backup key for Rabby / MetaMask recovery.
2. **Connect Existing Wallet (MetaMask · Rabby · OKX):** Connect in one tap, auto-switch to BNB Smart Chain Mainnet (`Chain ID 56`), and spend directly from your existing `BNB`, `USDT`, or `USDC`.

---

## Three Clean Screens

| Tab | What It Does |
| :--- | :--- |
| **Wallet** | Your single Apple Cash card showing live BSC Mainnet balances priced via Chainlink, plus three big actions — **Send / Gift** (WhatsApp/Telegram encrypted claim link or direct `0x` send), **Split Bill** (individual mainnet claim links for 2–6 friends), and **Request** (private QR code + shareable link) — plus **Add Funds / QR**, a collapsible **Security & Keys** drawer, and confirmed **BscScan Activity**. |
| **Chat Pay** | Plain-English privacy concierge parsed **100% locally in your browser** (zero prompts sent to external AI servers). Type requests like *"Create a 0.002 BNB gift envelope for WhatsApp"* or *"Split 0.004 BNB across 2 friends"* to open an inline Apple Cash confirm sheet that executes live on BSC Mainnet. |
| **X-Ray** | Connect your wallet or paste any `0x` BSC Mainnet address to read live native `BNB` and BEP-20 (`USDT`, `USDC`, `WBNB`, `FDUSD`) balances, transaction count, and a `0–100` **Public Exposure Score** comparing what strangers see on BscScan vs. how GioPay isolates your funds. |

---

## Real Mainnet & Cryptography Architecture

| Layer | Implementation | Network / Verification |
| :--- | :--- | :--- |
| **AnomaPay Rust-WASM SDK** | `@anomaorg/anoma-app-sdk@2.0.1` + `@anomaorg/arm-bindings@2.0.0` (`536 KB` WASM) | Client-side browser execution (`initSdk`) |
| **4-Key Hierarchy & Pay Addresses** | WebAuthn Passkey PRF (`createUserKeyringFromPasskey`), 135-byte Base64URL + CRC32 (`encodePayAddress` / `decodePayAddress`) | Verified `Authority (33B)`, `Discovery (33B)`, `Encryption (33B)`, `Nullifier Commitment (32B)` |
| **ARM Commitments & Sealing** | `TransferLogic`, `ActionTree`, `authorizeActions`, and `aesEncrypt` / `aesDecrypt` | Real client-side proofs & AES-256-GCM link sealing |
| **On-Chain Stealth Claim Envelopes** | Fresh ephemeral BSC Mainnet stealth address funded on-chain (`+0.00018 BNB` gas stipend on BEP-20 USDT/USDC links so recipients claim with `0 BNB`), swept on-chain to any chosen destination | Confirmed **BSC Mainnet (`56`)** BscScan TX hashes |
| **Live Oracle Pricing** | Chainlink `BNB/USD` Aggregator (`0x0567F2323251f0Aab15c8dFb1967E4e8A7D42aeE`) | Live on-chain reads via `viem` |
| **AnomaPay Protocol Adapter** | `0xFC44b66a39fe6923Ad8d3c93bFeC369728862B68` | Live bytecode & block verification on BSC Mainnet + handoff to `anomapay.app` |

> **Honest Note on Heliax Hosted Prover:** Per AnomaPay documentation (`docs.anoma.net/build-simple-app`), Heliax's hosted Risc0 proving relayer requires private partner credentials. GioPay runs all client-side AnomaPay Rust-WASM cryptography locally, settles real `BNB`, `USDT`, and `USDC` gift/split/request flows directly on BNB Smart Chain Mainnet via ephemeral stealth envelopes, and links straight to `anomapay.app` for full shielded pool swaps.

---

## WhatsApp Sharing & Telegram Mini App

- **WhatsApp & Telegram 1-Tap Share:** Every funded Gift Link, Split Share, and Request Link includes direct `wa.me` and `t.me/share/url` buttons. Opening `/?claim=...` decrypts the envelope locally in WebAssembly, reads its live BSC Mainnet balance, and lets the recipient sweep funds on-chain (or lets the sender reclaim test funds anytime).
- **Telegram Mini App Ready:** Loads `telegram-web-app.js`, auto-expands inside Telegram (`WebApp.ready()` + `WebApp.expand()`), syncs adaptive Light/Dark appearance with Telegram's color scheme, and triggers native haptic feedback. Point any `@BotFather` Menu Button / Web App URL directly to `https://giopay.vercel.app`.

---

## Project Structure

```text
giopay/
├── public/
│   ├── favicon.svg              # Monochrome GioPay shield mark
│   └── manifest.json            # PWA / mobile web manifest
├── src/
│   ├── app/
│   │   ├── globals.css          # Adaptive Light/Dark Apple Wallet design tokens
│   │   ├── layout.tsx           # Metadata, zero-flash theme script, Telegram SDK
│   │   └── page.tsx             # Entry route
│   ├── components/
│   │   ├── GioPayApp.tsx        # 3-tab Apple Wallet shell & account state
│   │   ├── WalletHome.tsx       # Passkey vs Wallet onboarding + Apple Cash home
│   │   ├── ChatPayTab.tsx       # Local plain-English privacy concierge
│   │   ├── XRayTab.tsx          # Live BSC Mainnet wallet exposure scanner
│   │   ├── ClaimAndPayModal.tsx # Real mainnet claim sweep & payment sheet
│   │   ├── QrCodeBox.tsx        # Client-side SVG QR generator
│   │   └── GioPayLogo.tsx       # Adaptive monochrome vector logo
│   └── lib/
│       ├── anomaEngine.ts       # @anomaorg/anoma-app-sdk WASM + stealth envelopes
│       ├── bsc.ts               # BSC Mainnet RPC, Chainlink oracle, viem signing
│       ├── chatParser.ts        # Local natural-language intent parser
│       └── shareLinks.ts        # Claim/pay link codecs + WhatsApp/Telegram helpers
└── next.config.ts               # Async WebAssembly & .wasm asset/resource config
```

---

## Local Development

**Requirements:** Node.js `>= 22`

```bash
npm install
npm run dev
```

Open `http://localhost:3001`.

### Typecheck & Production Build

```bash
npm run typecheck
npm run build
```

---

## License

Apache-2.0
