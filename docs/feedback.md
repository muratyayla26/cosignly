# Pilot feedback

Testnet pilot of Cosignly Sprint 1 (W4.3), run with the TestFlight and Android APK builds. Participants followed the pilot guide ([Turkish](pilot-guide.tr.md) · [English](pilot-guide.en.md)) and answered a short Google Forms questionnaire ([Turkish](https://forms.gle/dg7HZYyLDvQChZMy9) · [English](https://forms.gle/vCiWzL69MxcGx4168)); both forms feed one spreadsheet. Feedback is summarized here without names.

**Status:** done. Two teams ran the full flow on Stellar testnet: each set up a shared vault, proposed a payment and approved it from a second phone, and the payment was sent automatically.

## Pilot setup

| | |
|---|---|
| Teams | 2 teams of 2 people, each with its own vault |
| Participants | 4 (all on iPhone, through TestFlight) |
| Rule | 2 of 2: every payment needs both signers |
| What each team did | Created signer keys, set up the vault with the wizard, proposed an XLM payment, approved it on the other phone |

## Results

All four participants answered the form.

| Question | Result |
|---|---|
| Role: set up the vault / signer only | 2 / 2 |
| Creating the key and the Face ID / fingerprint step was clear (1–5) | 5.0 (all 5) |
| The vault setup wizard was easy (1–5) | 5.0 (all 5) |
| Proposed a payment · approved a payment · shared the signing link · none | 2 · 2 · 0 · 0 |
| The approval screen made clear what the payment does (1–5) | 5.0 (all 5) |
| Would use it for a real team account (1–5) | 5.0 (all 5) |
| Saw a bug | None reported |

## Findings and fixes

No bugs were reported, so there was nothing to fix. Two suggestions came in:

| # | Finding | Reported by | Outcome |
|---|---|---|---|
| 1 | Export the signer key from Settings, to use the same signer in another wallet | 1 vault creator | Planned for Sprint 2: show the secret key in Settings behind Face ID / fingerprint ([backlog](backlog.md)) |
| 2 | The payment note is limited to 28 characters | 1 vault creator | No change: a Stellar text memo holds at most 28 bytes, a limit of the network itself |

## What participants liked

- Easy to use and not bloated with extra features.
- Clear and innovative.
- The user experience overall; everything ran smoothly.

## Quotes

> "There isn't any bugs present. It was all smooth."

> "I liked it being easy to use and not bloated with useless stuff."

> "It was all clear and innovative."

> "I think the app was very clear and very easy to use."
