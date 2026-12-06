# cihan.log stüdyo

Günlük yazı videoları için küçük bir uygulama. Üstte gün içinde çektiğiniz video, altta canlı yazılıyormuş gibi akan bir belge. Metni yazarsınız, videoyu seçersiniz, Reels'e hazır 1080×1920 videoyu indirirsiniz.

Mac'te ve iPhone'da tarayıcıda çalışır. Kurulum gerektirmez. Videolarınız ve metinleriniz hiçbir yere yüklenmez, her şey kendi cihazınızda üretilir.

---

## Kurulum (bir kerelik, yaklaşık 5 dakika)

**1. GitHub'da boş bir depo açın**
- [github.com](https://github.com) adresinde oturum açın (hesabınız yoksa ücretsiz açabilirsiniz).
- Sağ üstteki **+** düğmesine, sonra **New repository**'ye tıklayın.
- *Repository name* alanına `studyo` yazın.
- **Public** seçili olsun. Ücretsiz GitHub Pages yalnızca herkese açık depolarda çalışır. Depoda sadece uygulamanın kodu durur, videolarınız ya da metinleriniz durmaz.
- **Create repository**'ye tıklayın.

**2. Dosyaları yükleyin**
- Açılan sayfada **uploading an existing file** bağlantısına tıklayın.
- Zip'i açın, çıkan `cihanlog-studyo` klasörüne girin.
- İçindeki **her şeyi** (`index.html`, `css`, `js`, `fonts`, `sounds`, `icons` ve diğer dosyalar) seçip tarayıcıdaki yükleme alanına sürükleyin. Klasörün kendisini değil, içindekileri sürükleyin: `index.html` deponun en üstünde olmalı.
- Yükleme bitince alttaki **Commit changes** düğmesine basın.

**3. Siteyi açın**
- Deponun **Settings** sekmesine, soldaki menüden **Pages**'e girin.
- *Build and deployment* bölümünde *Source* olarak **Deploy from a branch** seçin.
- *Branch* olarak **main** ve **/ (root)** seçip **Save**'e basın.
- 1–2 dakika sonra sayfanın üstünde adresiniz görünür:
  `https://KULLANICI-ADINIZ.github.io/studyo/`

**4. Cihazlarınıza ekleyin**
- **iPhone:** Adresi Safari'de açın → Paylaş düğmesi → **Ana Ekrana Ekle**. Uygulama artık ana ekranda bir simge olarak durur.
- **Mac:** Adresi Safari'de açın → **Dosya → Dock'a Ekle** (macOS Sonoma ve sonrası). Ya da adresi yer imlerine ekleyin.

---

## Kullanım

### 1. Üst video
**Videoyu seç** ile galeriden videoyu seçin.
- **Başlangıç:** Videonun hangi saniyeden başlayacağını ayarlar.
- **Kadraj:** Önizlemenin üst kısmını parmağınızla (Mac'te fareyle) sürükleyerek kadrajı kaydırın. **Yakınlaştır** ile büyütün.
- **Video sesi:** Videonun kendi sesinin düzeyi. Müzik ekleyecekseniz kısabilirsiniz.

### 2. Yazı — iki mod var

**Yapıştır modu**
Metni Notlar'da ya da başka bir yerde istediğiniz kadar düzelterek yazın, sonra buraya yapıştırın. Uygulama doğal bir yazma ritmi uydurur: noktalarda duraksar, paragraf aralarında bekler, birkaç yerde yazım hatası yapıp siler.
- **Yazım hatası:** Kaç yerde hata yapılıp silineceğini seçer (0–5).
- **Ritmi değiştir:** Aynı metni farklı bir ritimle yeniden dağıtır.

> İpucu: Metni Mac'te Notlar'a yazarsanız iCloud ile iPhone'a geçer, orada yapıştırıp videoyu galeriden seçebilirsiniz.

**Kayıt modu**
**Yazmaya başla**'ya basın ve metni uygulamanın içindeki sayfaya kendiniz yazın. Kayıt ilk tuşa bastığınızda başlar. Her tuşa bastığınız an, duraksamalarınız ve sildiğiniz her şey kaydedilir. Bitirince **Bitir**'e basın. Videoda gerçek yazışınız, süreye sığacak kadar hızlandırılmış olarak oynar. Uzun düşünme araları yazma kısmından daha çok kısaltılır, böylece video takılmadan akar.

> Kayıt modu için Mac klavyesi daha doğal sonuç verir. iPhone'da otomatik düzeltme kapalıdır, ama klavyenin önerdiği kelimeye dokunursanız kelime bir anda yazılır.

**Sarı cümle**
Metinden bir cümleyi bu alana yapıştırın. Yazı bitince o cümle sarıyla vurgulanır.

### 3. Görünüm ve ses
- **Hesap adı / Belge adı:** Sekmede görünen ad. Boş bırakırsanız "Gün 12 · cihan.log" gibi otomatik olur.
- **Diğer sekmeler:** Boş bırakırsanız önceki iki günün sekmeleri görünür. İsterseniz her satıra bir sekme adı yazın.
- **Sekme rengi, yazı tipi** (Times, Arial, Daktilo), **yazı boyu.**
- **Klavye sesi:** Gerçek mekanik klavye kayıtları. *Derin (Topre)*, *Dengeli (MX Brown)*, *Tıkırtılı (MX Blue)* ya da *Kapalı*. **Dinle** ile deneyin.

### 4. Süre
- **Video süresi:** Varsayılan 45 sn.
- **Yazı bittikten sonra:** Yazı bittikten sonra imlecin kaç saniye yanıp söneceği. Varsayılan 4 sn. Bu sürede sarı cümle belirir ve üst videodaki kapanış hareketi görünür.

Altta yazının saniyede kaç harf akacağı yazar. Çok hızlıysa uyarı çıkar.

### Videoyu oluştur
- **▶** ile önce önizleyin.
- **Videoyu oluştur**'a basın. Kayıt gerçek zamanlı sürer (45 sn'lik video yaklaşık 45 sn'de hazırlanır). **Bu sırada ekranı kilitlemeyin ve uygulamadan çıkmayın.**
- **iPhone:** **Fotoğraflara kaydet / Paylaş** → **Videoyu Kaydet**.
- **Mac:** **İndir**.
- Müziği Instagram'da paylaşırken ekleyin.
- Video oluşunca gün sayısı kendiliğinden bir artar. Bunu kutucuktan kapatabilir ya da sağ üstteki "Gün" alanından elle değiştirebilirsiniz.

---

## Bilmekte fayda var
- **Tarayıcı:** Safari önerilir, MP4 üretir. Chrome'un yeni sürümleri de MP4 üretir. Eski bir tarayıcı WebM üretirse uygulama uyarır.
- **Kayıtlar cihaza özel:** Metin, kayıt ve ayarlar o cihazın tarayıcısında saklanır. Mac'teki taslak iPhone'da görünmez.
- **Kısa video:** Seçtiğiniz video 45 sn'den kısaysa son kısımda görüntü son karede durur. Uygulama bunu önceden uyarır.
- **Güncelleme:** Değiştirdiğiniz dosyaları GitHub'a yeniden yüklediğinizde site birkaç dakika içinde güncellenir. iPhone'da eski sürüm görünürse uygulamayı kapatıp yeniden açın.

---

## Dosyalar

```
index.html          sayfa
css/                görünüm
js/app.js           arayüz, önizleme ve video kaydı
js/render.js        her kareyi çizer (video, sekmeler, belge, imleç, vurgu)
js/layout.js        satır kaydırma ve ölçüler
js/timeline.js      iki modun yazma zaman çizelgesi
js/recorder.js      Kayıt modunda tuş vuruşlarını kaydeder
js/audio.js         klavye sesleri
sounds/             klavye kayıtları (her paket için bir ses dosyası ve kesim listesi)
fonts/              yazı tipleri
icons/              ana ekran simgeleri
```

## Lisanslar
- Uygulama kodu: MIT (`LICENSE`).
- Klavye sesleri: [Mechvibes](https://github.com/hainguyents13/mechvibes) projesinin *Topre Purple Hybrid PBT*, *CherryMX Brown ABS* ve *CherryMX Blue ABS* paketlerindeki gerçek kayıtlardan kesildi. MIT lisanslı, bkz. `sounds/LICENSE-mechvibes.txt`.
- Yazı tipleri: Tinos, Arimo, Cousine ve Inter. SIL Open Font License 1.1, bkz. `fonts/LICENSE-*.txt`.
