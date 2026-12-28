# Railway kurulumu

28 Aralık 2026'da Railway dokümanından kontrol edildi.

`railway.json` ve `railway.toml` kullanılmıyor: Railway bu dosyaları 1 Ocak 2027'den sonra okumayacak. Derleme (`pnpm build`) ve başlatma (`pnpm start`) komutlarını Railway kök `package.json` dosyasından, Node sürümünü `.node-version` dosyasından bulur. Geri kalan ayarlar panelden girilir.

## `postgres`

Projede **Create → Database → PostgreSQL**. Sürüm 15 veya üstü olmalı (`NULLS NOT DISTINCT` için).

## `web`

| Yer | Ayar | Değer |
|---|---|---|
| Settings → Source | Branch | `main` |
| Settings → Source | Wait for CI | Açık |
| Settings → Deploy | Pre-deploy Command | `pnpm db:migrate` |
| Settings → Deploy | Healthcheck Path | `/api/health` |
| Variables | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| Settings → Networking | Generate Domain | İlk başarılı deploy'dan sonra |

`Postgres`, veritabanı servisinin paneldeki adıdır, farklıysa değiştir. `NODE_ENV` ve `PORT` değerlerini Railway kendisi verir. Sürüm değişirken `pnpm start` içindeki `exec`, kapatma sinyalinin Node'a ulaşmasını sağlar, silme. Root Directory, Build Command ve Start Command boş kalır.

## Deploy sırası

`main`'e push → CI yeşil → derleme → `pnpm db:migrate` → yeni sürüm başlar → `/api/health` 200 dönünce trafik ona geçer. Migration veya sağlık kontrolü başarısızsa eski sürüm çalışmaya devam eder.
