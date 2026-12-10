# Cosignly user guide

Cosignly lets a team share a Stellar account (a **vault**) where every payment needs approval from several people, for example 2 of 3. Anyone on the team can propose a payment from their phone. The others get a notification, see the payment in plain language and approve it with Face ID or their fingerprint. When enough people have approved, the payment is sent automatically.

> **This version runs on the Stellar test network (testnet).** Test XLM and test USDC have no value. The test network is reset from time to time, which removes all accounts, including vaults. Don't send real funds to a test vault.

Türkçe: [Kullanıcı rehberi (TR)](user-guide.tr.md)

## Contents

1. [Install](#1-install)
2. [Set up your signer key](#2-set-up-your-signer-key)
3. [Create a vault](#3-create-a-vault)
4. [Join someone else's vault](#4-join-someone-elses-vault)
5. [Add funds to a vault](#5-add-funds-to-a-vault)
6. [Propose a payment](#6-propose-a-payment)
7. [Approve a payment](#7-approve-a-payment)
8. [Signers who use another wallet](#8-signers-who-use-another-wallet)
9. [When a payment isn't sent](#9-when-a-payment-isnt-sent)
10. [Notifications](#10-notifications)
11. [Settings](#11-settings)
12. [If you lose your phone](#12-if-you-lose-your-phone)
13. [Questions](#13-questions)

## 1. Install

- **iPhone:** install Apple's **TestFlight** app, then open the [TestFlight invitation](https://testflight.apple.com/join/H5MTdC8E) on your phone and tap **Accept** and **Install**.
- **Android:** open the [Android download page](https://expo.dev/accounts/muratyayla26/projects/cosignly/builds/553d06e3-02f4-4922-b979-0e6c5edf5435) on your phone, tap **Install** and install the APK. Android may ask you to allow installs from your browser the first time.

Your phone needs Face ID, Touch ID or a fingerprint set up. Cosignly uses it to protect your key.

## 2. Set up your signer key

The first time you open Cosignly, it explains three things: you approve together, your key stays on your phone, and your vaults don't depend on Cosignly.

- Tap **Create a signer key** to create a new key on this phone, or
- tap **I already have a key** to use an existing Stellar secret key (it starts with `S`).

Read the **Recovery** screen, then confirm with Face ID or your fingerprint.

**What happens to your key:** it is encrypted and stored in your phone's secure storage (iOS Keychain / Android Keystore), protected by your biometrics. It is unlocked only on your phone, only after you confirm with Face ID or your fingerprint, and it is never sent to Cosignly or anyone else. It isn't included in phone backups.

Your key has a public **address** that starts with `G`. Other people need it to add you to a vault. Find it in **Settings**, or on Home with **Show my address** before you have any vaults.

## 3. Create a vault

1. On Home, tap **Create a vault**.
2. **Name your vault**, for example "Team Vault". The name is only stored on your phone.
3. **Add signers.** You are the first signer. Add the others by tapping **Scan QR** and scanning the QR code in their Settings, or by pasting their address. You need at least 2 signers.
4. **Approval rules.** Pick how many signers must approve: **2 of 2**, **2 of 3** or **3 of 5**, or **Custom** to set different weights and separate rules for payments and for changing signers.
5. **Review your vault.** Check the signers and rules. Cosignly also shows how much XLM the network keeps in reserve for the vault (0.5 XLM for each signer and asset, plus 1 XLM).
6. Tap **Create vault** and confirm.

Cosignly checks the rules before creating the vault. It blocks setups that couldn't work, and warns you about risky ones, for example a vault that would be locked forever if one signer lost their phone. Risky setups need your explicit confirmation.

On the test network, the vault starts with free test XLM. It can also receive USDC.

## 4. Join someone else's vault

You don't need an invitation code. Send your address (from **Settings**) to the person creating the vault. As soon as the vault exists, it appears on your Home screen automatically.

## 5. Add funds to a vault

A vault is a normal Stellar account. To add funds, send XLM or USDC to the vault's address from any wallet or exchange. You can copy the address at the top of the vault screen.

On the test network, you can get test USDC from Circle's faucet (faucet.circle.com, choose Stellar testnet).

Funds leave a vault only through payments that enough signers approved.

## 6. Propose a payment

1. Open the vault and tap **Propose payment**.
2. Choose **XLM** or **USDC**, enter the **Recipient** address and the amount, and optionally a **Note**.
3. Tap **Review**. Cosignly checks the recipient on the network: the recipient must be an existing Stellar account (a signer key that has never received funds isn't one yet), and for USDC, their account must accept USDC.
4. Tap **Sign and propose** and confirm with Face ID or your fingerprint.

Your signature counts as the first approval. The other signers get a notification. A proposal expires after 7 days if not enough signers approve it.

A vault has one payment waiting for approval at a time. While one is waiting, **Propose payment** is replaced by that payment's card.

## 7. Approve a payment

Tap the notification, or open the vault and tap **Review** on the payment card. The review screen shows:

- what the payment does ("Send 500 USDC to Alex"), the note and when it expires,
- who has approved so far and how many approvals are needed,
- warnings in red if anything is unusual. If there are warnings, you must tick a box to confirm before you can approve.

Tap **Approve** and confirm with Face ID or your fingerprint. When the last needed approval arrives, Cosignly sends the payment to the network automatically, usually within seconds, and everyone gets a "Payment sent" notification.

Technical details (transaction hash, sequence number and a link to Refractor) are under **Details**.

## 8. Signers who use another wallet

Signers don't have to use Cosignly. On the review screen, tap **Share signing link**. The message contains two links:

- a Cosignly link, for signers who have the app (if it isn't clickable in your chat app, copy it and use **Open a proposal link** on Home),
- a Refractor link, where anyone can sign with another Stellar wallet.

Signatures from both places count towards the same payment.

## 9. When a payment isn't sent

The payment card tells you what happened. In each of these cases **nothing was sent**:

| Message | What it means |
|---|---|
| **Expired** | Not enough signers approved within 7 days. |
| **This payment can't be sent anymore** | Another transaction from this vault went through first, so this one can no longer be sent. |
| **Stellar didn't accept this payment** | The network rejected it, for example because the balance was too low. |

Tap **Propose again** to start a new proposal with the same payment. **Dismiss** hides the card on your phone only.

## 10. Notifications

Cosignly asks for notification permission the first time you open Home. You get a notification when a payment needs your approval, and when a payment is sent, fails, expires or can't be sent.

You can turn notifications on or off in **Settings → Notifications**. If they are blocked in your phone's settings, Cosignly shows a button to open them.

Notifications contain only a short summary. The payment itself is always loaded from the network when you open it.

## 11. Settings

- **Your address**, with a QR code to share.
- **Check that my key unlocks:** confirms with Face ID or your fingerprint that your key still works. Nothing is sent.
- **Appearance:** System, Light or Dark.
- **Notifications:** on or off.
- **Remove key from this phone:** deletes your key from this phone. Do this only if you have another way to sign, or if the other signers will replace your key.

## 12. If you lose your phone

Cosignly doesn't back up your key. A vault set up with Cosignly's rules is protected by the other signers instead: in a 2-of-3 vault, the two remaining signers can still approve payments, and they can replace your old key with your new one.

In this version, changing the signers of an existing vault is done outside Cosignly, for example with Stellar Laboratory or another Stellar wallet that supports multisig. The vault screen shows how many approvals **Changing signers** needs.

**On Android:** if you add a new fingerprint or face to your phone, Android locks the stored key for safety. Cosignly will tell you, and you can set up a new key from **Settings**. The other signers then replace your old key.

## 13. Questions

**Does Cosignly hold our money?**
No. The funds stay in the vault account on the Stellar network. Cosignly never has your key, and it can't move funds.

**What if Cosignly stops working?**
Your vaults keep working. They are normal Stellar accounts, and signers can keep signing with Refractor, Stellar Laboratory or any Stellar wallet.

**Can the Cosignly team see our payments?**
Cosignly's server keeps a list of open proposals and the public addresses of signers, so it can send notifications. Payments on Stellar are public anyway, like on any blockchain. Your vault names stay on your phone.

**Why does the vault keep some XLM it can't send?**
The Stellar network requires every account to keep a small reserve for each signer and asset. The vault screen shows how much is available to send.

**I approved, but the payment wasn't sent.**
It needs more approvals. The review screen shows who has approved and who is still waiting. You can share the signing link with them.
