# Cosignly architecture

This document explains how Cosignly is built, how data moves between its parts, and what each part is trusted with. It describes Sprint 1 (Stellar testnet, classic multisig vaults).

## Overview

Cosignly has three parts of its own and relies on two public services:

```mermaid
flowchart LR
    subgraph Phone["Phone (iOS / Android)"]
        App["Cosignly app<br/>Expo + React Native"]
        Key[("Signer key<br/>Keychain / Keystore,<br/>behind biometrics")]
        App --- Key
    end

    Horizon["Stellar Horizon<br/>(testnet)"]
    Refractor["Refractor<br/>signature collection"]

    subgraph CF["Cloudflare"]
        API["Cosignly API<br/>Worker"]
        D1[("D1 database<br/>metadata only")]
        Cron["Cron Trigger<br/>every minute"]
        API --- D1
        Cron --> API
    end

    Expo["Expo Push Service"]
    APNs["APNs / FCM"]

    App -- "accounts, balances, history,<br/>submit vault setup" --> Horizon
    App -- "upload proposal,<br/>add signature, status" --> Refractor
    App -- "sign-in, push token,<br/>proposal index" --> API
    API -- "verify vaults and signers,<br/>look up transactions" --> Horizon
    API -- "proposal status" --> Refractor
    API -- "notifications" --> Expo --> APNs --> Phone
```

| Part | What it is | Where |
|---|---|---|
| **Cosignly app** | The iOS and Android app. Holds the signer key, builds and signs transactions, shows them in plain language. | `apps/mobile` |
| **Cosignly API** | A Cloudflare Worker with a D1 database and a one-minute Cron Trigger. Signs users in, keeps push tokens and an index of open proposals, sends notifications. | `apps/api` |
| **Shared core** | TypeScript used by both: vault rules, transaction decoder, Horizon client, Refractor client, API types. | `packages/shared` |
| **Stellar Horizon** | Stellar's public API. The source of truth for vaults (accounts), signers, thresholds, balances and history. | `horizon-testnet.stellar.org` |
| **Refractor** | The ecosystem's public signature collector. It stores a transaction, merges signatures from any wallet and submits the transaction when enough signers have approved. | `api.refractor.space` |

## Core concepts

- **Vault:** a normal Stellar account whose payments need approval from several signers. Stellar enforces this itself (signer weights and thresholds). Cosignly never holds the funds; they stay in the account on the network.
- **Signer key:** an Ed25519 key pair created on (or imported into) each member's phone. It doesn't need to be a funded account; it is only listed as a signer on vaults.
- **Proposal:** a payment transaction from a vault, signed by the person who proposes it and waiting for the others. It has a 7-day expiry (time bounds).
- **One open proposal per vault (v1):** every Stellar transaction uses the vault's next sequence number. If two proposals were open and one went through, the other could never be sent. So a vault has one open proposal at a time, and a proposal that can no longer be sent is offered as "Propose again".

## Data flows

### Vault setup

The person creating the vault picks the signers and the rules in a wizard that refuses configurations that could lock the account (`packages/shared/src/vault/rules.ts`). The app then builds a single transaction:

```mermaid
sequenceDiagram
    participant App as Cosignly app
    participant FB as Friendbot (testnet)
    participant H as Horizon
    App->>App: Create a one-time setup key
    App->>FB: Fund the new account (10,000 test XLM)
    App->>App: Build one transaction: USDC trustline,<br/>add every signer, set thresholds, master weight 0
    App->>H: Submit, signed by the setup key
    H-->>App: Applied in a ledger
    App->>App: Forget the setup key (it no longer has any power)
```

All the changes are in one transaction, so a vault is never left half-configured. After it is applied, only the chosen signers can move funds.

Other signers don't need an invitation: their phones find the vault with Horizon's `GET /accounts?signer=<their key>`.

### Propose, approve, send

```mermaid
sequenceDiagram
    participant Sam as Sam's phone
    participant R as Refractor
    participant API as Cosignly API
    participant H as Horizon
    participant Jordan as Jordan's phone

    Sam->>H: Load vault (sequence, signers, balances)
    Sam->>Sam: Build payment, sign after Face ID
    Sam->>R: POST /tx (signed transaction)
    Sam->>API: POST /proposals (same transaction)
    API->>H: Check the vault and that Sam is a signer
    API->>Jordan: Push "Approval needed"
    Jordan->>R: GET /tx/<hash> (the transaction itself)
    Jordan->>Jordan: Decode and show it in plain language
    Jordan->>Jordan: Approve, sign after fingerprint
    Jordan->>R: POST /tx (adds Jordan's signature)
    R->>H: Threshold reached: submit
    Jordan->>API: POST /proposals/<hash>/sync
    API->>H: Transaction is in a ledger
    API->>Sam: Push "Payment sent"
    API->>Jordan: Push "Payment sent"
```

- The phone uploads to Refractor first, then indexes the proposal in the API, so the index never points at something Refractor doesn't have.
- The review screen always reads the transaction from Refractor and decodes it on the phone. It never relies on a summary from the API or from the notification.
- Before adding a signature, the app re-reads the status. If enough signers have already approved, it doesn't sign, because an extra signature would make Stellar reject the transaction.
- Signers who use another wallet get a share link. They open it in Refractor and sign there, and Refractor merges their signature the same way.

### Keeping the API in sync

The app doesn't give Refractor a callback URL ([ADR 0006](decisions/0006-no-refractor-callback-url.md)): Refractor treats a failed callback as a failed transaction, which would make vaults depend on Cosignly being online. Instead, the API learns about changes in three ways, all running the same sync:

