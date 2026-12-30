<div align="center">
  <img src="apps/web/public/icon-192.png" width="96" height="96" alt="">
  <h1>Farebell</h1>
  <p>Uçuş fiyat alarmı. Uçak bileti fiyatını saat başı kontrol eder, ucuzlayınca mail ve telefon bildirimiyle haber verir.</p>
  <p><a href="https://farebell.mutlukasap.dev"><strong>farebell.mutlukasap.dev</strong></a></p>
  <p>
    <a href="https://github.com/mutluksap/farebell/actions/workflows/ci.yml"><img src="https://github.com/mutluksap/farebell/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI durumu"></a>
  </p>
  <img src="docs/images/ekranlar.png" alt="Alarm listesi, alarmın içi ve tarih seçimi">
  <p><sub>Ekranlardaki uçuşlar ve fiyatlar örnektir.</sub></p>
</div>

## Neler yapar

- Rota, tarih ve yolcu sayısı seçilir, fiyat her saat kontrol edilir.
- Hedef fiyat girilirse fiyat hedefe inince, girilmezse en az %2 düşünce mail gelir. İstenirse telefona bildirim de gelir.
- Haber vermeden önce fiyat ikinci kez aranır, böylece anlık oynamaların çoğu haber olmaz.
- "Valizli bilet ara" açıksa kişi başı en az 15 kg valiz içeren en ucuz bilet izlenir.
- "Tarihlerim esnek" açıksa 3 gün öncesine ve sonrasına da bakılır, bu günlerin fiyatları alarmın içinde yan yana görünür.
- Fiyatın son 14 günde görülenlere göre nasıl olduğu tek cümleyle yazılır.
- Her alarmda fiyat geçmişi, kalkış ve varış saatleri ve satın alma linki bulunur.
- Telefonun ana ekranına eklenip uygulama gibi açılabilir.

> [!NOTE]
> Proje şimdilik kişisel kullanım için. Denemek için kendi bilgisayarında da çalıştırabilirsin.

## Nasıl çalışır

```mermaid
flowchart LR
  T[Tarayıcı] --> W[web<br>React + Fastify]
  W --> D[(PostgreSQL)]
  C[price-cron<br>saat başı] --> D
  W -- yeni alarmın ilk fiyatı --> E[Enuygun MCP]
  C --> E
  W -- hesap ve ilk fiyat mailleri --> R[Resend]
  C -- fiyat mailleri --> R
```

| Katman | Kullanılanlar |
|---|---|
| Arayüz | React, TypeScript, Vite, Redux Toolkit (RTK Query), React Router, SCSS Modules |
| Sunucu | Node.js, Fastify, Zod, Better Auth |
| Veritabanı | PostgreSQL, Drizzle ORM |
| Fiyat verisi | Enuygun'un MCP sunucusu. Yapay zekâ kullanılmaz, sunucu doğrudan çağrılır |
| Bildirim | Resend HTTPS API (mail), Web Push (telefon) |
| Yayın ve denetim | Railway, GitHub Actions |

```
apps/web          Arayüz
apps/server       API, saatlik iş, fiyat kaynakları, bildirimler, veritabanı şeması
packages/shared   Ortak şemalar ve metin biçimleri
docs              Railway kurulumu ve fiyat kaynağı bulguları
```

## Kendi bilgisayarında çalıştırma

Gerekenler: Node.js 24 ve PostgreSQL 15 veya üstü.

1. Projeyi indir ve paketleri kur:

   ```bash
   git clone https://github.com/mutluksap/farebell.git
   cd farebell
   corepack enable
   pnpm install
   ```

2. Ayar dosyasını oluştur:

   ```bash
   cp .env.example .env
   ```

   `.env` içinde iki değeri doldur:
   - `DATABASE_URL`: boş bir veritabanının adresi, örneğin `postgresql://postgres:sifre@localhost:5432/flight_radar`
   - `BETTER_AUTH_SECRET`: en az 32 karakterlik rastgele bir değer, örneğin `openssl rand -base64 32` çıktısı

3. Tabloları oluştur ve başlat:

   ```bash
   pnpm db:migrate
   pnpm dev
   ```

Site http://localhost:5173 adresinde açılır. Örnek ayarlarda fiyatlar uydurmadır (`FLIGHT_PROVIDERS=mock`) ve mailler gönderilmez, terminale yazılır. Kayıttan sonraki doğrulama linkini de oradan alırsın. Telefon bildirimini denemek için `pnpm --filter @flight-radar/server exec web-push generate-vapid-keys` çıktısındaki iki anahtarı `.env` dosyasına yaz.

## Komutlar

| Komut | Ne yapar |
|---|---|
| `pnpm dev` | Arayüzü ve sunucuyu geliştirme modunda başlatır |
| `pnpm build` | Arayüzü yayın için derler |
| `pnpm test` | Testleri çalıştırır |
| `pnpm test:e2e` | Kayıttan fiyat düşüşü mailine kadar bütün yolu gerçek tarayıcıda dener |
| `pnpm typecheck`, `pnpm lint` | Tipleri ve kod kurallarını denetler |
| `pnpm db:generate` | Şema değişikliğinden migration üretir |
| `pnpm db:migrate` | Bekleyen migration'ları uygular |
| `pnpm job:check-prices` | Saatlik fiyat kontrolünü bir kez çalıştırır |

Veritabanı testleri çalışan bir PostgreSQL ister. Adresi komutla birlikte verilir, `.env` dosyasından okunmaz. Verilmezse bu testler atlanır.

```bash
TEST_DATABASE_URL=postgresql://postgres:sifre@localhost:5432/postgres pnpm test
```

Uçtan uca test de aynı değişkeni ister. İlk seferinde `pnpm exec playwright install chromium` ile tarayıcısını indir ve başlatmadan önce `pnpm dev`'i kapat.

Testler kendi veritabanlarını açıp siler, gerçek mail göndermez ve fiyat sunucularına istek atmaz.

## Railway'de yayınlama

Projede üç servis var:

| Servis | Görevi |
|---|---|
| `web` | Siteyi ve API'yi sunar. Her yayından önce `pnpm db:migrate` çalışır |
| `price-cron` | Saat başı `pnpm job:check-prices` çalıştırır ve kapanır |
| `Postgres` | Veritabanı |

`main` dalına giden her değişiklik canlıya çıkar, günlük iş `dev` dalında yapılır. Servis ayarları ve gereken değişkenler: [docs/railway.md](docs/railway.md).

## Fiyat verisi

Fiyatlar yalnızca Enuygun'un herkese açık MCP sunucusundan gelir, sayfa kazınmaz. Aramalar arasında en az 3 saniye beklenir, saatlik kontrolde en fazla 300 arama yapılır ve sunucu "meşgul" derse o saat için durulur. Kiwi.com bağlantısı da hazır, ama kapalı. Ölçümler ve bilinen kısıtlar: [docs/fiyat-kaynagi.md](docs/fiyat-kaynagi.md).

Projenin Enuygun, Kiwi.com veya Google ile resmi bir bağı yoktur. Fiyatı satın almadan önce sitede kontrol et.

## Belgeler

- [PROJE_PLANI.md](PROJE_PLANI.md): kararlar, kurallar ve yol haritası
- [docs/railway.md](docs/railway.md): Railway ayarları
- [docs/fiyat-kaynagi.md](docs/fiyat-kaynagi.md): fiyat kaynağı bulguları
