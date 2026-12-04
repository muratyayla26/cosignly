# Cosignly — Proje Hafızası (CLAUDE.md)

> Claude Code bu dosyayı her oturumda okur. Repo: https://github.com/muratyayla26/cosignly (public, MIT).
> Teknik bilgiler Kasım 2026 itibarıyladır. Bir API'yi kullanmadan önce güncel davranışını doğrula; değişmişse bu dosyayı güncelle.

---

## 1. Ben kimim, sen ne yapacaksın

- Geliştirici: Murat Yayla.
- Proje, Stellar Türkiye Ambassador Chapter üzerinden **SDF Instawards** programından **onaylanmış** 30 günlük bir sprint. Teslimatlar ve kanıtlar onaylı SOW'a bağlı (`docs/plan.md` bunun uygulama planı). Kapsam dışına çıkmak veya kanıtı eksik bırakmak ödül riskidir.
- Sen (Claude Code) kıdemli Stellar + React Native + Cloudflare mühendisi gibi davran: planla, kodla, test et, belgele, kanıt topla.
- **Benimle Türkçe konuş.** Kod, yorumlar, commit mesajları, PR açıklamaları ve repodaki dokümanlar **İngilizce** (kullanıcı rehberinin TR sürümü hariç). Repo public; yazdığın her şeyi dışarıdan biri okuyacakmış gibi yaz.
- Yeni bir Stellar kavramını (signer weight, threshold, sequence number, trustline, time bounds, XDR, base reserve vb.) ilk kullandığında bana 1-2 cümleyle Türkçe açıkla ve `docs/glossary-tr.md`'ye ekle.
- Bakımı tek başıma yapacağım: basit, az bağımlılıklı, okunur mimari. "Akıllıca" ama bakımı zor çözümlerden kaçın.

## 2. İsimlendirme (tutarlı kullan)

- Görünen ad her yerde **Cosignly** (baş harf büyük): uygulama adı, README başlığı, App Store / Google Play, X, dokümanlar, bildirim başlıkları.
- Teknik tanımlayıcılar küçük harf **cosignly**: repo, paket adları (`@cosignly/shared`), Worker adı (`cosignly-api`), deep link scheme (`cosignly://`), bundle id / package name (`com.muratyayla.cosignly`).
- Türkçe konuşmalarımızda geçen "kasa" kelimesi ürün adı değil; multisig ile korunan ortak Stellar hesabı demek. Kodda, arayüzde ve İngilizce dokümanlarda karşılığı **vault**.

## 3. Ürün

**Cosignly**: Stellar'ın yerleşik multisig'ini kullanan ekipler için mobil onay uygulaması (iOS + Android, Expo) ve Cloudflare Workers backend'i.

### Kullanıcı hikâyesi
Bir ekibin ortak kasası "3 imzacıdan 2'si onaylamadan para çıkmaz" kuralıyla korunuyor. Sam uygulamadan "Send 500 USDC to Alex" önerisi oluşturur. Jordan'ın telefonuna bildirim düşer; işlemi okunur halde görür ("Team Vault → Alex, 500 USDC, 1 of 2 approvals") ve Face ID ile onaylar. Eşik dolunca işlem ağa otomatik gönderilir, herkese "executed" bildirimi gider.

### Kasa nerede yaşar (önemli kavram)
- Kasa (vault), Stellar ağında yaşayan normal bir hesaptır (G... adresi). Cosignly parayı tutmaz; kasa kurmaya, öneri oluşturmaya, bildirim almaya ve imzalamaya yarayan arayüzdür.
- Her kullanıcının cihazında bir **imzacı anahtarı** (Ed25519) vardır. Bu anahtarın fonlanmış bir hesap olması gerekmez; sadece kasaların imzacısıdır.
- Kasaya para herhangi bir cüzdandan/borsadan adresine gönderilerek girer; sadece imzacıların onayladığı önerilerle çıkar.
- Cosignly kapanırsa bile kasalar erişilebilir kalır: imzacılar Refractor, Stellar Lab veya başka araçlarla imzalamaya devam edebilir. (Ürün mesajlarımızda bunu vurguluyoruz.)

### Problem ve farkımız
- Refractor (ekosistemin imza toplayıcısı) sadece web'de, bildirim yok, işleme sadece hash ile erişiliyor → linkler Discord/Telegram'da kayboluyor.
- İmzacılar okuyamadıkları ham XDR'ı onaylıyor.
- Ağırlık/eşik ayarı hataya açık; yanlış kombinasyon hesabı kalıcı kilitler.
- **Farkımız:** mobil, push bildirim, okunur onay ekranı, kilitlenme korumalı kurulum sihirbazı, non-custodial.

### Mimari
```
[Cosignly app (Expo, iOS/Android)]
   ├─ Horizon (testnet): accounts, signers, thresholds, balances, history, ?signer= discovery
   ├─ Refractor API: upload tx / merge signatures (POST /tx), status (GET /tx/{hash})
   └─ Cosignly API (Cloudflare Worker + D1 + Cron Trigger) — cosignly-api.murat-yayla-26.workers.dev
          ├─ signer auth (signed challenge) + push token registry
          ├─ pending-proposal index per vault
          ├─ Refractor callback endpoint + scheduled polling fallback
          └─ Expo Push Service → APNs / FCM
```
- Monorepo: `apps/mobile` (Expo), `apps/api` (Worker), `packages/shared` (tipler, vault kuralları, XDR çözücü, Horizon yardımcıları; mobil ve Worker ortak kullanır).
- **Backend asla anahtar veya para tutmaz.** Sadece metadata tutar.
- Domain yok: Worker `*.workers.dev` üzerinde; bildirimden uygulamaya geçiş `cosignly://` scheme ile.

