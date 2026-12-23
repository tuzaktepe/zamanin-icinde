# Zamanın İçinde

[English](README.md) · [Kod haritası](docs/architecture/CODEMAP.md) · [Gizlilik](PRIVACY.md) · [Katkı](CONTRIBUTING.md)

Zamanın İçinde, kişisel takvimi ve gökyüzünü aynı uygulamada gösterir. Bugün ekranı cihazın gerçek saatini izler. Planetarium'da seçtiğiniz tarih yalnızca simülasyonu etkiler.

## Özellikler

- Zamanları ekleyin, düzenleyin, gruplayın ve silin. Doğum günlerini, 29 Şubat kayıtlarını ve Türkiye'deki resmî tatilleri takip edin. Dini tatil verileri 2026–2030 dönemini kapsar.
- Ay evrelerini, tutulmaları, gezegen konumlarını, retroları ve burç geçişlerini inceleyin. Yörünge ve zodyak görünümlerinde yakınlaştırın ve zamanda gezinin.
- Gözlemci şehri seçin, görsel gökyüzü olaylarına bakın ve eksiksiz doğum verileriyle tropikal Placidus haritası hesaplayın.
- Gökyüzü kartı paylaşın. Android'de izinle rehberden doğum günü alın, yerel bildirim kurun ve iki boyuttaki widget'ları kullanın.

Widget, uygulama kapalıyken takvim etiketlerini yenileyebilir. Gökyüzü satırlarının hesap saati görünür. Veri eskidiğinde güncel konumlar için uygulamayı açın.

## Gizlilik ve yer araması

Kişisel kayıtlar ve kurtarma kopyaları tarayıcıda veya Android WebView verilerinde tutulur. Android yedeklemesi açık. Widget, bildirim ve paylaşılan görseller kişisel ayrıntıları gösterebilir. [Veri saklama ve silme koşullarını](PRIVACY.md) inceleyin.

Doğum yeri veya gökyüzü konumu için arama düğmesine basıldığında girilen yer metni [Open-Meteo’ya](https://open-meteo.com/en/terms) gider. Uygulama [GeoNames](https://www.geonames.org/) kaynaklı sonuçları filtreler ve biçimlendirir. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) geçerlidir. Ücretsiz hizmet ticari olmayan kullanımla sınırlıdır. Yayına almadan önce [kotaları ve atıf koşullarını](THIRD_PARTY_NOTICES.md#location-results) kontrol edin.

## Ekran görüntüleri

Mobil web derlemesi, Chrome, 390 × 844. Saat sabitlendi. Ekranlardaki kayıtlar kurgusaldır.

<img src="docs/screens/today.png" width="235" alt="Bugün ekranında örnek doğum günü ve gökyüzü olayları"> <img src="docs/screens/times.png" width="235" alt="Zamanlar ekranında üç örnek etkinlik">

## Kurulum ve doğrulama

CI ile aynı Node 24.13.1 sürümünü ve npm kullanın. Geliştirme sunucusunu yerelde tutun ve yalnızca örnek kayıtlarla deneyin. PowerShell'de gerekirse npm.cmd kullanın.

```sh
npm ci
npm run dev
```

Terminalde gösterilen yerel adresi açın. React 19 ve TypeScript kodu web'de Vinext/Cloudflare ile, Android'de Vite ve Capacitor 8 ile çalışır. Astronomy Engine anlık gökyüzünü, Swiss Ephemeris WASM doğum haritasını ve evleri hesaplar. Kayıtlar localStorage’da, doğrulama özetleri IndexedDB’de tutulur. Doğrulama yapılamazsa kayıtları inceleyin ve kurtarmayı onaylamadan önce yerel bir kopya oluşturun. D1 örneği isteğe bağlıdır.

```sh
npm run typecheck
npm run lint
npm run test:focus -- tests/date-utils.test.ts
npm run test:astro
npm run test:widget
npm test
```

Son komut web üretim derlemesini ve Node testlerinin tamamını çalıştırır. Yalnız web çıktısı için `npm run build` kullanın. Android için JDK 21 ve Android SDK 36 kurun. ANDROID_HOME veya android/local.properties ile SDK yolunu tanımlayın.

```powershell
npm.cmd run android:sync
cd android
.\gradlew.bat :app:testDebugUnitTest :app:lintDebug :app:assembleDebug
```

Linux ve macOS'ta `bash gradlew` kullanın. Test cihazı veya emülatör bağlıyken `:app:connectedDebugAndroidTest` çalıştırılabilir. APK çıktısı `android/app/build/outputs/apk/debug/` altındadır.

## Sınırlar ve sıradaki işler

Faz 2 fiziksel Android kabulü henüz tamamlanmadı. Her iki widget boyutu, bildirim izinleri, süreç kapanması ve sürüm yükseltme gerçek cihazda sınanmalı. Tarayıcı testleri Android köprüsünü taklit eder. Uygulama verileri temizlenirse aynı cihazdaki kurtarma kopyası da silinebilir. Placidus bazı enlemlerde geçerli sonuç vermez.

[Veri sözleşmelerini](docs/architecture/SOURCE-OF-TRUTH.md), [test rehberini](docs/architecture/TEST-IMPACT.md) ve [katkı adımlarını](CONTRIBUTING.md) inceleyin. Bağımsız hesap referansları, cihaz kabulü, erişilebilirlik ve kaynak izinleri yol haritasında. Güvenlik konuları için [özel bildirim kurallarını](SECURITY.md) izleyin.

## Yayın durumu

Kaynak deposu hazırlık aşamasında. [Yol haritasını](ROADMAP.md) ve [yayın listesini](docs/RELEASE-CHECKLIST.md) inceleyin.

## Lisans

Özgün proje kodu [GNU Affero Genel Kamu Lisansı, yalnızca sürüm 3](LICENSE) (`AGPL-3.0-only`) kapsamındadır. Yürürlükteki hukukun izin verdiği ölçüde garanti verilmez. Üçüncü taraf içerikler kendi [lisans ve telif koşullarını](THIRD_PARTY_NOTICES.md) korur.

Bu kaynak ağacı derleme betiklerini ve Gradle Wrapper’ı içerir. Swiss Ephemeris kurulumda npm üzerinden kilitli tarayıcı paketiyle gelir. Depoda APK veya Swiss WASM bulunmaz. Derlenmiş çıktı paylaşmadan veya uygulamayı genel erişime açmadan önce [kaynak ve dağıtım koşullarını](docs/SOURCE-DISTRIBUTION.md) inceleyin.
