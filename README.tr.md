<h1 align="center">cinematic-3d-video</h1>

<p align="center">
  <b>Bir cümle yaz, 3D videonu al.</b><br>
  Claude'un kodla 3D sahne yazmasını, kare kare render etmesini ve sana MP4 vermesini sağlayan bir <a href="https://docs.claude.com">Claude skill'i</a>.
</p>

<p align="center">
  <a href="https://github.com/cumalibilgic/cinematic-3d-video/actions/workflows/ci.yml"><img src="https://github.com/cumalibilgic/cinematic-3d-video/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/cumalibilgic/cinematic-3d-video/releases"><img src="https://img.shields.io/github/v/release/cumalibilgic/cinematic-3d-video" alt="Release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/cumalibilgic/cinematic-3d-video" alt="License: MIT"></a>
</p>

<p align="center">
  <a href="README.md">English</a> · <a href="#örnekler">Örnekler</a> · <a href="#kurulum">Kurulum</a> · <a href="#ne-isteyebilirsin">Ne isteyebilirsin</a> · <a href="docs/guide.tr.md">Kılavuz</a>
</p>

<p align="center">
  <img src="docs/pulse-tr.webp" width="100%" alt="PULSE: hayali bir API izleme aracı için 12 saniyelik lansman filmi"><br>
  <sub>PULSE, hayali bir API izleme aracının lansman filmi: 12 saniye, üç çekim, tamamı kod. Yapan: <a href="https://github.com/250541024">@250541024</a>.</sub>
</p>

## Hızlı başlangıç

