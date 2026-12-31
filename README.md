# GioPay

**Private money on BNB Smart Chain Mainnet, as simple as Apple Cash — powered by the official AnomaPay Rust-WASM SDK.**

Live App: https://giopay.vercel.app

Built for the **BNB Chain Privacy Hackathon — AnomaPay Track ("Onchain Privacy Made Easy")**.

## Zero Demo Data — 100% Real BNB Smart Chain Mainnet

Every balance, USD conversion, address check, gift envelope, group split, and claim in GioPay runs **live on BNB Smart Chain Mainnet (Chain ID 56)** with **zero hardcoded balances or simulated figures**:

- **Live Chainlink Oracle Pricing:** Real-time BNB/USD prices read directly from the official Chainlink BSC Mainnet aggregator (`0x0567F2323251f0Aab15c8dFb1967E4e8A7D42aeE`).
- **Live On-Chain Balances:** Reads exact native `BNB`, `USDT`, `USDC`, `WBNB`, and `FDUSD` balances directly from BNB Smart Chain Mainnet RPC (`bsc-dataseed.bnbchain.org` + PublicNode fallback).
- **Live AnomaPay Protocol Adapter Verification:** Verifies deployed bytecode and live block height of AnomaPay's BSC Mainnet Protocol Adapter (`0xFC44b66a39fe6923Ad8d3c93bFeC369728862B68`).
- **Real Client-Side AnomaPay Rust-WASM SDK (`@anomaorg/anoma-app-sdk@2.0.1` + `@anomaorg/arm-bindings@2.0.0`):**
  - WebAuthn Passkey PRF 4-key vault derivation (`Authority`, `Discovery`, `Encryption`, `Nullifier`).
  - 135-byte Base64URL AnomaPay Pay Addresses with live CRC32 checksum verification.
  - Real `TransferLogic`, `ActionTree`, `authorizeActions`, and `aesEncrypt` / `aesDecrypt` encryption for shareable claim links.
- **Real On-Chain Stealth Envelopes & Splits:**
  - Funding a Gift Link or Split Bill generates a fresh ephemeral stealth address on BSC Mainnet, seals its private key inside the WhatsApp / Telegram claim link with AnomaPay's `aesEncrypt`, and broadcasts real confirmed BSC Mainnet transactions (attaching a `0.00018 BNB` gas stipend on BEP-20 USDT/USDC links so recipients can claim with `0 BNB`!).
  - Recipients open the link, see the live on-chain balance of the envelope, and sweep the real mainnet funds directly to any fresh `0x` wallet or GioPay Passkey Vault with a verified BscScan transaction hash.
- **Self-Custodial Backup:** Passkey Vaults start at exact on-chain `\$0.00` and allow explicit export of the vault private key for Rabby / MetaMask recovery.

## Four Integrated Tabs

1. **X-Ray:** Connect your wallet or paste any `0x` BSC Mainnet address for a live `0–100` Public Exposure Score with Chainlink-priced balances and tx footprint.
2. **Pay:** Send directly on BSC Mainnet, fund AES-GCM sealed WhatsApp/Telegram Gift Envelopes, split bills across 2–6 friends with individual mainnet stealth claim links, or generate an isolated Request/Tip QR link.
3. **Chat Pay:** Local natural-language intent parser (zero prompt telemetry) that builds Apple Pay–style confirm sheets and executes real BSC Mainnet transactions.
4. **Vault:** Apple Wallet card displaying live on-chain Passkey Vault balances, 1-click Mainnet Deposit & Withdraw, 4-key AnomaPay Pay Address inspector, self-custodial backup key reveal, and confirmed BscScan transaction history.

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3001`.

## License

Apache-2.0