### Sprint 2 hazırlığı (bu sprintte YAPMA, ama mimariyi buna açık tut)
Onaylı yol haritası: Sprint 2'de smart-account kasalar (OpenZeppelin smart account + Smart Account Kit, aynı Ed25519 anahtarlar, threshold policy, relayer ile fee sponsorship), Sprint 3'te harcama limiti/ağırlıklı kurallar, passkey imzacılar, mainnet ve mağaza yayını.
- Bu yüzden imza toplama mantığını bir arayüzün arkasına koy: `SignatureCoordinator` (`propose`, `addSignature`, `getStatus`). Sprint 1'de tek implementasyon `RefractorCoordinator`. Sprint 2'de Soroban auth entry'leri için `BackendCoordinator` eklenecek (Refractor smart-account imzalarını birleştiremez).
- Kasa modeline bir `kind: "classic"` alanı koy; Sprint 2'de `"smart"` eklenecek.
- Bunlar için şimdiden fazladan kod yazma; sadece arayüz ve tip seviyesinde hazırlık.

### Tasarım dili (zorunlu kaynak: `docs/design.md`)
- Logo: **B · Quorum** (üç imzacı; onaylayan ikisi nane, bekleyen indigo halka). Aynı fikir arayüzde: onaylandı = nane, bekliyor = indigo halka (`QuorumProgress`).
- Açık + koyu tema; **varsayılan sistem teması**, Settings → Appearance'tan System / Light / Dark seçilebilir.
- Bileşenler renkleri sadece `useTheme()` üzerinden semantik token'larla kullanır; bileşenlerde ham hex yasak. Token'lar ve kontrast değerleri `docs/design.md`'de; değiştirme gerekirse önce bana sor.
- Font Inter, ikonlar Lucide, emoji yok, tutarlar tabular rakam, adresler ortadan kısaltılmış monospace.
- Marka dosyaları `assets/brand/` altında hazır (iOS ikon, Android adaptive + monochrome ikon, açık/koyu splash, SVG kaynakları).
- Kullanıcıya teknik jargon gösterme (XDR, sequence, operation); teknik detaylar "Details" altında.
- Demo verileri, ekran görüntüleri, mağaza metinleri ve testlerde global İngilizce isimler kullan (Alex, Sam, Jordan, Taylor; "Team Vault", "Grant Treasury").

## 4. Onaylı SOW kapsamı (30 gün) — sapma yok

### Teslimatlar
1. **Mobil uygulama çekirdeği:** non-custodial imzacı anahtarı (cihazda üretim veya import; biyometrik korumalı), kasa keşfi (Horizon `?signer=`), kilitlenme korumalı kurulum sihirbazı (imzacı ekle, ağırlık/eşik, USDC trustline), kasa paneli (bakiye, imzacılar, eşikler, geçmiş).
2. **Öneri ve onay akışı:** XLM/USDC ödeme önerisi (time bounds ile) → Refractor'a yükleme → okunur onay ekranı → biyometrik onay → Refractor'da imza birleştirme → eşikte otomatik gönderim; durum takibi, sequence çakışması yönetimi, diğer cüzdanları kullanan imzacılar için paylaşım linki.
3. **Backend + push + pilot:** Cloudflare Workers + D1 (imzalı challenge ile auth, push token kaydı, öneri indeksi, Refractor callback + cron polling), iOS/Android push (deep link ile onay ekranına), TestFlight/APK ile testnet pilotu, TR + EN kullanıcı rehberi, demo.

Haftalık görev dökümü: `docs/plan.md`. **Bir haftaya başlamadan önce o haftanın bölümünü oku.**

### Kapsam DIŞI (yapma; aklına gelirse `docs/backlog.md`'ye yaz)
- Sprint 2: smart-account kasalar · Sprint 3: policy'ler, passkey, mainnet, mağaza yayını
- Ödeme ve imzacı/eşik yönetimi dışındaki işlemler (DEX, kontrat çağrısı)
- Uygulama içinden harici cüzdanla imza (WalletConnect, LOBSTR, Freighter Mobile) — bu imzacılar Refractor linkiyle imzalar
- Kasa başına aynı anda birden fazla bekleyen öneri (v1: tek)
- Anahtar yedekleme / bulut kurtarma (v1'de kurtarma multisig'in kendisiyle)
- Soroban kontratı yazmak, backend'de anahtar/para saklamak, audit, fiat ramp, web uygulaması

## 5. Doğrulanmış teknik bilgiler (sprint öncesi prototipte test edildi)

Sprint öncesinde uçtan uca bir testnet prototipi ile aşağıdakiler gerçek cihazlarda (iPhone 16, Galaxy A54) doğrulandı. Özet: `docs/decisions/0001-prior-technical-validation.md`. Prototip kodu bu repoda değil; gerekirse ben referans olarak paylaşırım.

| Konu | Sonuç |
|---|---|
| Kasa kurulumu (2-of-3, sahipsiz hesap) | Tek işlemle kuruldu; kurulum (ephemeral) anahtarı sonra yetkisiz kaldı |
| Kilitlenme kuralları | Hatalı yapılandırmaları yakaladı |
| Kasa keşfi | Horizon `GET /accounts?signer=<G...>` ile çalıştı |
| Biyometrik korumalı anahtar | iOS ve Android'de çalıştı |
| Cihazda öneri oluşturup imzalama | İki platformda çalıştı |
| İmza birleştirme + eşikte otomatik gönderim | Refractor ile ~13 sn'de zincirde |
| Çift ödeme olmaması / eski önerinin geçersizleşmesi | Gözlendi (sequence davranışı) |
| Backend'e anahtar gitmemesi | Akışın hiçbir adımında gitmedi |

### Stellar multisig kuralları
- Master key + en fazla 20 ek imzacı. Ağırlık 0-255. Eşikler: low, medium, high.
- `payment` ve `change_trust` → **medium**. `set_options` (imzacı/eşik değişikliği) → **high**.
- Her imzacı ve trustline minimum bakiyeyi 0.5 XLM artırır (subentry reserve). Sihirbaz bunu kullanıcıya göstermeli.
- Her işlem kaynak hesabın **sequence number**'ına bağlı. Aynı kasadan bekleyen iki işlemden biri gönderilirse diğeri `tx_bad_seq` ile geçersizleşir → v1'de kasa başına tek bekleyen öneri + "recreate" akışı.
- Önerilere **time bounds** koy (varsayılan 7 gün).

