<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/banner-dark.svg">
    <img src="docs/banner-light.svg" alt="Toplu Posta: Excel listendeki adreslere kendi mail hesabından kişiselleştirilmiş HTML mail gönderir" width="100%">
  </picture>
</p>

<p align="center">
  <img alt="Node.js 22+" src="https://img.shields.io/badge/Node.js-22%2B-2f6d3a?logo=nodedotjs&logoColor=white">
  <img alt="Windows, macOS, Linux" src="https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux-23398b">
  <img alt="Arayüz Türkçe" src="https://img.shields.io/badge/aray%C3%BCz-T%C3%BCrk%C3%A7e-23398b">
  <img alt="Lisans: kişisel kullanım serbest" src="https://img.shields.io/badge/lisans-ki%C5%9Fisel%20kullan%C4%B1m-b7191c">
</p>

**Toplu Posta**, Excel'deki alıcı listene, kendi SMTP hesabın üzerinden (Gmail, Yandex, hosting maili) kişiselleştirilmiş HTML mailler gönderen bir masaüstü aracıdır. Bulut yok, üyelik yok: her şey kendi bilgisayarında çalışır, ayarların ve listelerin bilgisayarından çıkmaz.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/gonderim-koyu.png">
    <img src="docs/gonderim-acik.png" alt="Gönderim ekranı: her alıcının sonucu posta damgasıyla görünür" width="100%">
  </picture>
</p>

## Neler yapar

- **Excel'den okur.** `.xlsx`, `.xls` ve `.csv` dosyalarını sürükle bırak. E-posta sütununu kendisi bulur, mükerrer ve hatalı adresleri ayırır.
- **Her alıcıya kendi maili.** Şablona `{{Ad}}`, `{{Firma}}` gibi yazdığın yerlere Excel'deki o satırın değeri gelir. Canlı önizlemede alıcılar arasında gezebilirsin.
- **Olmayan adresleri bulur.** Karşı sunucunun "böyle bir adres yok" diye geri gönderdiği mailleri gelen kutundan okur, o adresleri işaretler ve bir daha onlara göndermez.
- **Göndermeden önce kontrol eder.** Mail almayan alan adlarını ve daha önce geri dönmüş adresleri gönderimden önce ayıklar.
- **Hesabını korur.** Saatlik ve günlük üst sınır, mailler arası bekleme, çok fazla geri dönüşte kendiliğinden duraklama. Yandex için hazır güvenli hız ayarı.
- **Yarıda kalmaz.** Bot kapansa da gönderim kaybolmaz; açınca kaldığı yerden devam eder.
- **Raporlar.** Her alıcının durumu, zamanı ve sunucunun cevabı Excel olarak indirilir.
- **Ekler.** PDF gibi dosyalar her alıcıya aynı şekilde eklenir.
- **Açık ve koyu tema.** İstersen bilgisayarının temasını izler.

<table>
  <tr>
    <td width="50%"><img src="docs/sablon.png" alt="Şablon ekranı ve canlı önizleme"></td>
    <td width="50%"><img src="docs/alicilar.png" alt="Alıcı listesi: geçerli, mükerrer ve geçersiz adresler"></td>
  </tr>
  <tr>
    <td align="center"><sub>Şablon ve canlı önizleme</sub></td>
    <td align="center"><sub>Alıcı listesi ve adres kontrolü</sub></td>
  </tr>
</table>

<p align="center">
  <img src="docs/telefon-koyu.png" alt="Dar ekranda koyu tema" width="300"><br>
  <sub>Dar pencerede ve koyu temada</sub>
</p>

## Gereksinimler

Bilgisayarına kurman gerekenler:

