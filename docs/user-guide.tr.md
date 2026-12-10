# Cosignly kullanıcı rehberi

Cosignly, bir ekibin ortak bir Stellar hesabını (**kasa**, uygulamada *vault*) birlikte yönetmesini sağlar. Kasadan yapılacak her ödeme, birden fazla kişinin onayını ister; örneğin 3 kişiden 2'si. Ekipten herkes telefonundan ödeme önerebilir. Diğerlerine bildirim gider, ödemeyi anlaşılır bir dille görürler ve Face ID ya da parmak izleriyle onaylarlar. Yeterli onay toplanınca ödeme kendiliğinden gönderilir.

> **Bu sürüm Stellar test ağında (testnet) çalışır.** Test XLM'in ve test USDC'nin hiçbir değeri yoktur. Test ağı zaman zaman sıfırlanır ve kasalar dahil bütün hesaplar silinir. Test kasasına gerçek para göndermeyin.

Uygulamanın arayüzü İngilizcedir. Bu rehberde buton ve ekran adları uygulamada göründüğü gibi **kalın** yazılmıştır.

English: [User guide (EN)](user-guide.en.md)

## İçindekiler

1. [Kurulum](#1-kurulum)
2. [İmzacı anahtarınızı oluşturun](#2-imzacı-anahtarınızı-oluşturun)
3. [Kasa oluşturun](#3-kasa-oluşturun)
4. [Başkasının kasasına katılın](#4-başkasının-kasasına-katılın)
5. [Kasaya para ekleyin](#5-kasaya-para-ekleyin)
6. [Ödeme önerin](#6-ödeme-önerin)
7. [Ödemeyi onaylayın](#7-ödemeyi-onaylayın)
8. [Başka cüzdan kullanan imzacılar](#8-başka-cüzdan-kullanan-imzacılar)
9. [Ödeme gönderilmezse](#9-ödeme-gönderilmezse)
10. [Bildirimler](#10-bildirimler)
11. [Ayarlar](#11-ayarlar)
12. [Telefonunuzu kaybederseniz](#12-telefonunuzu-kaybederseniz)
13. [Sık sorulanlar](#13-sık-sorulanlar)

## 1. Kurulum

- **iPhone:** Apple'ın **TestFlight** uygulamasını kurun, ardından telefonunuzda [TestFlight davet linkini](https://testflight.apple.com/join/H5MTdC8E) açıp **Accept** ve **Install**'a dokunun.
- **Android:** telefonunuzda [Android indirme sayfasını](https://expo.dev/accounts/muratyayla26/projects/cosignly/builds/553d06e3-02f4-4922-b979-0e6c5edf5435) açın, **Install**'a dokunup APK'yı kurun. Android ilk seferde tarayıcınızdan uygulama kurulmasına izin vermenizi isteyebilir.

Telefonunuzda Face ID, Touch ID ya da parmak izi tanımlı olmalı. Cosignly anahtarınızı bununla korur.

## 2. İmzacı anahtarınızı oluşturun

Cosignly ilk açılışta üç şeyi anlatır: ödemeleri birlikte onaylarsınız, anahtarınız telefonunuzda kalır ve kasalarınız Cosignly'ye bağlı değildir.

- Bu telefonda yeni bir anahtar oluşturmak için **Create a signer key**'e,
- elinizdeki bir Stellar gizli anahtarını (`S` ile başlar) kullanmak için **I already have a key**'e dokunun.

**Recovery** ekranını okuyun, ardından Face ID ya da parmak izinizle onaylayın.

**Anahtarınıza ne olur:** şifrelenir ve telefonunuzun güvenli depolama alanında (iOS Keychain / Android Keystore) biyometrik korumayla saklanır. Yalnızca telefonunuzda, yalnızca siz Face ID ya da parmak izinizle onayladığınızda açılır. Cosignly'ye ya da başka birine asla gönderilmez. Telefon yedeklerine de dahil edilmez.

Anahtarınızın `G` ile başlayan herkese açık bir **adresi** vardır. Sizi bir kasaya eklemek isteyen kişinin bu adrese ihtiyacı olur. Adresinizi **Settings**'te bulabilirsiniz. Henüz hiç kasanız yoksa ana ekrandaki **Show my address** de sizi oraya götürür.

## 3. Kasa oluşturun

1. Ana ekranda **Create a vault**'a dokunun.
2. **Name your vault:** kasaya bir ad verin, örneğin "Team Vault". Ad yalnızca sizin telefonunuzda saklanır.
3. **Add signers:** ilk imzacı sizsiniz. Diğerlerini, onların **Settings** ekranındaki QR kodu **Scan QR** ile tarayarak ya da adreslerini yapıştırarak ekleyin. En az 2 imzacı gerekir.
4. **Approval rules:** kaç imzacının onaylaması gerektiğini seçin: **2 of 2**, **2 of 3** ya da **3 of 5**. İmzacılara farklı ağırlıklar vermek ya da ödemeler ve imzacı değişiklikleri için ayrı kurallar koymak için **Custom**'ı seçin.
5. **Review your vault:** imzacıları ve kuralları kontrol edin. Cosignly ayrıca ağın kasa için ne kadar XLM'i rezervde tuttuğunu da gösterir (her imzacı ve varlık için 0,5 XLM, üstüne 1 XLM).
6. **Create vault**'a dokunup onaylayın.

Cosignly kasayı oluşturmadan önce kuralları kontrol eder. Çalışamayacak kurulumları engeller, riskli olanlar için uyarır. Örneğin bir imzacı telefonunu kaybederse sonsuza kadar kilitlenecek bir kasa riskli sayılır. Riskli kurulumlar için açıkça onay vermeniz gerekir.

Test ağında kasa, içinde ücretsiz test XLM'iyle başlar. Kasa USDC de alabilir.

## 4. Başkasının kasasına katılın

Davet koduna gerek yok. Adresinizi (**Settings**'ten) kasayı oluşturacak kişiye gönderin. Kasa oluşturulur oluşturulmaz ana ekranınızda kendiliğinden görünür.

## 5. Kasaya para ekleyin

Kasa normal bir Stellar hesabıdır. Para eklemek için herhangi bir cüzdandan ya da borsadan kasanın adresine XLM veya USDC gönderin. Adresi kasa ekranının en üstünden kopyalayabilirsiniz.

Test ağında Circle'ın faucet'inden (faucet.circle.com, Stellar testnet'i seçin) test USDC alabilirsiniz.

Kasadan para yalnızca yeterli sayıda imzacının onayladığı ödemelerle çıkar.

## 6. Ödeme önerin

1. Kasayı açıp **Propose payment**'a dokunun.
2. **XLM** ya da **USDC**'yi seçin, alıcı adresini (**Recipient**) ve tutarı girin. İsterseniz bir not (**Note**) ekleyin.
3. **Review**'a dokunun. Cosignly alıcıyı ağ üzerinde kontrol eder: alıcı, ağda var olan bir Stellar hesabı olmalıdır (hiç para almamış bir imzacı anahtarı henüz hesap sayılmaz). USDC için alıcının hesabı USDC kabul ediyor olmalıdır.
4. **Sign and propose**'a dokunup Face ID ya da parmak izinizle onaylayın.

Sizin imzanız ilk onay sayılır. Diğer imzacılara bildirim gider. Yeterli onay toplanmazsa öneri 7 gün sonra geçersiz olur.

Bir kasada aynı anda yalnızca bir ödeme onay bekleyebilir. Biri beklerken **Propose payment** yerine o ödemenin kartı görünür.

## 7. Ödemeyi onaylayın

Bildirime dokunun ya da kasayı açıp ödeme kartındaki **Review**'a dokunun. Onay ekranında şunları görürsünüz:

- ödemenin ne yaptığı ("Send 500 USDC to Alex"), notu ve ne zaman geçersiz olacağı,
- şimdiye kadar kimlerin onayladığı ve kaç onay gerektiği,
- olağan dışı bir şey varsa kırmızı uyarılar. Uyarı varsa, onaylamadan önce bir kutucuğu işaretleyip onaylamanız gerekir.

**Approve**'a dokunup Face ID ya da parmak izinizle onaylayın. Gereken son onay da gelince Cosignly ödemeyi ağa kendiliğinden gönderir; bu genellikle birkaç saniye sürer. Herkese "Payment sent" bildirimi gider.

Teknik ayrıntılar (işlem hash'i, sequence numarası, Refractor linki) **Details** altındadır.

## 8. Başka cüzdan kullanan imzacılar

İmzacıların Cosignly kullanması şart değil. Onay ekranında **Share signing link**'e dokunun. Mesajda iki link olur:

- uygulaması olanlar için bir Cosignly linki. Mesajlaşma uygulamanızda tıklanamıyorsa linki kopyalayıp ana ekrandaki **Open a proposal link** ile açabilirsiniz.
- herkesin başka bir Stellar cüzdanıyla imzalayabileceği bir Refractor linki.

İki yerden gelen imzalar da aynı ödeme için sayılır.

## 9. Ödeme gönderilmezse

Ödeme kartı ne olduğunu söyler. Aşağıdaki durumların hepsinde **hiçbir şey gönderilmemiştir**:

| Mesaj | Anlamı |
|---|---|
| **Expired** | 7 gün içinde yeterli imzacı onaylamadı. |
| **This payment can't be sent anymore** | Bu kasadan başka bir işlem önce gerçekleşti, bu yüzden bu ödeme artık gönderilemez. |
| **Stellar didn't accept this payment** | Ağ ödemeyi reddetti; örneğin bakiye yetmedi. |

Aynı ödemeyle yeni bir öneri başlatmak için **Propose again**'e dokunun. **Dismiss** kartı yalnızca sizin telefonunuzda gizler.

## 10. Bildirimler

Cosignly, ana ekranı ilk açtığınızda bildirim izni ister. Bir ödeme onayınızı beklediğinde ve bir ödeme gönderildiğinde, başarısız olduğunda, süresi dolduğunda ya da artık gönderilemediğinde bildirim alırsınız.

Bildirimleri **Settings → Notifications**'tan açıp kapatabilirsiniz. Telefonunuzun ayarlarında engellenmişlerse Cosignly oraya giden bir buton gösterir.

Bildirimler yalnızca kısa bir özet içerir. Ödemenin kendisi, siz açtığınızda her zaman ağdan yüklenir.

## 11. Ayarlar

- **Adresiniz** ve paylaşmak için QR kodu.
- **Check that my key unlocks:** anahtarınızın hâlâ çalıştığını Face ID ya da parmak izinizle doğrular. Hiçbir şey gönderilmez.
- **Appearance:** System, Light ya da Dark.
- **Notifications:** açık ya da kapalı.
- **Remove key from this phone:** anahtarınızı bu telefondan siler. Bunu yalnızca başka bir yolla imzalayabiliyorsanız ya da diğer imzacılar anahtarınızı değiştirecekse yapın.

## 12. Telefonunuzu kaybederseniz

Cosignly anahtarınızı yedeklemez. Cosignly kurallarıyla kurulmuş bir kasayı bunun yerine diğer imzacılar korur. 3 kişiden 2'sinin onayını isteyen bir kasada kalan iki imzacı hem ödemeleri onaylamaya devam edebilir hem de eski anahtarınızı yenisiyle değiştirebilir.

Bu sürümde mevcut bir kasanın imzacılarını değiştirme işlemi Cosignly dışında yapılır; örneğin Stellar Laboratory ya da çoklu imzayı destekleyen başka bir Stellar cüzdanıyla. İmzacı değişikliği için kaç onay gerektiği kasa ekranında **Changing signers** satırında yazar.

**Android'de:** telefonunuza yeni bir parmak izi ya da yüz eklerseniz Android güvenlik için kayıtlı anahtarı kilitler. Cosignly bunu size söyler ve **Settings**'ten yeni bir anahtar kurabilirsiniz. Ardından diğer imzacılar eski anahtarınızı yenisiyle değiştirir.

## 13. Sık sorulanlar

**Paramızı Cosignly mi tutuyor?**
Hayır. Para Stellar ağındaki kasa hesabında durur. Cosignly anahtarınıza hiçbir zaman sahip olmaz ve para hareket ettiremez.

**Cosignly çalışmayı bırakırsa ne olur?**
Kasalarınız çalışmaya devam eder. Kasalar normal Stellar hesaplarıdır. İmzacılar Refractor, Stellar Laboratory ya da herhangi bir Stellar cüzdanıyla imzalamaya devam edebilir.

**Cosignly ekibi ödemelerimizi görebilir mi?**
Cosignly'nin sunucusu bildirim gönderebilmek için açık önerilerin listesini ve imzacıların herkese açık adreslerini tutar. Stellar'daki ödemeler, her blokzincirde olduğu gibi zaten herkese açıktır. Kasa adlarınız telefonunuzda kalır.

**Kasa neden gönderemediği bir miktar XLM tutuyor?**
Stellar ağı her hesabın, her imzacı ve varlık için küçük bir rezerv tutmasını şart koşar. Kasa ekranı ne kadarının gönderilebilir olduğunu gösterir.

**Onayladım ama ödeme gönderilmedi.**
Daha fazla onay gerekiyor. Onay ekranı kimlerin onayladığını ve kimlerin beklendiğini gösterir. İmzalama linkini onlarla paylaşabilirsiniz.
