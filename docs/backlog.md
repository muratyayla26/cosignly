# Backlog

Ideas that came up during Sprint 1 but are out of its scope (see `CLAUDE.md` §4). Each item notes where it came from.

| Idea | Why not now | Candidate sprint |
|---|---|---|
| Expo "Enhanced security" access token for push sending (Worker secret) | Push tokens never leave the API, so the risk is low on testnet; needs an Expo dashboard setting and a secret | Sprint 3 (before mainnet) |
| Dedicated Firebase service account with only the FCM sender role, instead of the default `firebase-adminsdk` key | The Firebase project holds nothing but FCM, so the blast radius is small | Sprint 3 (before store release) |
| Show the signer's secret key in Settings (behind Face ID / fingerprint), so the same signer can be used in another wallet | Asked for in the pilot; Sprint 1 keeps the key on the phone only, and recovery relies on the other signers | Sprint 2 |
| Change the signers and thresholds of an existing vault | Not in the Sprint 1 plan; until then, signers change them with Stellar Laboratory or another multisig wallet (see the user guide) | A later sprint (to be planned) |
