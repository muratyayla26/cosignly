# Backlog

Ideas that came up during Sprint 1 but are out of its scope (see `CLAUDE.md` §4). Each item notes where it came from.

| Idea | Why not now | Candidate sprint |
|---|---|---|
| Expo "Enhanced security" access token for push sending (Worker secret) | Push tokens never leave the API, so the risk is low on testnet; needs an Expo dashboard setting and a secret | Sprint 3 (before mainnet) |
| Dedicated Firebase service account with only the FCM sender role, instead of the default `firebase-adminsdk` key | The Firebase project holds nothing but FCM, so the blast radius is small | Sprint 3 (before store release) |