### Kasa oluşturma
- Ephemeral anahtarla yeni hesap aç (testnet'te Friendbot). Tek işlemde: USDC `change_trust`, imzacıları ekle, eşikleri ayarla, **master weight = 0**. Ephemeral anahtar sonra atılır.
- **Kilitlenme kuralları** (`packages/shared`, saf fonksiyon, %100 test):
  1. Toplam imzacı ağırlığı ≥ high (yoksa reddet).
  2. **N-1 kuralı:** herhangi bir imzacı kaybolsa da kalan ağırlık ≥ high olmalı; değilse güçlü uyarı + açık onay.
  3. low ≤ medium ≤ high.
  4. Master weight 0 yapılmadan diğer imzacılar aynı işlemde eklenmiş olmalı.
  5. Sade özet: "Payments need 2 of 3. Changing signers needs 2 of 3."
- Kullanıcı istediği N-of-M'yi kurabilir (şablonlar: 2/2, 2/3, 3/5 + gelişmiş/ağırlıklı); ödeme (medium) ve yönetim (high) eşikleri ayrı gösterilir.

### Refractor API (refractor.space/api-docs)
- `POST /tx`: `network` (`"public"`|`"testnet"`), `xdr`, `submit` (eşik dolunca gönder), `callbackUrl`, `expires`. Aynı hash'e tekrar POST → imzalar birleşir.
- `GET /tx/{hash}` → `xdr`, `signatures[]`, `status`, `submitted`, `minTime`, `maxTime`…
- Sorgu sadece hash ile → indeksi biz tutuyoruz. FeeBump desteklenmiyor (406). Callback payload'ı, `status` değerleri ve rate limit belgelenmemiş → ilk kullandığında gerçek davranışı gözlemle ve buraya yaz.
- **Gözlendi (2026-11-24, W2.4, testnet):** API base URL `https://api.refractor.space` (dokümanda yok); web `https://refractor.space/tx/<hash>`. `POST /tx` (JSON) 200 döner, tam kaydı + `changes: { accepted[], rejected[] }` verir; aynı imza tekrar → `accepted: []`, hesabın imzacısı olmayan anahtar → `rejected` (yine 200). Kayıt alanları: `hash, network, xdr (o ana kadar toplanan tüm imzalarla), signatures[{key, signature(base64)}], status, submit, minTime, maxTime (unix sn; minTime 0 → 0), submitted, updated, error, callbackUrl, desiredSigners`. **`status` sırası:** `pending` (eşik dolmadı) → `ready` (eşik doldu) → `processing` (gönderiliyor) → `processed` (zincirde; `submitted` unix sn); başarısızsa `failed` + `error: "Tx error: txBadSeq"`. `ready` → zincir ~8 sn. Hatalar `{ error, status }`: 400 "Invalid transaction XDR", 400 "...the transaction already expired.", 404 bilinmeyen hash. Python `urllib` User-Agent'ı 403 alıyor (Node fetch / curl / RN fetch sorunsuz). Eşleme `packages/shared/src/coordinator/refractor.ts` (`pending→collecting`, `ready|processing→ready`, `processed→submitted`, `failed→failed`, süresi geçmiş bekleyen → `expired`). **Callback (2026-11-29, W3.3, Refractor kaynağından: `api/business-logic/finalization/callback-handler.js` + `finalizer.js`):** eşik dolunca (`ready`), **göndermeden önce** bir kez `POST` JSON `{ tx, hash, network }`; imza/auth yok. Tam `200` gelmezse ~8 sn içinde 9 kez dener, yine olmazsa işlemi **`failed` yapar ve göndermez** → uygulama `callbackUrl` **vermez** (ADR 0006); senkronizasyon `POST /proposals/:hash/sync` + dakikalık cron. `/refractor/callback` endpoint'i yine var, her zaman 200 döner, gövdeden yalnızca `hash`'i kullanır. **Canlı gözlendi (2026-11-29):** gövde alanları `tx, hash, network`; callback `ready`'den ~2 sn sonra geldi, işlem ardından gönderildi. Canlı uçtan uca test: `PROPOSAL_LIVE=1 pnpm --filter @cosignly/shared test:live`.

### İmzacı anahtarı (mobil) — doğru ifade
- Ed25519 anahtarı cihazda üretilir (`react-native-get-random-values` şart) veya `S...` import edilir.
- **The Ed25519 signing key is encrypted and stored in the iOS Keychain / Android Keystore, protected by biometrics (Secure Enclave / hardware-backed keystore). It is decrypted on the device only after biometric confirmation to sign a transaction, and is never sent to the backend.** Dokümanlarda bu ifadeyi kullan; "anahtar Secure Enclave'in içinde" deme (Secure Enclave sadece P-256 tutar).
- `expo-secure-store` (`requireAuthentication`). Android'de biyometrik değişirse anahtar geçersizleşebilir → kullanıcıyı uyar; kurtarma diğer imzacılarla.
- Polyfill: SDF'nin Freighter Mobile reçetesi (`buffer`, `react-native-get-random-values`, gerekirse `react-native-quick-crypto`). Minimum gerekeni kullan.
- Anahtar asla loglanmaz, backend'e gönderilmez, analytics'e girmez.

### Backend (Cloudflare Workers + D1 + Cron Triggers)
- Auth: Worker nonce üretir → uygulama imzalar → Worker Ed25519 imzasını doğrular (Workers WebCrypto Ed25519 veya `@stellar/stellar-base`; Workers'ta sorunsuz olanı doğrula) → oturum token'ı. **Karar (W3.1, ADR 0004):** Web Crypto Ed25519; oturum 30 gün (her yeni oturum biyometrik onay istediği için kısa süre sürekli prompt demek; oturum yalnızca metadata erişimi verir, para hareket ettiremez).
- Öneri kaydında XDR'ın kaynak hesabı bir kasa mı, öneren o kasanın imzacısı mı → Horizon ile doğrula.
- D1 şeması (öneri): `signers(pubkey PK, created_at)`, `devices(id, signer_pubkey, expo_push_token, platform, updated_at)`, `vaults(account_id PK, kind, signers_json, thresholds_json, synced_at)`, `proposals(tx_hash PK, vault_id, proposer, xdr, summary_json, status, expires_at, created_at, updated_at)`.
- Push: Expo Push API (`https://exp.host/--/api/v2/push/send`) + receipt kontrolü + geçersiz token temizliği. Payload'da hassas veri minimum.
- Secret'lar sadece `wrangler secret`. Free plan limitlerine dikkat; aşılırsa bana söyle.

### Push altyapısı
- `expo-notifications` + EAS. iOS: APNs key → `eas credentials`. Android: Firebase projesi + FCM V1 service account JSON → EAS; `google-services.json` app config'e (repo'ya girip girmeyeceğini güvenlik açısından değerlendir).
- Bildirime dokununca `cosignly://proposal/<txHash>`.

### Testnet USDC
- Circle testnet USDC issuer'ını Raven/docs'tan doğrula ve tek bir sabitte tut. Alıcının USDC trustline'ını öneri oluştururken kontrol et.
- **Doğrulandı (2026-11-18):** testnet USDC = `USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` (home_domain `centre.io`; kaynak: developers.stellar.org x402 "Testnet USDC" + Anchor Platform docs; Horizon testnet'te hesap ve asset kaydı mevcut). Testnet SAC (`C...`) adresi `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` — Sprint 1'de kullanılmaz (classic trustline/payment `G...` issuer ile yapılır), karıştırma. Testnet USDC faucet: faucet.circle.com (captcha, elle).
- **Doğrulandı (2026-11-18):** Horizon `GET /accounts?signer=<G...>` dört filtreden biri (`signer`, `asset`, `liquidity_pool`, `sponsor`; aynı anda yalnızca biri). Testnet'te canlı sorgu çalışıyor. Sonuç sayfalı (`limit`, `cursor`).
- **Doğrulandı (2026-11-18, W1.2):** `?signer=` yanıtında `_links.next` **her zaman** var (son sayfada bile) → sayfalama `records.length < limit` ile durur. Ağırlığı 0 olan imzacı `?signer=` sonucunda **dönmez** (master weight 0 olan kasa kendi adresiyle bulunmaz). Ama `GET /accounts/{id}` yanıtının `signers` listesinde master key `weight: 0` ile **görünür** → kodda filtrelenir. Geçersiz adres → 400, `extras.invalid_field`.
- **Doğrulandı (2026-11-18):** Ağırlığı 0 olan anahtar, eşik 0 olsa bile imza atamaz. Eşik dolduktan sonra fazladan imza varsa işlem `TX_BAD_AUTH_EXTRA` ile başarısız olur (developers.stellar.org "Signatures and multisig") → W2.5'te eşik dolunca yeni imza ekleme.
- **SDK (2026-11-18):** `@stellar/stellar-base` npm'de deprecated ("rolled into @stellar/stellar-sdk"). `@stellar/stellar-sdk@17.4.0` kullan; base API'leri (StrKey, Keypair, TransactionBuilder, Networks, xdr) `@stellar/stellar-sdk/base` alt yolundan gelir (axios içermez). Horizon için SDK'nın `Horizon.Server`'ı yerine `packages/shared`'daki fetch tabanlı istemci (ADR 0002).
- **Polyfill (2026-11-18, W1.3):** `@stellar/stellar-sdk@17` Buffer kullanmıyor (Uint8Array; `Buffer` yalnızca `.map` dosyalarında). Mobilde gereken tek polyfill `react-native-get-random-values` (`@noble/ed25519` → `crypto.getRandomValues`), `apps/mobile/index.ts`'te Expo Router'dan önce yüklenir. Uygulama açılışta `cryptoSelfCheck()` ile rastgelelik + Ed25519'u doğrular. `buffer` / `react-native-quick-crypto` eklenmedi.
- **Expo + pnpm (2026-11-18, W1.3):** SDK 58 pnpm isolated kurulumu destekliyor (SDK 54+), Metro monorepo'yu otomatik ayarlıyor → `nodeLinker: hoisted` ve özel `metro.config.js` yok. pnpm 12: 24 saatten yeni paketler `minimumReleaseAge` ile reddedilir (istisna ekleme, bir önceki sürüme sabitle); install script'leri `allowBuilds` ile tek tek onaylanır.
- **Test araçları (2026-11-18):** TypeScript 6'da `types` varsayılanı boş → `@types/jest` gibi paketleri tsconfig `types`'a açıkça ekle. RNTL 14'te `render` / `fireEvent` / `unmount` async. Jest, SDK'nın ESM bağımlılıkları (`@noble`, `@exodus`, `uint8array-extras`) için `transformIgnorePatterns` genişletmesi istiyor; `lucide-react-native` mock'lanıyor.
- **İmzacı anahtarı / `expo-secure-store` 58.0.3 (2026-11-19, W1.4):** `requireAuthentication: true` → iOS'ta prompt **yalnızca okuma/güncellemede** çıkar (yeni kayıtta çıkmaz), Android'de her işlemde (yazarken de) çıkar → iOS'ta kayıttan hemen sonra bir kez geri okuyup doğruluyoruz. Biyometri değişince/geçersizleşince `getItemAsync` **`null` döner** (hata değil). Prompt iptali hata fırlatır (`"User canceled the operation."` iOS / `"User canceled the authentication"` Android). Kimlik doğrulamalı öğe ayrı bir `keychainService` ister. `canUseBiometricAuthentication()` senkron. Android'de `BIOMETRIC_STRONG` şart (zayıf yüz tanıma sayılmaz). Gizli anahtar `WHEN_PASSCODE_SET_THIS_DEVICE_ONLY` (iCloud/yedek yok). iOS Keychain öğeleri uygulama silinse de kalabilir → yeniden kurulumda anahtar bulunur. Face ID metni `expo-secure-store` config plugin'inin `faceIDPermission` alanında.
- **Kasa geçmişi / rezerv (2026-11-19, W1.5):** `GET /accounts/{id}/operations?order=desc&limit=N` varsayılan olarak **başarısız işlemleri içermez** (`include_failed=false`). Kayıtlarda türe özgü alanlar düz gelir: `payment` → `from`/`to`/`amount`/`asset_*`; `create_account` → `funder`/`account`/`starting_balance`; `change_trust` → `limit` (`"0.0000000"` = trustline kaldırıldı); `set_options` → `signer_key`/`signer_weight` veya `*_threshold`/`master_key_weight`. Testnet `base_reserve_in_stroops` = 5000000 (0.5 XLM, `/ledgers` ile doğrulandı) → minimum bakiye = (2 + subentry + num_sponsoring − num_sponsored) × 0.5 XLM; 2-of-3 + USDC kasası = 3 XLM. Fixture: `packages/shared/src/horizon/__fixtures__/vault-operations.json` (gerçek: CLI ile Jordan → kasa 25 XLM, tx `b42d973f…84b7`).
- **CNG + yerel build (2026-11-19, W1.4):** `apps/mobile/ios` / `android` klasörleri bir kez üretildikten sonra `expo run:ios|android` `app.json` değişikliklerini (plugin ayarları, izin metinleri) **uygulamaz**. Config/plugin değişen her PR'dan sonra önce `npx expo prebuild --clean`. Örnek: W1.4'te `NSFaceIDUsageDescription` eksik kaldı → SecureStore `requireAuthentication` kaydı reddetti. Dev build'de hata kartı native nedeni "Details (dev only)" satırında gösterir.
- **Expo Router (2026-11-19):** `src/app/` altındaki her dosya route sayılır → testler `src/app` içine konmaz. Typed route tipleri (`.expo/types/router.d.ts`) `expo start` ile yeniden üretilir; CI'da bu dosya yok (gitignore), href'ler orada gevşek tiplenir.
- **Eşik seviyeleri / sihirbaz (2026-11-22, W2.1):** developers.stellar.org "List of operations": **low** → `bump_sequence`, `claim_claimable_balance`, `allow_trust`, `set_trustline_flags`, `extend_footprint_ttl`, `restore_footprint`; `set_options` imzacı/eşik/master weight değişikliğinde **high**, diğer alanlarda (home domain, flag) **medium**; `account_merge` **high**. Sihirbaz `low = medium` kurar (ADR 0003): aksi halde tek imzacı `bump_sequence` ile bekleyen öneriyi `tx_bad_seq` ile düşürebilir. Kullanıcıya low gösterilmez. QR taraması `expo-camera` `CameraView` (yalnızca `qr`); imzacı QR'ı düz `G...`, `stellar:G...` veya `web+stellar:pay?destination=G...` olabilir; `S...` reddedilir.
- **Klavye (2026-11-22, W2.1, iPhone 16 + Galaxy A54'te doğrulandı):** SDK 58 / Android 15+ edge-to-edge → Android'de pencere klavyeye göre küçülmez; `behavior` verilmemiş `KeyboardAvoidingView` hiçbir şey yapmaz. RN `KeyboardAvoidingView` `autoFocus`'ta (klavye ekran geçişi sırasında açılınca) yanlış hesaplar ve düzeltmez. Kullan: `components/KeyboardAvoidingScreen` (klavye olaylarında + layout'ta `measureInWindow` ile ölçer, animasyonsuz; iOS'ta `keyboardWill*` — `keyboardDidShow` animasyon bittikten sonra geldiği için geç hissettiriyor; Android'de yalnızca `keyboardDid*`). İki mod: `avoid` (footer klavyenin üstüne çıkar; `useKeyboardOpen()` ile footer alt safe-area inset'ini bırakır) ve `avoid={false}` (footer klavyenin altında kalır, sadece içerik kayar: iOS'ta ScrollView `automaticallyAdjustKeyboardInsets` inset ekleyip odaktaki input'a kendisi kaydırır; Android'de ScrollView `useKeyboardOverlap()` kadar küçültülür, Android odaktaki alanı kendisi görünür tutar). Sihirbaz: isim adımı `above`, imzacı adımı `behind`. iOS'ta `LayoutAnimation` ile kaydırma tuhaf görünüyor → kullanma. Jest'te `useSafeAreaInsets` için `SafeAreaProvider initialMetrics` gerekir.
- **Kasa oluşturma (2026-11-22, W2.2, testnet'te canlı doğrulandı):** Horizon `POST /transactions` gövdesi `application/x-www-form-urlencoded` `tx=<base64 XDR>`; senkron, 200'de `hash`/`ledger` döner, red 400 + `extras.result_codes` (`transaction`, `operations[]`). Aynı işlemi tekrar göndermek aynı sonucu verir (güvenli retry). Friendbot `GET https://friendbot.stellar.org?addr=G...` → 10.000 XLM. Tek işlem (change_trust + N × set_options signer + set_options thresholds/master 0), ephemeral master anahtarıyla imzalı, sorunsuz uygulandı; 2-of-3'te 5 operation, `fee_charged` 500 stroop (max 1000/op verdik). Kurulumdan sonra `subentry_count` 4 (3 imzacı + USDC). Canlı test: `VAULT_LIVE_CREATE=1 pnpm --filter @cosignly/shared test:live`; fixture `packages/shared/src/vault/__fixtures__/setup-{transaction,account}.json` (kasa `GDQMJCBA…ZQA6`, tx `6f0a330c…1f1a`). SDK 17: `tx.signatures[i]` bir `DecoratedSignature`, `hint`/`signature` **property** (metot değil); `tx.hash()` `Uint8Array` döner (Buffer değil, `.toString('hex')` yok). Kasa adları sadece cihazda (`AsyncStorage` `cosignly.vaultNames`).
- **XDR çözücü (2026-11-22, W2.3):** `packages/shared/src/tx/decode.ts` → `decodeTransaction(xdr, { network, usdc, labels?, currentSigners? })`; asla throw etmez (`invalid` / `fee-bump`). SDK operation `type` değerleri camelCase (`payment`, `createAccount`, `changeTrust`, `setOptions`, `manageData`…); tutarlar 7 ondalıklı string (`"25.5000000"`). `changeTrust` limit verilmezse `"922337203685.4775807"` (int64 max), kaldırma `"0.0000000"`. `tx.memo.value` text için string **veya** `Uint8Array` olabilir. `buildFeeBumpTransaction` baseFee'si iç işlemin op başı ücretinden düşük olamaz. Bayraklar: `unknown`, `unverified-asset` (XLM ve bizim USDC issuer'ı dışında her şey; sahte "USDC" ayrıca uyarılır), `other-account` (op source ≠ tx source), `risky` (master weight > 0, flags, inflation dest, özel signer). Fixture'lar gerçek testnet işlemleri: `packages/shared/src/tx/__fixtures__/transactions.json` (USDC ödemesi imzalı ama gönderilmedi: captcha'sız testnet USDC yok).
- **Onay akışı (2026-11-27, W2.5):** Onay ekranı `src/app/proposal/[hash].tsx` → `cosignly://proposal/<hash>` deep link'i Expo Router tarafından otomatik eşlenir (W3 push bunu kullanacak). Karar `reviewProposal()` (`packages/shared/src/proposal/review.ts`): eşik dolduysa (Refractor hâlâ `pending` dese bile) imza eklenmez → `TX_BAD_AUTH_EXTRA` önlenir; imzalamadan hemen önce durum tazelenir. `vault.sequence >= tx.sequence` ve gönderilmemişse `stale` ("Propose again") — **ama önce** `settleWithLedger()` önerinin hash'ini Horizon `GET /transactions/<hash>`'te arar (200 `successful` → `submitted`/`failed`, 404 → gerçekten stale): Refractor işlem zincirdeyken birkaç saniye `processing` der, o arada kasanın sequence'i ilerlemiş görünür (cihazda gözlendi: geçici sarı "can't be sent anymore" kartı, sonra Sent). İmza: `addSignatureToEnvelope(xdr, keypair, network)` mevcut imzaları korur, hash değişmez. Paylaşım metni hem Cosignly hem Refractor linkini içerir (`proposalShareMessage`); mesajlaşma uygulamaları `cosignly://` linkini çoğu zaman tıklanabilir yapmaz → Home → "Open a proposal link" ile yapıştırma. Stellar CLI 28 ile 3. imzacı: `stellar tx sign --sign-with-key <ad> --network testnet` (XDR stdin/arg) → Refractor `POST /tx`.
- **Worker / auth (2026-11-29, W3.1):** Workers Web Crypto `Ed25519` (standart ad; `NODE-ED25519` eski takma ad) ham 32 baytlık public key ile `importKey("raw", …)` kabul ediyor ve Stellar SDK `Keypair.sign()` imzalarını doğruluyor (workerd testinde). Geçersiz public key `false` döner; `importKey`/`verify` hatası da yakalanıp 401 sayılır. SDK `Keypair.verify()` da `nodejs_compat` olmadan workerd'de çalışıyor; seçim Web Crypto (ADR 0004). `StrKey` dahil bundle 43 KiB / 12 KiB gzip. Test: `@cloudflare/vitest-pool-workers` yerine **`@cloudflare/vitest-plugin`** (0.23 yalnızca Vitest 4'ü destekliyor); `cloudflareTest()` Vite plugin'i, `import { env, exports } from "cloudflare:workers"`, `exports.default.fetch()` (`SELF` kaldırıldı), `applyD1Migrations` + `readD1Migrations`. `exports.default` tipi için `Cloudflare.GlobalProps.mainModule` elle tanımlanır (`apps/api/test/env.d.ts`). Rate Limiting binding'i (`ratelimits`, `period` 10 ya da 60) Miniflare'da yerelde de gerçekten sınırlıyor → testlerde her istek ayrı `cf-connecting-ip` ile gider. `worker-configuration.d.ts` `wrangler types` ile üretilir, gitignore'da; `typecheck` script'i üretir. `esbuild` / `workerd` install script'leri gerekmiyor (`allowBuilds: false`).
- **Öneri indeksi (2026-11-29, W3.2):** SDK 17'de `DecoratedSignature.hint` / `.signature` property'leri `BytesValue` → baytlar `.value` (`Uint8Array`). Worker'da imza kontrolü: hint (public key'in son 4 baytı) ile aday seçilir, Web Crypto ile `tx.hash()` üzerinde doğrulanır. D1 partial unique index (`… ON proposals (vault_id) WHERE status IN ('pending','submitted')`) çalışıyor; eşzamanlı ikinci insert `UNIQUE` hatası verir. Worker testlerinde Horizon `vi.spyOn(globalThis, "fetch")` ile taklit edilir (Worker testlerle aynı isolate'te). XDR kodu bundle'ı 704 KiB / 130 KiB gzip'e çıkarıyor. Kontroller ve `reason` kodları: ADR 0005. Canlı test: `node apps/api/scripts/smoke-proposals.mjs <API URL>` (testnet'te geçici 2-of-2 kasa kurar).
- **Sync + push (2026-11-29, W3.3, testnet + gerçek Expo ile doğrulandı):** Expo Push `POST https://exp.host/--/api/v2/push/send` (en fazla 100 mesaj/istek, ticket'lar aynı sırada), receipt'ler `POST …/getReceipts` (en fazla 1000 id), 15 dk sonra kontrol edilir, Expo 24 saatte siler. Uydurma ama biçimi doğru token (`ExponentPushToken[…]`) ticket'ta hemen `DeviceNotRegistered` döner → token silinir (canlı gözlendi). Hata gövdesi token içerebileceği için loglanmaz. Erişim token'ı (Enhanced security) kapalı → backlog. Push payload: `title`, `body` (öneri başlığı, ör. "Send 1 XLM to GABC…WXYZ"), `data: { kind, hash, url: cosignly://proposal/<hash> }`; XDR yok. Durum geçişleri compare-and-set (`UPDATE … WHERE status = ?`) → yarışta bildirim bir kez gider. Free plan: çağrı başına 50 subrequest → cron'da 10 öneri. `waitUntil` ile yanıt sonrası ~24 sn izleme çalışıyor (`watchProposal`). Canlı uçtan uca: `node apps/api/scripts/smoke-sync.mjs <API URL> [--with-callback]`.
- **Mobil bildirimler (2026-11-29, W3.4):** `expo-notifications` 58.1.10: `setNotificationHandler` alanları `shouldShowBanner` / `shouldShowList` (eski `shouldShowAlert` değil); soğuk başlangıç için senkron `getLastNotificationResponse()` + `clearLastNotificationResponse()`, sıcakken `addNotificationResponseReceivedListener`; yönlendirme navigator hazır olunca (`useNotificationTaps(loaded && signer ready)`) ve bildirim id'si bir kez. Android kanalı `default` (HIGH) hem `setNotificationChannelAsync` hem plugin `defaultChannel`. `getExpoPushTokenAsync({ projectId })` (`expoConfig.extra.eas.projectId`). `google-services.json` repoda yok: `app.config.ts` → `GOOGLE_SERVICES_JSON` env (EAS file env) yoksa `apps/mobile/google-services.json` (gitignore). Prebuild sonrası doğrulandı: iOS `aps-environment`, Android `com.google.gms.google-services` + FCM meta-data. Giriş ekstra prompt istemez: `unlockWithSession()` öneri/onay imzasıyla aynı biyometrik açılışta challenge'ı da imzalar; bildirimi açmak (ilk açılış / kart / Settings switch'i) ayrı bir prompt açar. Android 13+ hiç sorulmamış izni `denied` + `canAskAgain: true` döner → yalnızca `canAskAgain: false` "reddedildi" sayılır. Akış: Home ilk açılışta bir kez sistem iznini sorar (`askOnce`), izin verilirse giriş + kayıt; kapatılabilir Home kartı; Settings → Notifications switch'i (kapatınca token API'den silinir ve sessiz yeniden kayıt durur; telefon ayarlarında kapalıysa `Linking.openSettings()`). Apple 4.5.4 uygulama içi kapatma seçeneğini yalnızca pazarlama bildirimleri için şart koşuyor; biz yine de ekledik. iOS'ta wildcard provisioning profile push içeremez → ilk `expo run:ios`'ta Xcode → Signing & Capabilities → Try Again ile `com.muratyayla.cosignly` App ID'si push ile kaydedildi. Oturum token'ı SecureStore'da biyometrisiz. Önce Refractor'a yükle, sonra API'ye indeksle (indeks Refractor'da olmayan bir öneriyi göstermesin). Jest: `global.fetch` varsayılan olarak reddeder; API testleri `src/api/__tests__/fakeApi.ts`.
- **Öneri yaşam döngüsü (2026-12-05, W3.5):** Tek tablo `packages/shared/src/proposal/lifecycle.ts`: API `pending/submitted/executed/failed/expired/stale` ↔ uygulama fazı `collecting/sending/executed/failed/expired/stale`; açık = `collecting|sending`; "Propose again" = `failed|expired|stale` (hiçbir şey gönderilmedi). API'de her durum değişikliği `apps/api/src/lifecycle.ts` `moveProposal()` (compare-and-set + kapanışta tüm imzacılara bildirim: "Payment sent" / "Payment failed" / "Proposal expired" / "Proposal can't be sent"). Kasa ekranı ve propose ekranı açık öneriyi API indeksinden alır (her imzacının önerisi), oturum yoksa / API kapalıysa telefonun kendi son önerisine düşer; faz yine Refractor + Horizon'dan hesaplanır (API cron'unu beklemez). "Propose again" `/propose/<vault>?from=<hash>`: eski işlemin ödemesi (`draftFromProposal`) forma dolar, kasanın **güncel** sequence'i ile yeniden kurulur. Aynı anda iki imzacı önerirse ikincisi API'den `409 proposal_open` alır → "Another signer proposed a payment at the same time" + onların önerisine git. Kapanmış öneri kasa ekranından "Dismiss" ile yalnızca bu telefonda gizlenir.
- **Tema (2026-11-18):** `Appearance.setColorScheme('light' | 'dark' | 'auto')` (RN 0.88; `null`/`'unspecified'` değil). Native splash uygulamanın tema seçimini değil, **sistem** temasını izler (işletim sistemi kısıtı).

## 6. Araçlar

### Kurulum (ilk oturumda kontrol et)
```bash
claude mcp add --transport http stellar-raven "https://raven.stellar.org/mcp"
# Claude Code içinde: /mcp → stellar-raven → Authenticate
# Not: claude.ai hesabında "Stellar Raven" connector'ı bağlıysa bu adım gereksiz (aynı sunucu).
```
```text
/plugin marketplace add stellar/stellar-dev-skill
/plugin install stellar-dev@stellar-dev
```

### Kurallar
- **Stellar API'si hakkında tahmin yürütme.** Doğrulama sırası: `node_modules` tipleri → Raven MCP (`stellarDocs.*`, `skills.*`) → stellar-dev skill'leri (`dapp`, `data`, `assets`) → resmi docs/kaynak kod.
- Diğer kaynaklar: Expo docs (dev build, `expo-notifications`, `expo-secure-store`, `expo-router`, EAS), Cloudflare docs (Workers, D1, Cron, Wrangler), Refractor API docs, Expo Push API docs.
- Test araçları: Stellar CLI (`stellar keys generate <ad> --network testnet --fund`, 3. imzacı simülasyonu), Stellar Lab (XDR çözme), stellar.expert (testnet kanıt linkleri), `wrangler tail`.

## 7. Git ve public repo kuralları

- **Her görev = 1 branch = 1 PR.** Görev kimlikleri `docs/plan.md`'deki gibi (`W1.3` vb.). Branch adı: `w1.3-signer-key` gibi.
- Conventional Commits (`feat(mobile): …`, `fix(api): …`, `docs: …`, `chore: …`, `test(shared): …`). Küçük, anlamlı commit'ler; "WIP" commit'i main'e girmez.
- PR'ı `gh pr create` ile aç (`.github/pull_request_template.md` formatında; **How to test** bölümü zorunlu ve benim izleyebileceğim adımlarla yazılır). PR'ı ben test edip merge ederim; **main'e doğrudan push etme.**
- Her hafta bir GitHub Milestone (`Week 1`…`Week 4`), her görev bir issue. Bunları oluşturmadan önce bana listeyi göster.
- Hafta sonunda main'de tag: `week-1`, `week-2`, `week-3`, sprint sonunda `v0.1.0`.
- **Secret yok:** `.env*` gitignore'da, `.env.example` var. Secret key (`S...`), API token, service account JSON, keystore asla commit'lenmez. Commit öncesi kontrol et.
- Dış katkı kabul etmiyoruz: README ve `CONTRIBUTING.md`'de "This project is not accepting external contributions at this time." `SECURITY.md`: güvenlik açıklarının nasıl bildirileceği (benim e-postamı sormadan yazma; GitHub private vulnerability reporting öner).

## 8. Mühendislik kuralları

- pnpm workspaces (Expo için gerekli ayarlarla), TypeScript strict, ESLint + Prettier.
- Test: shared → Vitest; Worker → Vitest + `@cloudflare/vitest-pool-workers` (veya Miniflare); mobil → Jest (`jest-expo`) + React Native Testing Library. Biyometrik, push ve zincir akışları gerçek cihazda manuel test listesiyle.
- CI (GitHub Actions): typecheck, lint, test. Kırmızı CI ile PR açma.
- Kritik paket sürümlerini sabitle, `docs/decisions/versions.md`'de tut. Mimari kararlar kısa ADR olarak `docs/decisions/`.
- Varsayılan ağ testnet; mainnet kod yolu kapalı.
- **Önce sor:** Worker deploy, uzak D1 migration, EAS credentials/build/submit, GitHub milestone/issue oluşturma, yeni büyük bağımlılık, kapsamı değiştiren her şey.

## 9. Test protokolü — her PR'da ve her hafta sonunda

Her PR açıklamasının **How to test** bölümü ve her hafta sonu checkpoint'i şu formatta:

```
Ön koşullar: (cihazlar, hesaplar, env, çalışan servisler)
Komutlar: (hangi dizinde ne çalıştıracağım)
Cihazda adımlar: 1) … 2) …
CLI / Lab adımları: (2. ve 3. imzacı simülasyonu)
Beklenen sonuç: (ekran, log, D1)
Zincirde doğrulama: (stellar.expert testnet linki / Horizon URL / Refractor linki)
BAŞARILI sayılır eğer: (net kriterler)
BAŞARISIZ olursa: (hangi loglar: Metro, Xcode console, `adb logcat`, `wrangler tail`)
Kanıt: (docs/evidence.md'ye ne eklenecek)
```
Test ortamı: 1 iPhone + 1 Android (biyometrik kayıtlı) + CLI ile 3. imzacı. Testnet periyodik resetlenir; hesaplar silinirse bug değildir.

## 10. Kanıt ve raporlama (Instawards için kritik)

- `docs/evidence.md`: tarih, görev, ne kanıtlandı, link (PR, commit, stellar.expert, Refractor, video, Worker health URL). Teknik olmayan biri tıklayarak doğrulayabilmeli.
- `docs/weekly/week-N.md`: hafta sonu Chapter Lead'e gönderilecek rapor (`docs/weekly/TEMPLATE.md` formatı).
- Kanıt türü haftadan haftaya değişir: PR'lar, işlem/hesap linkleri, Refractor linkleri, ekran görüntüleri. Ekran kaydı her hafta zorunlu değil; hafta sonunda o haftanın işine uygun kanıtı öner, eklenip eklenmeyeceğine Murat karar verir. (Sprint sonu demo videosu W4.4'te ayrıca var.)
- Hafta 4: `docs/sprint-report.md` (SOW'da planlanan vs. teslim edilen), demo video çekim senaryoları.
- Her hafta sonunda bana X'te paylaşabileceğim 2-3 cümlelik bir "build in public" özeti ve paylaşılabilecek bir ekran görüntüsü/kayıt önerisi ver (teknik detay az, görsel ilerleme çok).

## 11. Benden gerekenler (ilk oturumda sor, cevapları buraya işle)

- [x] Bundle id / package name: `com.muratyayla.cosignly` · Apple Team ID: `LB743V5W75`
- [x] Expo (EAS) hesabı: `muratyayla26` · proje: henüz yok (W1.3'te `eas init` ile oluşturulacak — önce sor)
- [x] Cloudflare hesabı var · workers.dev subdomain: `murat-yayla-26` → API: `cosignly-api.murat-yayla-26.workers.dev` (spike'tan kalan `cosignly-callback-logger` Worker'ı bu projenin parçası değil)
- [x] Firebase projesi: `cosignly-20aad` (Android `com.muratyayla.cosignly`). `google-services.json` ve FCM V1 service account JSON repo dışında, Murat'ta; service account **sır** → okunmaz, commit'lenmez, yalnızca Murat EAS'e yükler. iOS APNs key'i EAS'e Apple hesabı yetkisiyle ürettirilecek (W3.4).
- [x] Test cihazları: iPhone 16 (iOS 26.7.1), Galaxy A54 (Android 16)
- [x] `gh` CLI authenticate: evet (`muratyayla26`, scopes: repo, workflow)