| Ne | Neden | Nereden |
| --- | --- | --- |
| **Node.js 22 LTS** (en az 20.19) | Botun sunucu tarafı Node.js ile çalışır. Kurulumla birlikte `npm` de gelir. | [nodejs.org](https://nodejs.org) adresinden "LTS" sürümü |
| **Güncel bir tarayıcı** | Arayüz tarayıcıda açılır. | Chrome, Edge, Firefox veya Safari |
| **Git** (isteğe bağlı) | Projeyi terminalden indirmek için. İstemezsen ZIP olarak indirebilirsin. | [git-scm.com](https://git-scm.com) |

Ayrıca gerekenler:

- **SMTP erişimi olan bir mail hesabı.** Gmail ve Yandex normal şifreni kabul etmez; hesabından bir **uygulama şifresi** oluşturman gerekir (aşağıda anlatılıyor).
- **Geri dönen mailleri okumak için IMAP.** Aynı hesapta IMAP erişimi açık olmalı. Kapalıysa bot yine çalışır, sadece olmayan adresleri kendisi bulamaz.
- **İlk kurulumda internet.** `npm install` gerekli paketleri bir kez indirir (yaklaşık 130 MB). Sonrasında bot yalnızca mail sunucuna bağlanır.

`npm install` ile kendiliğinden inen paketler:

| Paket | Görevi |
| --- | --- |
| [express](https://expressjs.com) | Yerel web sunucusu |
| [nodemailer](https://nodemailer.com) | SMTP ile mail gönderme |
| [imapflow](https://imapflow.com) ve [mailparser](https://nodemailer.com/extras/mailparser/) | Gelen kutusundaki geri dönen mailleri okuma |
| [SheetJS (xlsx)](https://sheetjs.com) | Excel ve CSV okuma, rapor yazma |
| [multer](https://github.com/expressjs/multer) | Dosya yükleme |
| [html-to-text](https://github.com/html-to-text/node-html-to-text) | Maillerin düz metin sürümü |
| React, Vite, Phosphor Icons, Geist | Arayüz (yalnızca derleme sırasında) |

## Kurulum ve çalıştırma

### Windows (en kolayı)

1. Bu sayfadaki yeşil **Code** düğmesinden **Download ZIP** ile indir ve bir klasöre çıkar.
2. [Node.js LTS](https://nodejs.org) kurulu değilse kur.
3. Klasördeki **`baslat.bat`** dosyasına çift tıkla.

İlk açılışta paketler kurulur ve arayüz hazırlanır (bir iki dakika sürebilir). Sonra tarayıcıda `http://localhost:3737` kendiliğinden açılır. Siyah pencereyi kapatınca bot da kapanır.

### Terminalden (Windows, macOS, Linux)

```bash
git clone https://github.com/YusaHanC/toplu-mail-botu.git
cd toplu-mail-botu
npm install
npm start
```

Ardından tarayıcıda `http://localhost:3737` adresini aç. Başka bir port için: `PORT=3838 npm start` (Windows PowerShell'de `$env:PORT=3838; npm start`).

## Kullanım

1. **Bağlantı:** Sağlayıcını seç (Gmail, Yandex, Hosting), kullanıcı adı ve uygulama şifresini yaz, **Kaydet ve test et** de. Altındaki **Geri dönen mailler** bölümünden gelen kutusunu da test et.
2. **Alıcılar:** Excel veya CSV dosyasını sürükle. İlk satır sütun başlıkları olmalı. **Adresleri kontrol et** ile mail almayan alan adlarını ve daha önce geri dönmüş adresleri ayıkla.
3. **Şablon:** Konuyu ve HTML'i yaz ya da `.html` dosyası yükle. `{{Sütun Adı}}` yazdığın yere her alıcının o sütundaki değeri gelir (büyük/küçük harf ve boşluk fark etmez). İstersen ek dosya ekle.
4. **Gönder:** Özeti kontrol et, kendine test maili at, hızı ayarla ve başlat.

Gönderim ekranında her alıcının sonucu bir damgayla görünür:

| Damga | Anlamı |
| --- | --- |
| **Gönderildi** | Mail sunucun maili kabul etti. |
| **Geri döndü** | Mail gitti ama karşı taraf sonradan reddetti (adres yok, kutu dolu, spam). Sebep ve sunucunun cevabı yanında yazar. |
| **Hata** | Mail sunucun maili hemen reddetti. **Hatalıları tekrar dene** ile yeniden sıraya alabilirsin. |
| **Atlandı** | Mükerrer, geçersiz, mail almayan alan adı veya daha önce "adres yok" diye dönmüş adres. Bunlara hiç gönderilmez. |

Gönderim sürerken **Duraklat / Devam et** istediğin an kullanılabilir. Şifre hatası, bağlantı kopması ya da sağlayıcı limiti gibi durumlarda bot kendiliğinden duraklar; sorunu düzeltip **Devam et** demen yeterli.

## Olmayan adresler nasıl bulunur

Çoğu mail sağlayıcısı (Yandex, Gmail) maili önce kabul eder, karşı sunucu adresi tanımazsa birkaç dakika içinde sana "teslim edilemedi" maili yollar. Bot bu yüzden iki şey yapar:

1. **Göndermeden önce:** Alan adının mail kabul edip etmediğine DNS'ten bakar (MX kaydı). Mail almayan alan adlarına gönderim yapılmaz.
2. **Gönderdikten sonra:** Gelen kutunu ve spam klasörünü yalnızca okuma modunda tarar, geri dönen mailleri bulur ve hangi alıcıya ait olduğunu eşleştirir. Gönderim sürerken 2 dakikada bir, bittikten sonra 3 gün boyunca 10 dakikada bir kendiliğinden bakar. **Şimdi kontrol et** ile hemen de baktırabilirsin.

"Böyle bir adres yok" ve "alan adı mail almıyor" diye dönen adresler `data/gecersiz-adresler.json` dosyasına yazılır ve sonraki gönderimlerde kendiliğinden atlanır. Listeyi **Olmayan adresler** düğmesiyle Excel olarak indirebilirsin. Bot gelen kutundaki hiçbir maili silmez, taşımaz veya okundu yapmaz.

Kısa sürede çok sayıda mail geri dönerse (en az 5 ve gönderilenlerin %10'u) gönderim kendiliğinden duraklar. Bu, sağlayıcının hesabını spam şüphesiyle kilitlemesini önlemek içindir.

## Sağlayıcı ayarları

### Yandex

1. **IMAP'i aç:** Yandex Posta → Ayarlar → **E-posta programları** → "IMAP ile" erişim seçeneğini işaretle.
2. **Uygulama şifresi oluştur:** Yandex ID → Güvenlik → **Uygulama şifreleri** → tür olarak **Posta** seç. Çıkan şifreyi botta şifre alanına yaz. Aynı şifre hem gönderim hem gelen kutusu için kullanılır.
3. **Hızı düşür:** Gönder ekranında **Önerileni uygula** de (mailler arası 20 saniye, saatte 100, günde 500). Yandex kısa sürede çok sayıda benzer mail gönderen ya da olmayan adreslere yazan hesabı 24 saat kilitler; kilitliyken göndermeye çalışmak süreyi uzatır. Bot bu kilidi fark edince gönderimi kendisi durdurur.

Sunucu bilgileri bot içinde hazırdır: SMTP `smtp.yandex.com:465` (SSL), IMAP `imap.yandex.com:993` (SSL).

### Gmail

Google hesabında 2 adımlı doğrulamayı aç, ardından **Uygulama şifreleri** sayfasından bir şifre oluştur. Kişisel Gmail hesapları günde yaklaşık 500 alıcıya izin verir; büyük listeler için hosting maili veya bir SMTP servisi kullan.

### Hosting / cPanel

Hosting firmanın verdiği bilgileri yaz. Genelde `mail.alanadin.com`, port 465 (SSL) veya 587 (STARTTLS). Gelen kutusu sunucusu boş bırakılırsa SMTP sunucusuyla aynı kabul edilir.

## Gerçek mail atmadan deneme

```bash
npm run test-smtp
```

Windows'ta `deneme-smtp.bat` dosyasına çift tıklaman yeterli. Bağlantı ekranında **Deneme sunucusu**nu seç; kullanıcı adı ve şifre `deneme`. Mailler gerçekten gitmez, `data/test-gelen/` klasörüne `.eml` olarak düşer. Alıcı adresinde geçen kelimeye göre farklı sonuçları deneyebilirsin:

| Adreste geçen | Sonuç |
| --- | --- |
| `yok` | Birkaç saniye sonra "böyle bir adres yok" diye geri döner |
| `dolu` | "Posta kutusu dolu" diye geri döner |
| `spam` | Spam klasörüne "reddedildi" bildirimi düşer |
| `iade` veya `bounce` | Sunucu maili hemen reddeder (Hata) |

Alıcılar ekranındaki **Örnek liste indir** ile hazır bir deneme listesi alabilirsin.

## Veriler nerede durur

Her şey proje klasöründeki `data/` klasöründe, yalnızca senin bilgisayarında durur:

| Dosya | İçerik |
| --- | --- |
| `data/smtp-ayarlari.json` | Bağlantı ayarları. **Şifre burada düz metin olarak durur.** |
| `data/gonderimler/` | Her gönderimin alıcı alıcı durumu |
| `data/gecersiz-adresler.json` | Olmayan adresler listesi |
| `data/ekler/` | Yüklediğin ek dosyalar |

`data/` klasörü `.gitignore` içindedir; projeyi paylaşırken ya da bir yere yüklerken bu klasörü asla ekleme. Sunucu yalnızca `127.0.0.1` üzerinden dinler ve başka sitelerden gelen istekleri reddeder; ağdaki başka bir cihaz ya da açtığın bir web sitesi senin hesabınla mail gönderemez.

## Sorumlu kullanım

Bu araç, izin vermiş kişilere mail göndermek içindir. Türkiye'de ticari elektronik ileti (kampanya, tanıtım, duyuru) göndermek için alıcının önceden onayı gerekir (6563 sayılı Kanun, İleti Yönetim Sistemi). Kişisel verileri işlerken KVKK'ya uymak da senin sorumluluğundadır. Spam, oltalama veya izinsiz ticari ileti için kullanmak lisansa aykırıdır.

## Geliştirme

```bash
npm run dev
```

Arayüz `http://localhost:5173` adresinde anlık yenilenerek açılır, istekler 3737 portundaki sunucuya gider.

```
server/   Express sunucu: SMTP, IMAP ile geri dönen mailler, Excel, gönderim kuyruğu
shared/   Şablon doldurma ve adres kuralları (arayüz ile sunucu ortak kullanır)
src/      React arayüz
tools/    Deneme SMTP ve IMAP sunucusu
docs/     README görselleri
data/     Ayarlar, gönderimler, ekler (ilk çalıştırmada oluşur, paylaşılmaz)
```

## Lisans

Bu projenin kaynak kodu herkese açıktır ama **serbest yazılım lisansıyla dağıtılmaz**. Özetle:

| Kullanım | Durum |
| --- | --- |
| Kişisel, hobi, öğrenme amaçlı ve ticari kazanç gütmeyen kullanım | Serbest |
| Kendi kullanımın için kodu değiştirmek | Serbest |
| Şirket, kurum veya ticari faaliyet için kullanmak | **Önceden izin gerekir** |
| Kopyalayıp dağıtmak, yeniden yayımlamak, satmak, hizmet olarak sunmak | **Önceden izin gerekir** |
| Spam, oltalama, izinsiz ticari ileti | Yasak |

Ticari kullanım veya dağıtım için önce **support@yusahancig.com.tr** adresine yazıp izin almalısın. Projenin kötüye kullanıldığını fark edersen yine bu adrese bildirebilirsin. Bağlayıcı metin [LICENSE](LICENSE) dosyasındadır.

---

<p align="center">
  <sub>© 2026 Yuşa Han Çığ (<a href="https://github.com/YusaHanC">YusaHanC</a>). Tüm hakları saklıdır. İletişim: support@yusahancig.com.tr</sub>
</p>
