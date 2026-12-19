# Cosignly pilot rehberi

Cosignly'yi denediğiniz için teşekkürler. Bu pilotta birkaç kişilik bir grup, Stellar **test ağında** ortak bir kasa kurup ödemeleri birlikte onaylayacak. Test ağındaki paranın değeri yoktur; gerçek para kullanılmaz.

Ayrıntılı anlatım için: [Kullanıcı rehberi](user-guide.tr.md).

## Gruplar ve roller

Her grupta bir **kasa sahibi** ve birkaç **imzacı** bulunur. Kasa sahibi de imzacılardan biridir. Grubunuzdaki kişi sayısına göre kural "3 kişiden 2'si", "4 kişiden 3'ü" gibi seçilir. Grubunuz ve kasa sahibiniz size ayrıca bildirilecek.

## 1. Kurulum (herkes)

- **iPhone:** App Store'dan **TestFlight**'ı kurun, sonra telefonunuzda [TestFlight davet linkini](https://testflight.apple.com/join/H5MTdC8E) açıp **Accept** ve **Install**'a dokunun.
- **Android:** telefonunuzda [Android indirme sayfasını](https://expo.dev/accounts/muratyayla26/projects/cosignly/builds/553d06e3-02f4-4922-b979-0e6c5edf5435) açın, **Install**'a dokunup APK'yı indirin ve kurun. Telefon izin isterse tarayıcınızdan kuruluma izin verin.
- Telefonunuzda Face ID ya da parmak izi tanımlı olmalı.

## 2. Anahtar ve adres (herkes)

1. Cosignly'yi açın, **Create a signer key**'e dokunun ve Face ID ya da parmak izinizle onaylayın.
2. Bildirim izni sorulunca **izin verin**. Onay isteklerini bildirimle alacaksınız.
3. **Settings**'i açın, adresinizi (`G` ile başlar) kopyalayıp kasa sahibine gönderin ya da QR kodunuzu gösterin.

## 3. Kasayı kurun (yalnızca kasa sahibi)

1. Ana ekranda **Create a vault**'a dokunun ve kasaya bir ad verin.
2. Grubunuzdaki herkesin adresini ekleyin (**Scan QR** ya da yapıştırarak).
3. Kuralı seçin, **Review**'dan sonra **Create vault**'a dokunun.

Diğer imzacılar: kasa birkaç saniye içinde ana ekranınızda görünür. Görünmezse ekranı aşağı çekip yenileyin.

## 4. Ödeme önerin ve onaylayın

1. **Bir kişi** kasayı açıp **Propose payment** ile küçük bir XLM ödemesi (örneğin 10 XLM) önersin. Alıcı olarak test ağında ödeme alabilen kendi adresiniz varsa onu kullanabilirsiniz; yoksa pilot için açtığımız şu örnek hesabı kullanın:
   `GBZID3O6LXY5TYQ55M2AEISWFZYPTPUM4H3IXAOWO5EUC55EPSRYKHCD`
   (İmzacı adresleri ağda henüz hesap olmadığı için alıcı olamaz; uygulama bunu söyler.)
2. **Diğerleri** bildirime dokunup ödemeyi incelesin ve **Approve** ile onaylasın.
3. Yeterli onay toplanınca ödeme kendiliğinden gönderilir ve herkese "Payment sent" bildirimi gelir.

Vaktiniz varsa şunları da deneyin:
- Rolleri değiştirip ikinci bir ödeme önerin.
- **Share signing link** ile onay linkini birine mesajla gönderin.
- Bir öneriyi kimse onaylamadan bekletin, kasa ekranında nasıl göründüğüne bakın.
- **Settings → Appearance**'tan koyu temayı deneyin.

## 5. Geri bildirim (herkes)

Bitirince **geri bildirim formunu** doldurun (yaklaşık 5 dakika): https://forms.gle/dg7HZYyLDvQChZMy9 Takıldığınız, anlamadığınız ya da hoşunuza giden her şey işimize yarar. Bir hata görürseniz mümkünse ekran görüntüsü alın.

## Bilmeniz gerekenler

- Anahtarınız yalnızca telefonunuzda saklanır ve Face ID ya da parmak izinizle korunur. Cosignly'ye gönderilmez.
- Bu bir test sürümüdür. Test ağı zaman zaman sıfırlanır ve kasalar silinebilir; bu bir hata değildir.
- Uygulamayı silerseniz anahtarınız da silinebilir. Pilot boyunca uygulamayı silmeyin.
