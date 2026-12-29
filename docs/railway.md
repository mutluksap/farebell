# Railway kurulumu

İlk deploy 29 Aralık 2026'da yapıldı. Proje `gentle-gratitude`, adres https://flight-radar.up.railway.app. Servisler `us-west2` bölgesinde.

`railway.json` ve `railway.toml` kullanılmıyor: Railway bu dosyaları 1 Ocak 2027'den sonra okumayacak (Railway dokümanı, 28 Aralık 2026). Derleme (`pnpm build`) ve başlatma (`pnpm start`) komutlarını Railway kök `package.json` dosyasından, Node sürümünü `.node-version` dosyasından bulur. Geri kalan ayarlar panelden girilir.

## `Postgres`

Railway'in PostgreSQL 18 şablonu. Yeniden kurarken projede **Create → Database → PostgreSQL**. Sürüm 15 veya üstü olmalı (`NULLS NOT DISTINCT` için), CI'daki sürümle aynı tut.

## `web`

| Yer | Ayar | Değer |
|---|---|---|
| Settings → Source | Branch | `main` |
| Settings → Source | Wait for CI | Açık olmalı, şu an kapalı |
| Settings → Deploy | Pre-deploy Command | `pnpm db:migrate` |
| Settings → Deploy | Healthcheck Path | `/api/health` |
| Variables | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| Variables | `APP_URL`, `BETTER_AUTH_URL` | Sitenin adresi, ikisi de aynı. Alan adı değişirse ikisini de değiştir, yoksa giriş ve kayıt 403 alır, maillerdeki linkler eski adrese gider |
| Variables | `BETTER_AUTH_SECRET` | En az 32 karakter rastgele değer, örneğin `openssl rand -base64 32` |
| Variables | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Cloud Console'daki OAuth istemcisi. İsteğe bağlı: ikisi de yoksa Google düğmesi görünmez, ikisi girildikten sonra yeni bir derleme gerekir (düğme derlemede açılır) |
| Variables | `RESEND_API_KEY`, `EMAIL_FROM` | Resend anahtarı ve doğrulanmış alan adından gönderen adresi |
| Variables | `FLIGHT_PROVIDERS` | `enuygun` (Kiwi için `docs/fiyat-kaynagi.md`, "Kiwi açılmadan önce"). Yeni alarmın ilk fiyatı için, `price-cron` ile aynı olmalı |
| Settings → Networking | Generate Domain | Yukarıdaki adres böyle alındı |

`Postgres`, veritabanı servisinin paneldeki adıdır, farklıysa değiştir. `NODE_ENV` ve `PORT` değerlerini Railway kendisi verir. Google dışındaki değişkenlerden biri eksikse sunucu açılmaz ve eski sürüm yayında kalır. Sürüm değişirken `pnpm start` içindeki `exec`, kapatma sinyalinin Node'a ulaşmasını sağlar, silme. Root Directory, Build Command ve Start Command boş kalır.

## `price-cron`

Saatlik fiyat kontrolü. Aynı repo ve `main` dalı, ayrı servis. `main`'e Faz 5 geçtikten sonra kurulur, alan adı verilmez.

| Yer | Ayar | Değer |
|---|---|---|
| Settings → Deploy | Custom Start Command | `pnpm job:check-prices` |
| Settings → Deploy | Cron Schedule | `0 * * * *` (UTC) |
| Settings → Deploy | Restart Policy | Never |
| Variables | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| Variables | `FLIGHT_PROVIDERS` | `web` ile aynı |

Pre-deploy komutu yok, migration'ı `web` yapar. İsteğe bağlı değişkenler: `PROVIDER_MIN_INTERVAL_MS`, `MAX_QUERIES_PER_RUN`, `MIN_DROP_PERCENT` (iki serviste de aynı olmalı). Her tur sonunda tek satır özet yazar:

```json
{"message":"Prices checked","queries":5,"searches":7,"ok":4,"noFlights":0,"errors":1,"busy":0,"notifications":2,"stopped":[],"seconds":54}
```

`searches`, ikinci aramalar dahil kaynak başına arama sayısıdır, hatadan sonraki tek tekrar buna girmez. `stopped`, turda `service_busy` diyen kaynakları gösterir. Süreç en geç 58. dakikada kendini kapatır, çünkü Railway önceki tur bitmeden yenisini başlatmaz.

## Deploy sırası

`main`'e push → CI yeşil (Wait for CI açıksa) → derleme → `pnpm db:migrate` → yeni sürüm başlar → `/api/health` 200 dönünce trafik ona geçer. Migration veya sağlık kontrolü başarısızsa eski sürüm çalışmaya devam eder.
