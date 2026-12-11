<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/lockup-horizontal-on-dark.png">
    <img alt="Cosignly" src="assets/brand/lockup-horizontal-on-light.png" width="320">
  </picture>
</p>

# Cosignly

**Mobile approvals for teams that protect shared funds with Stellar multisig.**

A team's shared Stellar account (a *vault*) can require, for example, 2 of 3 signers to approve every payment. Cosignly makes that workable day to day:

1. Sam proposes "Send 500 USDC to Alex" from the app.
2. Jordan gets a push notification, sees the payment in plain language ("Team Vault → Alex, 500 USDC, 1 of 2 approvals") and approves with Face ID or fingerprint.
3. When the threshold is reached, the payment is submitted to the network automatically and everyone is notified.

> **Status:** Sprint 1 complete on Stellar **testnet**: create a vault, propose XLM/USDC payments, approve with biometrics, automatic submission and push notifications on iOS and Android. Testnet only; not for real funds.

## Try it

- **iPhone:** [join the TestFlight beta](https://testflight.apple.com/join/H5MTdC8E) (install Apple's TestFlight app first).
- **Android:** [download the APK](https://expo.dev/accounts/muratyayla26/projects/cosignly/builds/553d06e3-02f4-4922-b979-0e6c5edf5435) from Expo and install it.

Or watch the five short [demo videos](https://github.com/muratyayla26/cosignly/releases/tag/sprint-1-demo) first.

Then follow the [user guide](docs/user-guide.en.md) ([Türkçe](docs/user-guide.tr.md)). Everything runs on the Stellar test network; test funds have no value.

## Why

Today, multisig on Stellar usually means passing transaction links around in chat and asking people to sign raw XDR they cannot read. Cosignly adds what is missing:

- **Mobile first**, with push notifications when your approval is needed.
- **Readable approvals** — you see what you sign, technical details are one tap away.
- **Lockout-safe setup** — the vault wizard blocks signer/threshold combinations that could lock the account.
- **Non-custodial** — Cosignly never holds keys or funds.

## How it works

- A vault is a normal Stellar account protected by Stellar's built-in multisig (signer weights and thresholds). Funds stay on the network, not in Cosignly.
- Each member has a signer key on their phone. The Ed25519 signing key is encrypted and stored in the iOS Keychain / Android Keystore, protected by biometrics (Secure Enclave / hardware-backed keystore). It is decrypted on the device only after biometric confirmation to sign a transaction, and is never sent to the backend.
- Signatures are collected through [Refractor](https://refractor.space), the ecosystem's signature aggregator. If Cosignly ever disappears, vaults remain fully usable with Refractor, Stellar Lab or any other Stellar tool.
- A small backend (Cloudflare Workers + D1) keeps a per-vault index of pending proposals and sends push notifications. It stores metadata only.

```mermaid
flowchart LR
    App["Cosignly app<br/>iOS / Android (Expo)<br/>signer key behind biometrics"]
    Horizon["Stellar Horizon<br/>accounts, signers, balances, history"]
    Refractor["Refractor<br/>collects signatures,<br/>submits at threshold"]
    API["Cosignly API<br/>Cloudflare Worker + D1 + Cron<br/>sign-in, push tokens, proposal index"]
    Push["Expo Push → APNs / FCM"]
    App --> Horizon
    App --> Refractor
    App --> API
    API --> Horizon
    API --> Refractor
    API --> Push --> App
```

Data flows, what is stored where and the security model are in [`docs/architecture.md`](docs/architecture.md).

## Documentation

| Document | For |
|---|---|
| [User guide (EN)](docs/user-guide.en.md) · [Kullanıcı rehberi (TR)](docs/user-guide.tr.md) | People using the app |
| [Architecture](docs/architecture.md) | Data flows, storage and security model |
| [Decisions](docs/decisions/) | Architecture decision records and pinned versions |
| [Design](docs/design.md) | Design language: colors, type, components |
| [Plan](docs/plan.md) · [Evidence](docs/evidence.md) | Sprint 1 plan and delivery evidence |
| [Demo videos](https://github.com/muratyayla26/cosignly/releases/tag/sprint-1-demo) · [Scripts](docs/demo-scripts.md) | Sprint 1 demo on testnet |

## Repository layout

| Path | What |
|---|---|
| `apps/mobile` | The iOS and Android app (Expo) |
| `apps/api` | The backend (Cloudflare Worker + D1) |
| `packages/shared` | Types, vault rules, transaction decoding and Stellar helpers shared by the app and the API |
| `docs/` | Plan, design language, decisions, evidence |
| `assets/brand/` | Logo, app icons and splash images |

## Development

Requirements: Node 24 (see `.nvmrc`), pnpm 12.

```bash
pnpm install
pnpm check        # format check, lint, typecheck, test — the same as CI
```

- **App:** [`apps/mobile/README.md`](apps/mobile/README.md): run a development build on an iPhone or Android phone. Release builds use EAS (`apps/mobile/eas.json`).
- **API:** [`apps/api/README.md`](apps/api/README.md): endpoints, local development with Wrangler, deployment.
- **Shared core:** `pnpm --filter @cosignly/shared test`. Live testnet checks: `pnpm --filter @cosignly/shared test:live` with the flags described in the tests.

The app talks to Stellar testnet and to the deployed API (`https://cosignly-api.murat-yayla-26.workers.dev`) by default; set `EXPO_PUBLIC_API_URL` in `apps/mobile/.env` to use a local API.

## Funding

Cosignly Sprint 1 is supported by the Stellar Development Foundation's Instawards program through the Stellar Türkiye Ambassador Chapter.

## Contributing

This project is not accepting external contributions at this time. See [CONTRIBUTING.md](CONTRIBUTING.md). To report a security issue, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
