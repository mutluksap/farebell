# Railway kurulumu

İlk deploy 29 Aralık 2026'da yapıldı. Proje `farebell`, adres 30 Aralık 2026'dan beri https://farebell.mutlukasap.dev. Servisler `us-west2` bölgesinde.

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
| Variables | `APP_URL`, `BETTER_AUTH_URL` | Sitenin adresi, ikisi de aynı. Önce yeni alan adının açıldığına bak, çünkü bütün sayfalar buraya yönlenir. Alan adı değişirse ikisini de değiştir, yoksa giriş ve kayıt 403 alır, maillerdeki linkler eski adrese gider. Google girişi açıksa Google Cloud Console'daki yönlendirme adresini de değiştir |
| Variables | `BETTER_AUTH_SECRET` | En az 32 karakter rastgele değer, örneğin `openssl rand -base64 32` |
| Variables | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Cloud Console'daki OAuth istemcisi. İsteğe bağlı: ikisi de yoksa Google düğmesi görünmez, ikisi girildikten sonra yeni bir derleme gerekir (düğme derlemede açılır). İstemcinin yönlendirme adresi `https://farebell.mutlukasap.dev/api/auth/callback/google`, uygulamanın durumu "In production" olmalı |
| Variables | `RESEND_API_KEY`, `EMAIL_FROM` | Resend anahtarı ve gönderen adresi: `Farebell <bildirim@farebell.mutlukasap.dev>`. Alan adı Resend'de doğrulanmış olmalı, yoksa mailler yalnızca Resend hesabının sahibine gider |
| Variables | `ADMIN_EMAIL` | Sorun uyarılarının gideceği adres. İsteğe bağlı, boşsa uyarı gitmez |
| Variables | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Telefon bildirimlerini imzalar. İsteğe bağlı: ikisi de yoksa özellik görünmez. Değiştirme, yoksa herkes bildirimi yeniden açmak zorunda kalır |
| Variables | `FLIGHT_PROVIDERS` | `enuygun` (Kiwi için `docs/fiyat-kaynagi.md`, "Kiwi açılmadan önce"). Yeni alarmın ilk fiyatı için, `price-cron` ile aynı olmalı |
| Settings | Replicas | 1 (varsayılan). Hız sınırlarının sayaçları, sorun uyarılarının kaydı ve ilk fiyat sırası bellekte tutulur, birden çok kopya bunları bozar |
| Settings → Networking | Custom Domain | `farebell.mutlukasap.dev`. İlk adres `flight-radar.up.railway.app` de açık kalmalı: eski maillerdeki durdurma linkleri ve resimler oraya gider. Sayfaları yeni adrese yönlenir |

`mutlukasap.dev` Namecheap'ten alındı, DNS kayıtları Vercel'de tutulur (Domains → `mutlukasap.dev` → DNS Records). `farebell` ile biten altı kayıt bu siteye ait: ikisi Railway, dördü Resend için. Orada "Upload zone file" kullanma, diğer bütün kayıtları siler.

`Postgres`, veritabanı servisinin paneldeki adıdır, farklıysa değiştir. `NODE_ENV` ve `PORT` değerlerini Railway kendisi verir. Google ve VAPID değerleri ile `ADMIN_EMAIL` dışındaki değişkenlerden biri eksikse sunucu açılmaz ve eski sürüm yayında kalır. Sürüm değişirken `pnpm start` içindeki `exec`, kapatma sinyalinin Node'a ulaşmasını sağlar, silme. Root Directory, Build Command ve Start Command boş kalır.

## `price-cron`

Saatlik fiyat kontrolü. Aynı repo ve `main` dalı, ayrı servis. Alan adı verilmez.

| Yer | Ayar | Değer |
|---|---|---|
| Settings → Deploy | Custom Start Command | `pnpm job:check-prices` |
| Settings → Deploy | Cron Schedule | `0 * * * *` (UTC) |
| Settings → Deploy | Restart Policy | Never |
| Variables | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| Variables | `FLIGHT_PROVIDERS` | `web` ile aynı |
| Variables | `APP_URL`, `BETTER_AUTH_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM` | `${{web.APP_URL}}`, `${{web.BETTER_AUTH_SECRET}}`, `${{web.RESEND_API_KEY}}`, `${{web.EMAIL_FROM}}`. Mail göndermek ve maildeki durdurma linklerini imzalamak için. Biri eksikse iş hiç başlamaz, fiyatlar da kontrol edilmez |
| Variables | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | `${{web.VAPID_PUBLIC_KEY}}`, `${{web.VAPID_PRIVATE_KEY}}`. Eksikse telefon bildirimi gitmez, mailler gider |

Pre-deploy komutu yok, migration'ı `web` yapar. İsteğe bağlı değişkenler, iki serviste de aynı olmalı: `PROVIDER_MIN_INTERVAL_MS`, `MAX_QUERIES_PER_RUN`, `MIN_DROP_PERCENT` (alarm sayfasındaki "%2" yazısı değişmez), `EMAIL_DAILY_LIMIT`, `EMAIL_RESERVED_FOR_AUTH`. Her tur sonunda tek satır özet yazar:

```json
{"message":"Prices checked","queries":5,"nearby":0,"searches":7,"ok":4,"noFlights":0,"errors":1,"busy":0,"notifications":2,"stopped":[],"pushes":{"sent":1,"failed":0},"emails":{"sent":1,"failed":0,"stopped":null},"seconds":54}
```

`nearby`, `queries` içinden esnek tarihler için bakılan gün sayısıdır. `searches`, ikinci aramalar dahil kaynak başına arama sayısıdır, hatadan sonraki tek tekrar buna girmez. `stopped`, turda `service_busy` diyen kaynakları gösterir. `pushes`, telefona giden haber sayısıdır, VAPID anahtarları yoksa `null` olur. `emails.sent` mail sayısıdır, bir mailde birden çok bildirim olabilir. `emails.stopped`, kalan maillerin neden beklediğini yazar (örneğin `daily_share_used`: günlük 80 pay doldu). Resend kotası hesaba aittir: aynı hesaptaki başka projelerin mailleri de günde 100 sınırına girer. Süreç en geç 58. dakikada kendini kapatır, çünkü Railway önceki tur bitmeden yenisini başlatmaz.

## Deploy sırası

`main`'e push → CI yeşil (Wait for CI açıksa) → derleme → `pnpm db:migrate` → yeni sürüm başlar → `/api/health` 200 dönünce trafik ona geçer. Migration veya sağlık kontrolü başarısızsa eski sürüm çalışmaya devam eder.