1. The app calls `POST /proposals/:hash/sync` right after approving. If the proposal is about to go through, the API keeps watching for about 24 seconds so "Payment sent" arrives quickly.
2. The cron checks the 10 open proposals that were checked longest ago, every minute. This catches approvals from other wallets, expiry and sequence conflicts.
3. `POST /refractor/callback` still exists for proposals that were uploaded with our URL by other tools.

Horizon decides the final outcome: a proposal is `executed` or `failed` only once its hash is in a ledger. Every status change is a compare-and-set, so each notification goes out once.

```mermaid
stateDiagram-v2
    [*] --> pending: proposed
    pending --> submitted: enough approvals
    submitted --> executed: in a ledger, successful
    submitted --> failed: rejected by Stellar
    pending --> expired: 7-day limit passed
    pending --> stale: another transaction used the sequence number
    executed --> [*]
    failed --> [*]
    expired --> [*]
    stale --> [*]
```

`failed`, `expired` and `stale` mean nothing was sent; the app offers "Propose again" with the vault's current sequence number.

### Notifications

Push messages go through the Expo Push Service to APNs (iOS) and FCM (Android). A message carries only a title, a short body (such as "Send 1 XLM to GABC…WXYZ") and the proposal hash with a `cosignly://proposal/<hash>` link. Tapping it opens the review screen, which loads the real transaction. Receipts are checked after 15 minutes, and tokens Expo reports as no longer registered are deleted.

## What is stored where

| Data | Where | Notes |
|---|---|---|
| Signer secret key | Phone only: iOS Keychain / Android Keystore, protected by biometrics | Never sent anywhere, never logged |
| API session token | Phone: secure storage (no biometric prompt); API: SHA-256 hash only | 30 days; allows reading metadata only |
| Vault names | Phone only (local storage) | Names are not on the network or in the API |
| Vaults, signers, thresholds, balances, history | Stellar (public) | Read from Horizon |
| Proposals and signatures | Refractor (public, by hash) | Same as any Refractor user |
| Signer public keys, push tokens, proposal index, last-seen vault signers | Cosignly API (D1) | Metadata only |

The D1 schema is in `apps/api/migrations/`.

## Security model

### Signer keys

The Ed25519 signing key is encrypted and stored in the iOS Keychain / Android Keystore, protected by biometrics (Secure Enclave / hardware-backed keystore). It is decrypted on the device only after biometric confirmation to sign a transaction, and is never sent to the backend.

- The key is stored "this device only": it isn't included in iCloud or device backups.
- On Android, enrolling a new fingerprint or face locks the stored key. The app explains this during setup. Recovery uses the multisig itself: the other signers replace the lost key.
- Each signature needs a fresh biometric confirmation. The same confirmation also signs the API sign-in challenge when needed, so the user doesn't see two prompts.

### Signing in to the API

The API issues a single-use nonce (valid for 5 minutes); the app signs it with the signer key and the API checks the Ed25519 signature with Web Crypto ([ADR 0004](decisions/0004-api-sign-in-with-webcrypto-ed25519.md)). The resulting session only lets the phone register a push token and read proposals of vaults it signs for. It can't move funds or sign anything.

### What the API checks

Before indexing a proposal, the API checks that it is a valid transaction for the right network, that it expires, that it is signed by the signed-in signer, that the source account lists that signer, that the sequence number is the vault's next one, and that no other proposal is open ([ADR 0005](decisions/0005-proposal-index-checks.md)). Only current signers of a vault can read its proposals. Sign-in and API calls are rate limited.

### Trust boundaries

| If this is compromised or offline… | …what can happen | What can't happen |
|---|---|---|
| **Cosignly API** | Notifications stop or are misleading; the proposal list in the app may be incomplete. | No funds can move: the API has no keys and no signatures. The review screen decodes the real transaction from Refractor, so a false notification can't change what a signer approves. |
| **Refractor** | Proposals can't be shared or collected through Cosignly. | Refractor can't sign. Each signer signs the exact transaction shown on their screen, and Stellar only applies it with enough valid signatures. |
| **Horizon (public instance)** | The app can't load vaults or submit the vault setup. | Horizon can't create signatures. |
| **One signer's phone** | That signer's approval can be used, after their biometrics. | One signer alone can't reach the threshold of a vault that needs 2 or more approvals (the wizard warns, and asks for explicit confirmation, before creating a vault where one signer can pay alone). |
| **Cosignly shuts down** | The app stops working. | Vaults keep working: signers can use Refractor, Stellar Lab or any Stellar wallet with their keys. |

Operations Cosignly doesn't understand are shown as "Other activity" or flagged with a warning on the review screen, and approving a transaction with warnings needs an extra confirmation.

### Secrets and logs

The repository contains no secrets. Worker secrets would be set with `wrangler secret`; Firebase files and the service account are outside the repository (see `.gitignore`). The API writes one JSON log line per request with shortened addresses; tokens, signatures and push tokens are never logged.

## Built for Sprint 2

Signature collection sits behind a `SignatureCoordinator` interface (`propose`, `addSignature`, `getStatus`) in `packages/shared/src/coordinator/`. Sprint 1 has one implementation, `RefractorCoordinator`. Smart-account vaults in Sprint 2 need a different one, because Refractor can't merge Soroban authorization entries. Vault records already carry `kind: "classic"` for the same reason.

## Decisions

Architecture decisions are recorded in [`docs/decisions/`](decisions/), and pinned versions are listed in [`versions.md`](decisions/versions.md).
