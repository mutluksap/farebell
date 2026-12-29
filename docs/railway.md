# Railway kurulumu

İlk deploy 29 Aralık 2026'da yapıldı. Proje `gentle-gratitude`, adres https://web-production-3fa36e14.up.railway.app. Servisler `us-west2` bölgesinde.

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
| Variables | `APP_URL`, `BETTER_AUTH_URL` | Sitenin adresi, ikisi de aynı |
| Variables | `BETTER_AUTH_SECRET` | En az 32 karakter rastgele değer, örneğin `openssl rand -base64 32` |
| Variables | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Cloud Console'daki OAuth istemcisi |
| Variables | `RESEND_API_KEY`, `EMAIL_FROM` | Resend anahtarı ve doğrulanmış alan adından gönderen adresi |
| Settings → Networking | Generate Domain | Yukarıdaki adres böyle alındı |

`Postgres`, veritabanı servisinin paneldeki adıdır, farklıysa değiştir. `NODE_ENV` ve `PORT` değerlerini Railway kendisi verir. Bu değişkenlerden biri eksikse sunucu açılmaz ve eski sürüm yayında kalır. Sürüm değişirken `pnpm start` içindeki `exec`, kapatma sinyalinin Node'a ulaşmasını sağlar, silme. Root Directory, Build Command ve Start Command boş kalır.

## Deploy sırası

`main`'e push → CI yeşil (Wait for CI açıksa) → derleme → `pnpm db:migrate` → yeni sürüm başlar → `/api/health` 200 dönünce trafik ona geçer. Migration veya sağlık kontrolü başarısızsa eski sürüm çalışmaya devam eder.
