# Kılavuz

Bunların hepsini senin yerine Claude yapar. Bu sayfa, elle render almak ya da sahneyi kendin değiştirmek istersen diye var.
[English](guide.md) · [README'ye dön](../README.tr.md)

- [Hızlı başlangıç](#hızlı-başlangıç)
- [Seçenekler](#seçenekler)
- [Örnekleri render etme](#örnekleri-render-etme)
- [Altyazı](#altyazı)
- [Blender karelerinden video yapma](#blender-karelerinden-video-yapma)
- [Kendi sayfanı kullanma](#kendi-sayfanı-kullanma)
- [İnternetsiz kullanım ve yazı tipleri](#i̇nternetsiz-kullanım-ve-yazı-tipleri)
- [Repo içeriği](#repo-içeriği)
- [Bilinen sınırlar](#bilinen-sınırlar)

## Hızlı başlangıç

Tek komut, skill'i kurmadan, içinde adın geçen beş saniyelik bir video yapar. Node.js, ffmpeg, Chrome ya da Edge ve git gerekir.
Video, bulunduğun klasöre `hello.mp4` adıyla yazılır:

```powershell
npx --allow-git=root github:cumalibilgic/cinematic-3d-video --hello "Ada"
```

npm 12, GitHub'dan yalnızca `--allow-git=root` ile indirir (yoksa `EALLOWGIT` hatası verir). Bu seçenek yalnızca o komut için
geçerlidir; eski sürümler onu yok sayar. PowerShell betik çalıştırmanın kapalı olduğunu söylerse `npx` yerine `npx.cmd` yaz.

Reponun bir kopyasında aynısı `node scripts\render.mjs --hello "Ada"` komutudur. Telefon için `--size vertical`, başka bir dosya adı
için `--out ada.mp4` ekle. Eksik bir araç varsa `--doctor` onu kuran komutu yazar.

Kendi sahneni de aynı yolla, [hazır bir görünümden](#örnekleri-render-etme) oluşturabilirsin. Komut, sahneyi önizleyen ve render eden
komutları yazar:

```powershell
npx --allow-git=root github:cumalibilgic/cinematic-3d-video --init my-video --look dark-studio
```

Yazılan komutlar npx'in indirme önbelleğini gösterir ve npm bu önbelleği silebilir. Sonradan çalıştırmak için sahnenin önüne npx
kısmını koy, örneğin `npx --allow-git=root github:cumalibilgic/cinematic-3d-video my-video\index.html --serve`.

Reponun bir kopyasıyla çalışmak istersen bunları onun klasöründe çalıştır:

```powershell
# 1. Node, ffmpeg ve Chrome yerinde mi?
node scripts\render.mjs --doctor

# 2. Deneme sahnesinden 2 saniyelik video al
node scripts\render.mjs templates\smoke-test.html --out smoke.mp4 --duration 2 --width 640 --height 360

# 3. Başlangıç sahnesiyle bir klasör oluştur ve birkaç kareye bak
node scripts\render.mjs --init my-video
node scripts\render.mjs my-video\index.html --stills 0,3,5.6,7.5 --out my-video\stills

# 4. Videonun tamamını render et
node scripts\render.mjs my-video\index.html --out my-video\video.mp4 --scale 2
```

Log, hangi WebGL renderer'ın kullanıldığını yazar; işi ekran kartının yapıp yapmadığını oradan görürsün.

## Seçenekler

Bunları `node scripts\render.mjs my-video\index.html` komutunun sonuna ekle. Tam liste `--help` çıktısında.

### Render'dan önce bakmak

| Seçenek | Ne yapar |
|---|---|
| `--serve` | Tarayıcı için bir önizleme adresi verir: oynat, durdur, kare kare ilerle, güvenli alanı göster. Sahneyi kaydedince kendiliğinden yenilenir. Ses yoktur; müziğe göre hareket eden bir sahne orada durgun görünür ([aşağıya bak](#müzikli-sahneyi-kontrol-etmek)). Videonun `--size` ve `--fps` değerlerini buna da yaz. `--port 8080` portu seçer, `--port 0` boş bir port bulur |
| `--check` | Render etmeden sahneyi denetler: WebGL, sayfa hataları, yüklenemeyen dosyalar, eksik yazı tipleri |
| `--stills 0,2,4,6 --out stills` | Yalnızca bu saniyeleri PNG olarak verir |
| `--sheet` | `--stills` ile: kareleri tek resimde de toplar |

### Boyut ve kalite

| Seçenek | Ne yapar |
|---|---|
| `--size vertical` | `720p`, `1080p` (varsayılan), `1440p`, `4k`, `vertical` / `reels` / `shorts` / `story` / `tiktok` (1080x1920), `portrait` (1080x1350), `square`, `ultrawide` (2560x1080) ya da `WxH`. `--width` ve `--height` bunu geçersiz kılar |
| `--scale 2` | İki kat büyük render edip küçültür, kenarlar daha pürüzsüz olur |
| `--blur 8 --shutter 0.5` | Hareket bulanıklığı: kare başına 8 alt kare, yarım kare açık kalan obtüratör |

### Ses

| Seçenek | Ne yapar |
|---|---|
| `--audio muzik.mp3` | Müzik ekler. Sahne ses şiddetini `audio(t)` ile okuyabilir |
| `--audio-start 30` | Müziği 30. saniyesinden, örneğin nakarattan başlatır |
| `--audio-fade 1.5` | Müziği aniden kesmez, son 1,5 saniyede kısarak bitirir (`--sfx` sesleri kısılmaz; müzik yoksa onlar kısılır) |
| `--sfx efektler.json` | Sahnenin belirli anlarına ses efekti koyar: `[{ "file": "vurus.wav", "at": 2.5 }]`. Dosyan yoksa hazır sesleri kullan: `{ "sound": "whoosh", "at": 1 }`; diğerleri `riser`, `hit`, `click`, `pop`, `ping`, `boom`, `glitch`, `chime` ve `drone` (`--list-sounds` listeler) |
| `--loudnorm` | Sesi çoğu video platformunun seviyesi olan -14 LUFS'e getirir |

#### Müzikli sahneyi kontrol etmek

`--serve` önizlemesi müziği okumaz; orada `audio(t)` sıfır verir ve sahne müzik yokmuş gibi hareket eder. Müziğe nasıl tepki
verdiğini görmek için `--audio`'yu birkaç kareye ya da videonun kısa bir parçasına ekle:

```powershell
# iki kare: müziğinde bir vuruşun üstüne ve iki vuruşun arasına denk gelen anları seç
node scripts\render.mjs sahne.html --audio muzik.mp3 --stills 1,1.25 --sheet --out kareler
# 8. ile 12. saniye arası, sesli, küçük ve hızlı (dikey video için 360x640)
node scripts\render.mjs sahne.html --audio muzik.mp3 --start 8 --end 12 --width 640 --height 360 --out deneme.mp4
```

İkisine de son videodaki `--audio-start` değerini ver, böylece kareler müziğin aynı yerini izler. Atışın gücü, son kareye
ya da klibin sonuna kadarki en yüksek ana göre ölçeklenir; burada zamanlamaya bak. Gücü son videodaki gibi görmek için
videonun sonuna yakın bir kare de ekle.

### Çıktı

| Seçenek | Ne yapar |
|---|---|
| `--out video.mp4` | `.mp4`, `.mov` ya da `.webm` |
| `--out logo.webm --alpha --query alpha` | Saydam arka plan (WebM VP9, ProRes 4444 için `.mov`) |
| `--out frames\frame_%05d.png` | After Effects, Premiere ya da DaVinci için numaralı PNG kareler |
| `--poster 4` | 4. saniyedeki kareyi kapak görseli olarak `video.poster.png` adıyla da yazar |
| `--gif` | Döngüde oynayan küçük bir önizlemeyi `video.gif` adıyla da yazar |
| `--share 10` | Sohbet uygulamaları ve e-posta için en fazla 10 MB'lık bir kopya da yazar: `video.share.mp4`. Uzun videoda görüntü küçülür |

Ses, saydamlık ve diğer biçimler için: [`references/formats.md`](../references/formats.md) (İngilizce).

### Otomatik kontroller

| Seçenek | Ne yapar |
|---|---|
| `--qa` | Siyah, çok karanlık ya da patlamış kareleri, donan ya da titreyen bölümleri, kesilen, önü kapanan ya da zor okunan yazıları bildirir. `video.mp4.qa.json` dosyasını yazar. `--sheet` ile uyarı olan kareler kırmızı çerçeve alır |
| `--qa-strict` | Uyarı varsa çıkış kodu 1 olur |
| `--qa-allow flicker@2-3` | Sahnenin bilerek yaptığı bir efekti kabul eder |
| `--qa-loop` | Döngünün birleşme yerinin belli olup olmadığına bakar |

### Hız

| Seçenek | Ne yapar |
|---|---|
| `--workers 4` | Dört Chrome aynı anda videonun farklı bölümlerini render eder. `auto`, bilgisayarına göre 1-4 arası seçer |
| `--compositing gpu` | Chrome'un sayfayı nerede birleştireceği; WebGL ekran kartında kalır. Varsayılan `auto`, ekran görüntüleri yavaşsa CPU'ya geçer. CPU bir AMD dizüstünde 8-12 kat hızlı, bir NVIDIA dizüstünde 1,5-2 kat yavaştı |
| `--timeout 180` | Büyük model ya da çok doku yükleyen sahneyi 180 saniyeye kadar bekler (varsayılan 60) |

## Örnekleri render etme

Örnekler başlangıç sahnesinin `lib/` klasörünü kullanır; bu yüzden repo kökünden `--root .` ile render edilir:

```powershell
node scripts\render.mjs examples\pulse\index.html --root . --out pulse.mp4 --scale 2
node scripts\render.mjs examples\audio-reactive\index.html --root . --audio muzik.mp3 --out muzikli.mp4
node scripts\render.mjs examples\vertical-social\index.html --root . --size vertical --out sosyal.mp4
```

| Örnek | Ne gösterir |
|---|---|
| [`pulse`](../examples/pulse) | Beş çekimli, kesmeli lansman filmi |
| [`title-reveal`](../examples/title-reveal) | Logo ve başlık açılışı |
| [`product-turntable`](../examples/product-turntable) | Stüdyo ışığında dönen ürün |
| [`fly-through`](../examples/fly-through) | Kamera turu |
| [`kinetic-type`](../examples/kinetic-type) | Harf harf kurulan kelimeler |
| [`3d-title`](../examples/3d-title) | Küplerden kurulan 3D başlık; `--qa` onu sayfa yazısı gibi denetler |
| [`data-bars`](../examples/data-bars) | Büyüyen çubuklar ve sayaçlar, 3D çubukları izleyen etiketler |
| [`vertical-social`](../examples/vertical-social) | Harekete geçirici bir kartla biten 1080x1920 ürün reklamı |
| [`app-promo`](../examples/app-promo) | Üç ekran görüntüsünden uygulama tanıtımı, her ekrana bir cümle |
| [`podcast-clip`](../examples/podcast-clip) | Mikrofon, sesi izleyen dalga (`--audio`) ve `captions.srt` dosyasından altyazı |
| [`audio-reactive`](../examples/audio-reactive) | `--audio` ile verilen müziğe göre atan sahne; müziksiz de hareket eder |

Bir örneği kendi videona çevirmek için ondan yeni bir klasör başlat; gereken her şey klasörün içinde gelir:

```powershell
node scripts\render.mjs --init my-video --example pulse
```

Ya da kendi nesnesi, hareketi ve sesleri olan hazır bir görünümle başla:

```powershell
node scripts\render.mjs --init my-video --look dark-studio
```

| Görünüm | Ne gösterir | Neye uygun |
|---|---|---|
| `dark-studio` | Parlak koyu zeminde kamera objektifi, tek ve yavaş kamera hareketi (10 sn) | Saat, kozmetik, elektronik |
| `bright-minimal` | Ekranını kendi kuran telefon, sonra öne çıkan kartlar (8 sn) | Uygulama, finans, sağlık, eğitim |
| `bold-pop` | Zıplayan top, üç sert kesme, her kesmede yeni renk (7 sn) | Reels, kampanya, genç markalar |

Komut, sırada ne çalıştıracağını yazar. Sesler `cues.json` dosyasındadır; sessiz video için `--sfx` seçeneğini yazma.

## Altyazı

Sosyal medyada videoların çoğu sessiz izlenir. Sahnenin yanına bir SRT ya da WebVTT dosyası koy ve videonun içine yazdır:

```js
import { installCaptions, parseCaptions } from './lib/captions.js';
const captions = installCaptions(parseCaptions(await (await fetch('./captions.srt')).text()), { words: true });
// update(t) içinde:
captions.update(t);
```

`words: true` söylenen kelimeyi renklendirir. `lib/captions.js` başlangıç sahnesiyle gelir; eski bir sürümle açtığın klasöre bu
dosyayı `templates/starter/lib/` içinden kopyala.

## Blender karelerinden video yapma

Blender her kareyi ayrı bir PNG olarak yazar. Bu komut onları sesi, kontrolleri ve kapak resmiyle videoya çevirir:

```powershell
node scripts\render.mjs --from-frames frames --fps 30 --out video.mp4 --audio muzik.mp3 --qa --poster
```

Hangi programdan gelirse gelsin numaralı PNG'lerle (`frame_0001.png`, ...) çalışır. `--fps` olarak karelerin hazırlandığı
hızı yaz. Eksik ya da bozuk kare varsa hangisi olduğunu söyler. `--qa` burada görüntüyü kontrol eder, yazıyı etmez.

## Kendi sayfanı kullanma

Bir web sayfası `window.seek(t)` (`t` saniyesindeki kareyi senkron olarak çizer) ve `window.__duration` tanımlıyor,
`window.__ready = true` yapıyorsa render edilebilir. Three.js, düz WebGL, Canvas, SVG ya da GSAP timeline kullanabilir.
Hareket eden her şey yalnızca `t`'ye bağlı olmalı. Ayrıntılar: [`references/contract.md`](../references/contract.md)
(İngilizce).

### Film görünümü

Başlangıç sahnesinden yapılan sahneler, `createStage({...})` çağrısına film görünümü ekleyebilir. Üçü de varsayılan
olarak kapalıdır ve saydam videoda uygulanmaz:

```js
const stage = createStage({ /* ... */ vignette: 0.4, grain: 0.05, dof: { focus: 8 } });
// update(t) içinde, kamera hareket ederken ana nesneyi net tutmak için:
stage.setFocus(camera.position.distanceTo(hero.position));
```

| Seçenek | Ne yapar |
|---|---|
| `vignette: 0.4` | Köşeleri karartır (0..1; 0.3-0.5 hafif durur). En çok açık renkli arka planda belli olur |
| `grain: 0.05` | Film greni (0..1; 0.04-0.08 hafif durur). Aynı kare her seferinde aynı greni alır. Dosyayı çok büyütür: 3 saniyelik 1080p bir klip 0.07'de 0,5 MB'tan 2,4 MB'a çıktı |
| `dof: { focus: 8 }` | Alan derinliği: kameradan `focus` birim uzaktaki şeyler net kalır, gerisi bulanıklaşır. `aperture` (varsayılan 0.001) bulanıklığın ne kadar çabuk arttığını, `maxblur` (varsayılan 0.006) ne kadar olacağını belirler. Sahne iki kez çizildiği için render yavaşlar |

Gren açıkken `--qa` duran bir çekimi hareket edenden ayıramaz; `--blur` greni ortalar, bu yüzden gren daha zayıf görünür.
Alan derinliği her nesneyi dolu sayar: ana nesnenin önündeki bir parıltı ya da cam ve parçacıklar, kendi derinliklerine ya
da arkalarındakine göre bulanıklaşır. Perspektif kamera gerekir.

## İnternetsiz kullanım ve yazı tipleri

Three.js r170 ile Inter ve JetBrains Mono yazı tipleri başlangıç sahnesiyle birlikte gelir. Bu yüzden sahne internetsiz
render edilir ve yazılar her bilgisayarda aynı görünür. Sahne bilgisayarda olmayan bir yazı tipi isterse `--check` uyarır.

Sahnenin indirdiği diğer dosyalar (yazı tipleri, modeller, CDN'den eklentiler) ilk render'da
`~/.cache/cinematic-3d-video` klasöründe saklanır, sonraki render'lar internetsiz çalışır. `--no-cache` bunu kapatır. Sunucusu
içeriğin değiştiğini söyleyen dosyalar (`Cache-Control: no-store` ya da `no-cache`) saklanmaz.

## Repo içeriği

| Yol | Nedir |
|---|---|
| `SKILL.md` | Claude'un izlediği talimatlar |
| `references/` | Sayfa sözleşmesi, sinematografi, denenmiş altı görünüm, kendi logon ve ekran görüntülerin, biçimler, Blender, sorun giderme |
| `scripts/render.mjs`, `scripts/lib/` | Render aracı: Chrome ve ffmpeg, npm bağımlılığı yok |
| `scripts/selftest.mjs` | Testler, bkz. [CONTRIBUTING.md](../CONTRIBUTING.md) |
| `templates/starter/` | Three.js başlangıç sahnesi; Three.js ve yazı tipleri içinde |
| `templates/blender/` | Blender şablonu (Cycles, varsa ekran kartında) |
| `templates/hello/` | `--hello` komutunun sahnesi |
| `templates/smoke-test.html` | Araçlarını deneyen küçük sahne |
| `examples/` | Yukarıdaki örnekler |
| `evals/` | Skill'in iki sürümünü aynı isteklerle karşılaştırır, bkz. [evals/README.md](../evals/README.md) |
| `.claude-plugin/` | Claude Code'un bu repoyu plugin olarak kurabilmesi için |

## Bilinen sınırlar

- **Görünüm:** başlangıç sahnesi bir NVIDIA ekran kartında (Chrome 158) gözle ayarlandı. Başka bir ekran kartında ya da
  ekran kartı olmadan küçük farklar olabilir, önce birkaç kareye bak.
- **Hareket bulanıklığı** render süresini `--blur` değeri kadar katlar, yalnızca son render'da kullan. Gamma uzayında
  ortalanır, tipik hareketler için bu yeterlidir.
- **Saydam video:** `--alpha` sayfayı saydam yapar, sahnenin de arka plan çizmemesi gerekir. Başlangıç sahnesi bunu
  `--query alpha` ile (ya da `createStage({ alpha: true })`) yapar: arka plan, zemin, sis ve bloom kapanır.
- **Yükseklik:** en az 160 px; daha kısasında headless Chrome kilitlendiği için render aracı bunu reddeder.
- **Blender:** Blender 4.2 LTS, 4.5 LTS ve 5.3'te, NVIDIA (OptiX), AMD (HIP) ve CPU ile (`--device cpu`, o AMD ekran
  kartından yaklaşık 3 kat yavaş) çalıştırıldı. Yeni bir bilgisayarda önce `--frames 2` ile dene. Ayarlar ve süreler
  [`references/blender.md`](../references/blender.md) dosyasında (İngilizce). Şablonun değiştirilmemiş çıktısı:

  ![Blender şablonunun çıktısı](../templates/blender/preview.gif)