**1.** Skill'i Claude Code'un içinde kur ([Node.js, git, ffmpeg ve Chrome ya da Edge](#kurulum) de gerekir):

```
/plugin install cinematic-3d-video --marketplace cumalibilgic/cinematic-3d-video
```

**2.** Bir video iste:

> "AURORA" için 10 saniyelik, parlayan halkalı, yavaş kamera dönüşlü sinematik bir 3D intro yap.

**3.** Claude sahneyi yazar, birkaç kareye bakıp kontrol eder, videoyu render eder ve sana MP4'ü verir.

Önce çalıştığını görmek ister misin? Aşağıdaki araçlar kuruluysa bu komut, içinde adın geçen beş saniyelik bir video yapar:

```bash
npx github:cumalibilgic/cinematic-3d-video --hello "Ada"
```

Video, bulunduğun klasöre `hello.mp4` adıyla kaydedilir. npx paketi kurmak için onay isterse `y` yaz.

Kendi sahnene başlamak için hazır bir görünüm seç: `dark-studio`, `bright-minimal` ya da `bold-pop`
([neye benziyorlar](docs/guide.tr.md#örnekleri-render-etme)). Bu komut `my-video` klasörünü oluşturur, önizleme ve render komutlarını yazar:

```bash
npx github:cumalibilgic/cinematic-3d-video --init my-video --look dark-studio
```

## Örnekler

<table>
  <tr>
    <td align="center"><a href="examples/title-reveal"><img src="examples/title-reveal/preview.webp" width="236" alt="Logo ve başlık açılışı"></a><br><sub>Başlık açılışı</sub></td>
    <td align="center"><a href="examples/product-turntable"><img src="examples/product-turntable/preview.webp" width="236" alt="Dönen ürün tanıtımı"></a><br><sub>Ürün tanıtımı</sub></td>
    <td align="center" rowspan="3"><a href="examples/vertical-social"><img src="examples/vertical-social/preview.webp" width="284" alt="Dikey sosyal medya reklamı"></a><br><sub>Reels ve Shorts için dikey reklam</sub></td>
  </tr>
  <tr>
    <td align="center"><a href="examples/fly-through"><img src="examples/fly-through/preview.webp" width="236" alt="Kamera turu"></a><br><sub>Kamera turu</sub></td>
    <td align="center"><a href="examples/3d-title"><img src="examples/3d-title/preview.webp" width="236" alt="Küplerden 3D başlık"></a><br><sub>3D başlık</sub></td>
  </tr>
  <tr>
    <td align="center"><a href="examples/kinetic-type"><img src="examples/kinetic-type/preview.webp" width="236" alt="Kinetik tipografi"></a><br><sub>Kinetik tipografi</sub></td>
    <td align="center"><a href="examples/data-bars"><img src="examples/data-bars/preview.webp" width="236" alt="Veri animasyonu"></a><br><sub>Veri animasyonu</sub></td>
  </tr>
  <tr>
    <td align="center"><a href="examples/app-promo"><img src="examples/app-promo/preview.webp" width="236" alt="Ekran görüntülerinden uygulama tanıtımı"></a><br><sub>Ekran görüntülerinden uygulama tanıtımı</sub></td>
    <td align="center"><a href="examples/podcast-clip"><img src="examples/podcast-clip/preview.webp" width="160" alt="Altyazılı podcast klibi"></a><br><sub>Altyazılı podcast klibi</sub></td>
  </tr>
</table>

Bir de müziğine göre hareket eden [`audio-reactive`](examples/audio-reactive) sahnesi ve PULSE için beş çekimli başka
bir lansman filmi olan [`pulse`](examples/pulse) var.

## Kurulum

Önerilen yol, [Hızlı başlangıç](#hızlı-başlangıç) bölümündeki plugin komutu. Bilgisayarında şu araçlar da olmalı:

| Araç | Windows | macOS ([Homebrew](https://brew.sh)) | Linux (Debian, Ubuntu) |
|---|---|---|---|
| Node.js 22+ | `winget install OpenJS.NodeJS.LTS` | `brew install node` | [nodejs.org](https://nodejs.org/en/download) |
| git | `winget install Git.Git` | `brew install git` | `sudo apt install git` |
| ffmpeg | `winget install Gyan.FFmpeg` | `brew install ffmpeg` | `sudo apt install ffmpeg` |
| Chrome ya da Edge | Edge zaten kurulu | `brew install --cask google-chrome` | [google.com/chrome](https://www.google.com/chrome/) |
| Blender 4.x ya da 5.x (isteğe bağlı, fotogerçekçi işler için) | `winget install BlenderFoundation.Blender` | [blender.org](https://www.blender.org/download/) | [blender.org](https://www.blender.org/download/) |

Kurulumdan sonra yeni bir terminal aç ve yeni araçları görmesi için Claude Code'u yeniden başlat. Linux'ta dağıtımının verdiği
Node.js 22'den eski olabilir. Ekran kartı şart değil ama render'ı çok hızlandırır.

Her şeyin yerinde olduğunu kontrol etmek için:

```bash
npx github:cumalibilgic/cinematic-3d-video --doctor
```

Eksik olanı ve nasıl kurulacağını yazar. git yoksa hem bu komut hem de plugin komutu hata verip durur.

<details>
<summary><b>Plugin'i güncelleme ve eski Claude Code sürümleri</b></summary>

Güncellemek için şunları çalıştır, sonra Claude Code'u yeniden başlat:

```bash
claude plugin marketplace update cinematic-3d-video
claude plugin update cinematic-3d-video@cinematic-3d-video
```

Yeni sürümlerin kendiliğinden gelmesi için bunu bir kez aç: Claude Code'da `/plugin` yaz, **Marketplaces** sekmesinde
`cinematic-3d-video`'yu seç ve otomatik güncellemeyi (auto-update) aç. Varsayılan olarak kapalıdır.

Claude Code sürümün 2.1.275'ten eskiyse önce marketplace'i ekle:

```
/plugin marketplace add cumalibilgic/cinematic-3d-video
/plugin install cinematic-3d-video@cinematic-3d-video
```

</details>

<details>
<summary><b>Claude.ai ya da masaüstü uygulaması</b></summary>

Son sürümdeki [`cinematic-3d-video.zip`](https://github.com/cumalibilgic/cinematic-3d-video/releases/latest/download/cinematic-3d-video.zip)
dosyasını indir ve *Ayarlar, Yetenekler (Skills)* bölümünden yükle. Skill'in Node, ffmpeg ve Chrome çalıştırabilen bir
oturuma ihtiyacı var; en rahatı Claude Code ya da kod çalıştırabilen bir masaüstü oturumu.

Zip'i kendin hazırlamak istersen `cinematic-3d-video` klasörünü ziple. Zip'in içinde, `SKILL.md` dosyasını barındıran bu
klasör olmalı.

</details>

<details>
<summary><b>Skill klasörü olarak: skill'i düzenlemek ya da bir sürümde kalmak için</b></summary>

Bunu plugin'in yerine kullan, ikisini birden kurma: Claude skill'i iki kez görür.

```bash
# macOS / Linux
git clone https://github.com/cumalibilgic/cinematic-3d-video ~/.claude/skills/cinematic-3d-video
# Windows (PowerShell)
git clone https://github.com/cumalibilgic/cinematic-3d-video "$env:USERPROFILE\.claude\skills\cinematic-3d-video"
```

Güncellemek için o klasörde `git pull` çalıştır. `git clone`, `main` dalını izler; biten işler
[sürümler](https://github.com/cumalibilgic/cinematic-3d-video/releases) arasında oraya eklenir. Kurulu plugin ise yalnızca
sürümleri alır. Klasörde son sürümde kalmak için şunu çalıştır, yeni sürüme geçerken `git fetch` sonrasında tekrarla:

```bash
git checkout "$(git describe --tags --abbrev=0 origin/main)"
```

</details>

<details>
<summary><b>Antigravity (App, CLI, IDE)</b></summary>

`SKILL.md` açık Agent Skills biçimini kullanır. Antigravity onu global skill klasöründe ya da proje içindeki
`.agents/skills/cinematic-3d-video` klasöründe bulur:

```bash
# macOS / Linux
git clone https://github.com/cumalibilgic/cinematic-3d-video ~/.gemini/config/skills/cinematic-3d-video
# Windows (PowerShell)
git clone https://github.com/cumalibilgic/cinematic-3d-video "$env:USERPROFILE\.gemini\config\skills\cinematic-3d-video"
```

</details>

## Ne isteyebilirsin

Videoyu anlatman yeter, komutları Claude çalıştırır. Başlamak için birkaç istek:

- *"Yansıtıcı bir zeminde, parlak siyah kablosuz kulaklık kutusunun 6 saniyelik dönen ürün tanıtımı, yumuşak stüdyo ışığı."*
- *"Havada süzülen küplerden oluşan neon bir şehirde 15 saniyelik kamera turu, 4k, hareket bulanıklığıyla."*
- *"YouTube videolarımın üstüne koyabileceğim, 'NOVA' için arka planı saydam bir logo animasyonu."*
- *"`muzik.mp3` ile birlikte atan soyut bir döngü, Instagram için kare format."*

Claude tam render'dan önce örnek karelere bakar. Böylece uzun render'ı beklemeden görünümü yönlendirebilirsin ("ışık
daha sıcak olsun", "kamera daha yavaş").

## Nasıl çalışıyor

```
sahne.html (Three.js)  -->  headless Chrome, kare kare  -->  ffmpeg  -->  video.mp4
```

Render aracı gerçek zamanlı kayıt yapmaz, zamanı kare kare kendisi ilerletir. Ağır bir sahne daha uzun sürer ama videoda
takılma olmaz. npm bağımlılığı yoktur. Fotogerçekçi işler için Blender yolu da var.

## Bu skill ile yapılanlar

<table>
  <tr>
    <td width="400"><img src="https://github.com/user-attachments/assets/0bfd4584-9e16-4e26-b852-092b5c7579d4" width="380" alt="RepoDNA tanıtım videosu"></td>
    <td><b><a href="https://github.com/Cihanak1/RepoDNA">RepoDNA</a> tanıtım videosu</b>, <a href="https://github.com/Cihanak1">@Cihanak1</a><br>30 saniye, 16:9 ve 4:5 (<a href="https://github.com/cumalibilgic/cinematic-3d-video/issues/47">#47</a>)</td>
  </tr>
</table>

Sen de bir video yaptıysan linki ya da GIF'iyle [bir issue aç](https://github.com/cumalibilgic/cinematic-3d-video/issues/new?template=video.yml),
buraya eklenebilir.

## Daha fazlası

- [Kılavuz](docs/guide.tr.md): elle render alma, sık kullanılan seçenekler, örnekler, repo içeriği, bilinen sınırlar
- [Sayfa sözleşmesi](references/contract.md) (İngilizce): Three.js olsun olmasın, kendi web sayfanı render etme
- [Sorun giderme](references/troubleshooting.md) (İngilizce): siyah kareler, yavaş render, QA uyarıları
- [Katkıda bulunma](CONTRIBUTING.md) (İngilizce): testler ve pull request'ler

[@250541024](https://github.com/250541024), [@EmreCansever](https://github.com/EmreCansever),
[@Ohualtex](https://github.com/Ohualtex) ve [@Cihanak1](https://github.com/Cihanak1): katkılarınız için teşekkürler.

MIT lisanslıdır, bkz. [LICENSE](LICENSE). Bu skill işine yaradıysa bir ⭐ başkalarının da onu bulmasına yardım eder.
