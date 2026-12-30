# Farebell: Proje Planı

Bu dosya Claude Code için hazırlandı. Repo köküne konur ve projenin tek kaynak belgesidir. Kodla bu belge çelişirse önce kullanıcıya sor, sonra ikisini birlikte güncelle.

**Ad:** Farebell ("fare" bilet fiyatı, "bell" zil). Arayüzün dili Türkçedir. Repo ve Railway projesi de bu adı taşır, koddaki paketlerin adı `flight-radar` olarak kalır.

**Ürün tek cümleyle:** Kullanıcı giriş yapar, istediği kadar uçuş alarmı kurar, sistem fiyatları her saat kontrol eder, fiyat düşünce mail ve telefon bildirimi ile haber verir, maildeki link satın alma sayfasını açar.

---

## 1. Claude Code için çalışma kuralları

1. **Önce Faz 0.** Alt ajanlar ve `CLAUDE.md` hazır olmadan uygulama kodu yazma.
2. **Fazları sırayla yap.** Bir fazın "Bitti sayılması için" listesi tamamlanmadan sonrakine geçme.
3. **Her anlamlı adımda commit at.** Bir commit tek bir işi anlatsın. Fazın tamamını tek commit'e yığma.
4. **Her commit'ten hemen sonra push et:** `git push origin dev`. Commit'leri biriktirme.
   - Push reddedilirse `git pull --rebase origin dev` yap, testleri yeniden çalıştır, tekrar dene.
   - `--force` kullanma. Yine olmuyorsa dur ve kullanıcıya hatayı göster.
5. **Commit ve push'u yalnızca ana oturum yapar.** Alt ajanlar dosya yazar, commit atmaz. Böylece paralel işler birbirinin commit'ine karışmaz.
6. **Sıra:** ilgili testler → `pnpm typecheck` → `pnpm lint` → `code-reviewer` ajanı → commit → push. Kırmızı testle commit atma.
7. **Dallar:** Günlük iş ve bütün push'lar `dev` dalına gider, canlı siteyi etkilemez. `main` Railway'e otomatik deploy olur, bu yüzden `dev` → `main` birleştirmesini faz sonunda kullanıcı onayıyla yap.
8. **Commit formatı:** Conventional Commits, İngilizce. Örnek: `feat(alerts): add alert creation endpoint`
9. **Gizli bilgi:** API anahtarlarını sohbette isteme, koda veya commit'e yazma. Kullanıcıya hangi değişkeni `.env` dosyasına ve Railway'e gireceğini söyle. `.env` ilk commit'ten önce `.gitignore` içinde olmalı. Her commit GitHub'a gittiği için yanlışlıkla giden bir anahtarı silmek yetmez, kullanıcıya hemen yenilemesini söyle.
10. **Sürümler ve API'ler:** Paketlerin kurulum anındaki kararlı sürümünü kullan. Better Auth, Resend, Railway ve MCP istemcisi için hafızadan yazma, resmi dokümana bak.
11. **Sadelik:** Bu belgede olmayan özellik, katman veya paket ekleme. Gerekli görürsen önce sor.
12. **Ücretli API eklenmez.** Uçuş verisi yalnızca Bölüm 3'teki ücretsiz ve resmi sunuculardan alınır. WhatsApp, SMS ve benzeri mesaj başı ücretli kanallar kapsam dışıdır.
13. **Engel aşma yok.** CAPTCHA çözme, IP veya proxy döndürme, tarayıcı taklidi yapılmaz. Kaynak "yoğunum" derse istek kesilir, sonraki tura bırakılır.

---

## 2. Verilmiş kararlar

| Konu | Karar | Gerekçe |
|---|---|---|
| Frontend | React, TypeScript, Vite, Redux Toolkit (RTK Query), react-router, SCSS Modules | İstenen React yapısı |
| Backend | Node.js, Fastify, TypeScript | Frontend ile ortak tipler, tek dil |
| Veritabanı | Railway PostgreSQL, Drizzle ORM | Yalnızca `DATABASE_URL` ile bağlanır, başka sunucuya taşınabilir |
| Kimlik doğrulama | Better Auth: e-posta + şifre, Google OAuth | Kullanıcı ve oturumlar kendi veritabanımızda durur |
| Fiyat verisi | Enuygun'un resmi MCP sunucusu, ikinci kaynak Kiwi.com MCP | Ücretsiz, anahtarsız, canlı fiyat (bkz. Bölüm 3) |
| Mail | Resend, HTTPS API | Ücretsiz plan yeterli. Railway'in Hobby ve altı planlarında SMTP kapalı |
| Telefon bildirimi | Web Push (`web-push` paketi, VAPID anahtarları) | Ücretsiz, uygulama mağazası ve telefon numarası gerekmez |
| Zamanlama | Railway Cron, `0 * * * *` | Ayrı kuyruk veya Redis gerekmez |
| Dağıtım | Tek repo, Railway'de 3 servis: `web`, `price-cron`, `postgres` | |
| Arayüz dili | Türkçe. Kod, tablo ve commit dili İngilizce | |

### Ürün varsayımları

Kullanıcı aksini söylemedikçe geçerli:

- Yolcu sayısı 1–9 yetişkindir. Çocuk ve bebek sonraki sürümde.
- Dönüş tarihi boş bırakılırsa alarm tek yön sayılır.
- Hedef fiyat **tüm yolcuların toplamı** olarak girilir. Arayüz kişi başı tutarı da gösterir.
- Hedef fiyat girilirse yalnızca hedefin altına inince, girilmezse her anlamlı düşüşte bildirim gider.
- "Anlamlı düşüş" en az %2'dir (`MIN_DROP_PERCENT`). Birkaç liralık oynamalar bildirim üretmez.
- İki bildirim kanalı vardır: mail ve telefon bildirimi (Web Push). WhatsApp ve SMS yoktur. Telefon numarası istenmez ve saklanmaz.
- **Esnek tarih** alarm başına açılır, varsayılan kapalıdır. Gidişin 3 gün öncesine ve sonrasına kadar her güne bakılır, dönüş aynı sayıda gün kayar (kalış süresi değişmez). Bu günlerin fiyatı alarmın içinde, seçilen tarihle birlikte bir şeritte yan yana gösterilir, bir güne dokununca bileti açılır. En az %2 daha ucuz bir gün varsa (seçilen tarihte uçuş yoksa en ucuz gün) ayrıca yazılır ve listede de görünür. 24 saatten eski fiyat gösterilmez. Yakın günler için mail gitmez.
- Alarm sayısına sınır yoktur. Kötüye kullanıma karşı yalnızca oluşturma hızı sınırlanır.
- Uygulama canlı uçak takibi yapmaz, yalnızca fiyat izler.

---

## 3. Fiyat verisi: en kritik kısım

### Kaynaklar

| Kaynak | Ücret | Bu projedeki rolü |
|---|---|---|
| **Enuygun MCP** `https://ai.enuygun.com/mcp` | Ücretsiz, anahtar ve üyelik yok | **Ana kaynak.** Canlı fiyat, yolcu sayısı, gidiş-dönüş, satın alma linki |
| **Kiwi.com MCP** `https://mcp.kiwi.com` | Ücretsiz, anahtar ve üyelik yok | **İkinci kaynak.** Yurt dışı rotalarda karşılaştırma |
| Google Flights | Ücretsiz | **Yalnızca link.** Bildirimde "Google Flights'ta karşılaştır" butonu |
| Travelpayouts Data API | Ücretsiz | Yedek plan. 48 saatlik önbellek, yolcu sayısı yok |

**MCP burada yapay zekâ kullanımı demek değildir.** Sunucu, JSON alıp JSON dönen bir uç nokta olarak doğrudan backend'den çağrılır. Dil modeli çalışmaz, token ücreti oluşmaz.

### Google Flights neden otomatik çekilmiyor

- Herkese açık bir API'si yok.
- `robots.txt` dosyası arama ve rezervasyon yollarını (`/travel/flights/search`, `/s/`, `/booking`) botlara kapatıyor. Hizmet şartları da bu talimata aykırı otomatik erişimi yasaklıyor.
- Railway gibi veri merkezi IP'leri CAPTCHA'ya takılıyor. Bunu aşan proxy servisleri hem ücretli hem de şartlara aykırı.

Kullanıcının tıkladığı normal bir link bu sorunların hiçbirini doğurmaz.

### Enuygun araçları

| Araç | Ne işe yarar |
|---|---|
| `flight_search` | Canlı arama. Bilinen alanlar: `origin`, `destination`, `departure_date` (GG.AA.YYYY), `return_date`, `adults`, `airlines`, `max_price`, `page`, `limit` (yön başına en fazla 20) |
| `flight_allocate` | Seçilen uçuş için satın alma linki. `flight_ids` değerini arama sonucundan alır |
| `flight_price_calendar` | Yaklaşık günlük fiyatlar. Canlı değildir, yalnızca tek yön ve yaklaşık iki ay ilerisi. Alarm kararında ve esnek tarihte kullanılmaz |

Kısa sürede çok arama yapılırsa `service_busy` hatası döner. Kesin sınır yayımlanmamış.

**Şemayı ezberden yazma.** Kesin alan adlarını ve yanıt biçimini Faz 1'de `tools/list` ile sunucudan al. Direkt uçuş filtresi ve para birimi alanı dokümanda görünmedi. Direkt filtre yoksa sonuçlar aktarma sayısına göre bizim tarafımızda elenir.

### Bağlantı örneği

```ts
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const client = new Client({ name: "ucus-fiyat-alarmi", version: "1.0.0" });
await client.connect(
  new StreamableHTTPClientTransport(new URL(env.ENUYGUN_MCP_URL)),
);
const result = await client.callTool({
  name: "flight_search",
  arguments: { origin: "IST", destination: "BER", departure_date: "15.03.2027", adults: 2 }, // "IST" = tüm İstanbul
});
```

### Sağlayıcı arayüzü

Kaynak değişirse yalnızca bir dosya değişmeli:

```ts
export interface FareQuery {
  origin: string;
  destination: string;
  departDate: string;        // YYYY-MM-DD
  returnDate: string | null;
  directOnly: boolean;
  withBag: boolean;          // kişi başı en az 15 kg valiz, fiyata dahil
  adults: number;
}

export interface Fare {
  totalPrice: number;        // tüm yolcular
  currency: "TRY";
  airline: string | null;
  flightNumbers: string[];
  legs: FlightLeg[];         // her yön: havalimanları, yerel kalkış ve varış saati, bagaj hakkı. Saat okunamazsa boş, fiyat yine geçerli
  transfers: number;
  source: string;
  sourceRef: { searchUrl: string } & Record<string, unknown>; // arama sayfası ve link için gereken kimlikler
}

export interface FlightPriceProvider {
  readonly name: string;
  findCheapest(query: FareQuery): Promise<Fare | null>; // null = uçuş yok
  getBookingUrl(fare: Fare): Promise<string>;            // aramayla aynı oturumda çağrılır
  close(): Promise<void>;                                // oturumu bitirir, sonraki arama yenisini açar
}
```

Uygulamalar: `EnuygunProvider`, `KiwiProvider`, `MockProvider` (test ve yerel geliştirme).

### Kaynak kuralları

- **Nazik kullanım:** Kaynak başına aynı anda tek istek, istekler arası en az 3 saniye, turda en fazla 300 sorgu.
- **Birden çok kaynak:** Alarm fiyatı, yanıt veren kaynakların en ucuzudur. İlk `reference`, açık kaynakların hepsi yanıt verince yazılır. Böylece geç yanıt veren ucuz kaynak sahte "düşüş" üretmez.
- **Para birimi:** Karşılaştırma yalnızca TRY ile yapılır. TRY veremeyen kaynak kapalı kalır, çünkü kur oynaması sahte alarm üretir.
- **Satın alma linki** yalnızca bildirim gönderilirken üretilir, her kontrolde değil.
- **Valizli arama:** Fiyat, geçmiş ve hedef valiz dahil tutulur. Sağlayıcı, valiz içerdiği anlaşılmayan veya valizi 15 kg'dan hafif olan bileti kabul etmez, böylece valizsiz fiyat sahte düşüş üretmez. Bildirimdeki satın alma linki valizli paketi açar.
- **İstanbul:** İki kaynak da `IST` kodunu SAW dahil bütün İstanbul sayar. Bizde `IST` yalnızca İstanbul Havalimanı, `ISTA` ise "İstanbul (tümü)" demektir, çeviriyi sağlayıcı yapar. Enuygun'a `IST` için "İstanbul Havalimanı", `ISTA` için `IST` gönderilir. Kiwi adla daraltmadığı için `IST` sonuçları bizim tarafta süzülür. `ISTA` bizim iç kodumuzdur, Google Flights linkine olduğu gibi yazılmaz.

### Kullanım izni

Enuygun'un MCP sayfası geliştiricilere açık, ama saatlik otomatik kontrol için bir izin veya yasak yazmıyor. Genel kullanım koşulları ise içeriğin izinsiz dağıtılmasını (14.1) ve siteyle rekabeti (3.2) kısıtlıyor. Enuygun'un kendi fiyat alarmı da var.

Bu yüzden kişisel kullanım ve geliştirme aşamasında düşük hacimle ilerle. **Uygulamayı herkese açmadan önce Enuygun'dan yazılı izin al** (Bölüm 15). Aynısı Kiwi.com için de geçerli.

## 4. Bildirim kuralları

Bu mantık saf fonksiyon olarak `price-rules.ts` içinde yazılır, veritabanı veya ağ çağrısı içermez.

**Tanımlar**
- `price`: tüm yolcular için toplam fiyat, TRY
- `reference`: karşılaştırma fiyatı, alarm üzerinde saklanır
- `drop`: `(reference - price) / reference`

**Hedef fiyat yoksa**
1. İlk fiyat `reference` olur, bildirim gitmez. Arayüzde "başlangıç fiyatı" olarak görünür.
2. `drop >= %2` ise `PRICE_DROP` bildirimi gider ve `reference = price` olur.
3. Fiyat 72 saat boyunca hep `reference` üstünde kaldıysa `reference`, o 72 saatin en düşük fiyatına sessizce çıkar. Aksi halde yükselen fiyatın yeniden düşüşü kaçırılır.

**Hedef fiyat varsa**
1. Fiyat hedefin üstündeyken bildirim gitmez.
2. `price <= target` olunca `TARGET_REACHED` gider ve `reference = price` olur. İlk kontrolde zaten hedefin altındaysa hemen gider.
3. Hedefin altındayken yeni bildirim için yine en az %2 düşüş gerekir.
4. Fiyat 24 saat hedefin üstünde kalıp tekrar altına inerse `TARGET_REACHED` yeniden gider.

**Test senaryoları (zorunlu)**

| Durum | Gelen fiyat | Beklenen |
|---|---|---|
| Hedefsiz, reference 10.000 | 9.900 (%1) | Bildirim yok, reference 10.000 kalır |
| Hedefsiz, reference 10.000 | 9.750 (%2,5) | `PRICE_DROP`, reference 9.750 |
| Hedefsiz, reference 9.750 | 9.750 | Bildirim yok |
| Hedefsiz, reference 9.750 | 10.400, birkaç saat sonra 9.750 | Bildirim yok |
| Hedefsiz, reference 9.750 | 72 saat en düşük 10.400, sonra 10.000 | reference 10.400 olur, ardından `PRICE_DROP` |
| Hedef 8.000 | 9.000 | Bildirim yok |
| Hedef 8.000 | 7.900 | `TARGET_REACHED`, reference 7.900 |
| Hedef 8.000, reference 7.900 | 7.850 (%0,6) | Bildirim yok |
| Hedef 8.000, reference 7.900 | 7.700 (%2,5) | `PRICE_DROP` |
| Hedef 8.000 | 24 saat 8.200, sonra 7.950 | `TARGET_REACHED` |
| Herhangi | Veri yok (`null`) | Bildirim yok, `reference` değişmez |

---

## 5. Saatlik iş

Giriş noktası: `apps/server/src/jobs/check-prices.ts`. Railway cron servisi çalıştırır, iş bitince process kapanır.

1. `pg_try_advisory_lock` al. Alınamazsa çık.
2. Kalkış tarihi geçmiş alarmları `expired` yap.
3. Aktif alarmların **benzersiz sorgularını** çek. Aynı rota, tarih, filtre ve yolcu sayısını izleyen 50 kullanıcı için tek arama yapılır.
4. En uzun süredir kontrol edilmeyenden başlayarak en fazla `MAX_QUERIES_PER_RUN` sorgu çalıştır. Kaynak başına tek eşzamanlı istek, arada en az `PROVIDER_MIN_INTERVAL_MS`.
5. `service_busy` veya `429` gelirse o kaynağı bu turun kalanında durdur, tekrar zorlama. Geçici ağ hatasında bir kez daha dene. Bir sorgunun hatası diğerlerini durdurmaz. Tur 50 dakikadan sonra yeni sorgu başlatmaz.
6. Kuralları gelen fiyatla dene. Bir alarm bildirim gerektiriyorsa kayıt yapmadan ve sonraki sorguya geçmeden **fiyatı doğrula**, çünkü kaynak aynı uçuşu dakikalar içinde %3 oynatabiliyor:
   - En ucuz fiyatı veren kaynakta aynı aramayı **yeni bir MCP oturumunda** bir kez daha yap. Sonraki adımlarda yalnızca bu ikinci yanıt geçerlidir.
   - İkinci arama yanıt vermezse o sorgu için bu turda fiyat, `reference` ve bildirim yazma. Sonraki tur baştan değerlendirir. İlk fiyat kaydedilirse Bölüm 4'teki 24 ve 72 saatlik kurallar bozulur ve bildirim kaybolur.
   - Sorgu başına en fazla bir doğrulama yapılır. İstek aralığına uyar ve tur sınırından düşer, ama sınır dolsa bile başlamış sorgunun doğrulaması yapılır.
7. O sorguya bağlı her alarm için `price-rules.ts` çalıştır. Bildirim gerekiyorsa satın alma linkini doğrulama aramasıyla aynı oturumda üret (`flight_allocate` başka oturumdaki aramayı tanımaz). Link üretilemezse arama yanıtındaki `search_url` kullanılır, bildirim düşmez.
8. `price_snapshots` kaydını, `reference` güncellemelerini ve varsa `notifications` kayıtlarını **aynı transaction içinde** yaz.
   - **Esnek tarihler en sonda:** Aktif ve esnek alarmların yakın günleri de `price_queries` satırıdır, eksik olanları iş ekler. Alarmların kendi sorguları bittikten sonra, tur sınırından ne kaldıysa onunla aranırlar. Bir yakın gün 6 saatte bir, son denemesi hata verdiyse saatte bir kontrol edilir. Kendi aktif alarmı olan gün zaten her saat arandığı için ayrıca aranmaz.
9. Bekleyen bildirimleri gönder (Bölüm 6). Aynı kullanıcının aynı turdaki alarmlarını tek mailde topla.
10. Özet log yaz (sorgu, kaçı yakın gün (`nearby`), uçuş yok, hata, `service_busy`, bildirim sayısı), veritabanı bağlantısını kapat, çık.

Notlar:
- Railway cron UTC çalışır, dakikası dakikasına garanti vermez ve önceki tur bitmediyse yenisini atlar. Açık kalan bağlantı sonraki turları durdurur.
- Alarm oluşturulunca ilk fiyat hemen sorgulanır, kullanıcı bir saat beklemez. Fiyat zaten hedefteyse maili de `web` hemen gönderir. En fazla 20 yeni sorgu sırada bekler, fazlasını saatlik iş alır. Yoğun olan kaynağı `web` de bir saat rahat bırakır.
- Esnek alarmın yakın günlerine de hemen bakılır, ama sırada yeni alarm varsa önce o aranır.
- Hiç fiyat bulunmayan sorguda ilk "uçuş yok" yanıtı bir kez daha sorulur (`docs/fiyat-kaynagi.md`, bulgu 5) ve tur sınırından düşer.
- 300 sorgu, 3 saniye arayla en az 15 dakika sürer. Benzersiz sorgu sayısı 300'ü geçerse sistem bozulmaz, her sorgunun kontrol aralığı uzar.

---

## 6. Mail bildirimleri (Resend)

- Ücretsiz plan: ayda 3.000, **günde 100** mail, 3 alan adı.
- Gerçek kullanıcılara göndermek için alan adı doğrulanmalı (DNS kaydı).
- Günlük kotanın 20'si doğrulama ve şifre sıfırlama maillerine ayrılır. Fiyat bildirimleri 80'de durur, kalanlar sonraki güne `pending` olarak bekler. Gün, Resend'de olduğu gibi UTC'ye göre değişir.
- Doğrulama ve şifre sıfırlama mailleri de günlük kotanın yarısında (50) durur, böylece kayıt denemeleri fiyat maillerini durduramaz. O gün yeni kayıt, doğrulama ve şifre sıfırlama isteği "yarın tekrar dene" yanıtı alır.
- Gönderilemeyen mail sonraki turlarda yeniden denenir. Yanıtı kaybolan mail gitmiş olabilir, bu yüzden aynı `Idempotency-Key` (`email_key`) ile ve başka haber eklenmeden tekrarlanır, ikinci kez ulaşmaz.
- Beklerken anlamı kalmayan bildirim gönderilmez, nedeni `error` alanına yazılır: `newer_price` (aynı alarmın daha yeni fiyatı var), `alert_stopped`, `emails_off`, `search_changed`, `target_changed`, `too_old` (48 saatten eski. `email_key` varsa 23 saat, çünkü Resend anahtarı 24 saat tutar).
- Mailde rota, tarih, uçuşun kalkış ve varış saati, bagaj hakkı, yeni ve eski fiyat, düşüş yüzdesi, satın alma linki, "Google Flights'ta karşılaştır" linki, alarmı durdurma linki ve `List-Unsubscribe` başlığı bulunur.
- Mailler ve maildeki linkin açtığı durdurma sayfası sitenin görünümündedir (`apps/server/src/notifications/html.ts`). Resimleri `apps/web/public/mail` içindedir. Gönderilmiş mailler de oradan ister, bu yüzden silinmez ve adları değişmez.
- **Sorun uyarıları** `ADMIN_EMAIL` adresine gider, her türden günde en fazla bir tane. İki tür var: aktif alarm varken 3 saat boyunca hiçbir aramadan yanıt alınamadı (`web` 10 dakikada bir bakar, böylece `price-cron` hiç çalışmasa da fark edilir) ve sitede beklenmeyen bir hata oldu. Ayrıntılar Railway loglarındadır, ayrı bir hata takip servisi kullanılmaz.
- Kota yetmezse alternatif Brevo'dur: günde 300 mail, ama maillere kendi ibaresini ekler.

### Telefon bildirimleri (Web Push)

- Kullanıcı Profil'de her cihazı ayrı açar. Açarken bir deneme bildirimi gider, gitmezse cihaz kaydedilmez. iPhone'da iOS 16.4 veya üstü ve ana ekrana eklenmiş uygulama gerekir, Safari sekmesinde çalışmaz.
- Aynı `notifications` kaydından beslenir ama maile bağlı değildir: mail kapalıyken veya kota doluyken de gider. Her alarm için en yeni haber tek bildirim olur, kullanıcının bütün cihazlarına gider.
- Bir haber telefonu en fazla bir kez çaldırır: `pushed_at` göndermeden önce yazılır, bütün cihazlar için reddedilirse geri alınır ve 3 saat boyunca sonraki turlarda yeniden denenir. Yanıtı kaybolan bildirim gitmiş olabilir, bu yüzden tekrarlanmaz. Bir cihaz alıp öbürü almazsa öbürü için de tekrarlanmaz, o haber mailde durur. Cihaz eklenmeden önceki haberler gönderilmez.
- Cihazın adresini tarayıcı bildirir ve sunucu oraya istek atar. Bu yüzden yalnızca Google, Mozilla, Apple ve Microsoft'un bildirim sunucuları kabul edilir. Adres gizlidir, loglara yazılmaz.
- Çıkış, şifre değiştirme, şifre sıfırlama ve hesap silme cihazı sunucudan siler. Çıkış veya yeni şifre sonrasında seçenek cihazda açık kalır, aynı kullanıcı yeniden girince cihaz kendini yeniden ekler. Çıkıştan sonra başka biri girerse seçenek kapanır, kendisi açar. Bildirim sunucusu 404 veya 410 dönerse de cihaz silinir.
- `VAPID_PUBLIC_KEY` ve `VAPID_PRIVATE_KEY` iki serviste aynı olmalı. İkisi de yoksa özellik kapalıdır ve Profil'de görünmez. Anahtar değişirse herkes bildirimi yeniden açmak zorunda kalır, bu yüzden değiştirilmez.

---

## 7. Veri modeli

Better Auth tabloları (`user`, `session`, `account`, `verification`) kendi CLI aracıyla üretilir. Ek tablolar:

**`user`** tablosuna ek alanlar: `email_alerts_enabled` (varsayılan açık) · `photo_updated_at` (kendi fotoğrafını yüklediği an, yoksa null). Better Auth'un `image` alanında Google fotoğrafının adresi durur.

**`user_photos`** (kullanıcının yüklediği fotoğraf)
`user_id` PK · `jpeg` bytea

**`price_queries`** (benzersiz sorgu)
`id` · `origin` · `destination` · `depart_date` · `return_date` null olabilir · `direct_only` · `with_bag` · `adults` 1–9 · `last_checked_at` · `last_status` (`ok`, `no_flights`, `error`, `busy`)
Unique: `origin, destination, depart_date, return_date, direct_only, with_bag, adults` birlikte, `NULLS NOT DISTINCT`

**`alerts`**
`id` · `user_id` · `query_id` · `target_price_total` null olabilir · `start_price` (arayüzdeki başlangıç fiyatı, sonradan değişmez) · `reference_price` · `reference_set_at` · `last_target_notified_at` · `status` (`active`, `paused`, `expired`) · `flexible_dates` · `created_at`

**`price_snapshots`**
`id` · `query_id` · `source` · `total_price` · `currency` · `airline` · `flight_numbers` · `legs` jsonb (her yön için havalimanları, kalkış ve varış, biliniyorsa kişi başı bagaj hakkı) · `transfers` · `source_ref` jsonb · `observed_at`
Index: `(query_id, observed_at desc)`

**`notifications`** (gönderim kuyruğu ve geçmiş)
`id` · `alert_id` · `user_id` · `type` · `price_total` · `previous_price` · `source` · `booking_url` · `status` (`pending`, `sent`, `failed`) · `attempts` · `email_key` (yanıtı kaybolan mailin tekrar anahtarı) · `provider_message_id` · `error` · `dedupe_key` unique · `created_at` · `sent_at` · `pushed_at` (telefona gönderildiği an, `status` yalnızca mail içindir)

**`push_devices`** (telefon bildirimi açık cihazlar, kullanıcı başına en fazla 10)
`endpoint` PK · `user_id` · `p256dh` · `auth` · `created_at`

**`email_usage`** (günlük mail kotası)
`day` PK · `auth_count` · `alert_count`

Kurallar: Para `numeric(12,2)`, asla `float` değil. Zamanlar `timestamptz`, uçuş tarihleri `date`. Uçuş saatleri (`legs`) kaynaktaki gibi havalimanının yerel saatidir, saat dilimi bilinmediği için çevrilmez. Kullanıcı silinince bağlı kayıtlar da silinir.

---

## 8. API

Auth uçları `/api/auth/*` altında Better Auth tarafından sağlanır. Diğerleri:

| Metot | Yol | Açıklama |
|---|---|---|
| GET | `/api/airports?q=` | Havalimanı arama |
| GET / POST | `/api/alerts` | Listele / oluştur |
| GET / PATCH / DELETE | `/api/alerts/:id` | Detay / düzenle, duraklat / sil |
| GET | `/api/alerts/:id/history` | Fiyat geçmişi |
| GET | `/api/alerts/:id/notifications` | O alarm için gönderilen mail ve telefon bildirimleri |
| GET / PATCH | `/api/me/notifications` | Mail bildirimlerini aç / kapat, telefon bildiriminin açık anahtarı |
| POST / DELETE | `/api/me/push` | Bu cihazı bildirimlere ekle / çıkar |
| GET / PUT / DELETE | `/api/me/photo` | Kendi profil fotoğrafı: göster / yükle (en fazla 100 KB JPEG) / kaldır |
| DELETE | `/api/me` | Hesabı ve verileri sil |
| GET / POST | `/api/email/unsubscribe` | Maildeki linkten alarmı durdurma veya bildirimleri kapatma. İmzalı token ile, giriş gerekmez. GET yalnızca onay sayfası gösterir, işlemi POST yapar (mail tarayıcıları linkleri kendiliğinden açabilir) |
| GET | `/api/health` | Railway sağlık kontrolü |

Her uçta: Zod ile giriş doğrulama, oturum kontrolü, kaydın o kullanıcıya ait olduğunun kontrolü. Oturum istemeyenler yalnızca `/api/health` ve `/api/email/unsubscribe`.

**Hız sınırları.** Aşan istek 429 alır, arayüz ne kadar bekleneceğini yazar. Sayaçlar bellektedir, bu yüzden `web` tek kopya çalışır ve yeni yayında sayım baştan başlar. IP sınırlarında süre, kabul edilen son istekten başlar (Better Auth böyle sayar).

| İstek | Sınır | Kime göre |
|---|---|---|
| Giriş, şifre değiştirme | 10 dakikada 10 | IP |
| Hesap silme (şifre sorar) | 10 dakikada 10 | Kullanıcı |
| Kayıt, doğrulama maili, şifre sıfırlama maili | Her biri saatte 5 | IP, ayrıca mail adresi |
| Alarm oluşturma ve düzenleme toplam | Saatte 30 | Kullanıcı |
| Bildirim için cihaz ekleme | Saatte 30 | Kullanıcı |
| Fotoğraf yükleme | Saatte 20 | Kullanıcı |

---

## 9. Ekranlar

1. **Giriş / Kayıt:** e-posta + şifre, "Google ile devam et", şifremi unuttum
2. **E-posta doğrulama:** bekleme ekranı ve tekrar gönder. Maildeki link yalnızca o hesaba giriş yapılmışken doğrular, yoksa önce giriş ister. Böylece başkasının adresiyle açılan hesap, adresin sahibi (veya mail tarayıcısı) linki açtı diye doğrulanmış sayılmaz
3. **Alarmlarım:** kart listesi (rota, tarih, son fiyat, o uçuşun kalkış saati ve bagaj hakkı, başlangıca göre değişim, hedef, durum, esnek alarmda belirgin şekilde daha ucuz yakın gün), boş durum ekranı
4. **Alarm oluştur / düzenle:** kalkış, varış, gidiş ve dönüş (tek takvimde, "Tek yön" seçeneğiyle), yolcu sayısı, yalnızca direkt, "Valizli bilet ara", "Tarihlerim esnek", hedef fiyat (isteğe bağlı). "İstanbul (tümü)" ve "İstanbul Havalimanı" ayrı seçeneklerdir
5. **Alarm detayı:** fiyat geçmişi grafiği, son bulunan bilet (kalkış ve varış saati, bagaj hakkıyla), fiyatın son 14 güne göre tek satırlık yorumu, "Satın al" linki, esnek alarmda yakın tarihlerin fiyat şeridi, gönderilen bildirimler
6. **Profil:** fotoğraf, ad, e-posta ve durumu, bağlı Google hesabı, mail bildirimi ve bu cihazda telefon bildirimi açık/kapalı, şifre değiştirme, hesap silme

Arayüz kuralları:
- Mobil öncelikli, 360 px genişlikte sorunsuz.
- Site adresi `farebell.mutlukasap.dev`. İlk adresi (`flight-radar.up.railway.app`) açan sayfa buraya yönlenir, `/api` altı yönlenmez: eski maillerdeki durdurma linkleri orada çalışır.
- Telefona ana ekrandan uygulama gibi kurulabilir (`apps/web/public/manifest.webmanifest`). İnternetsiz çalışmaz. `apps/web/public/sw.js` yalnızca bildirimleri gösterir, hiçbir şeyi saklamaz.
- Yükleniyor, boş, hata ve "bu tarihte uçuş bulunamadı" durumları her ekranda düşünülür. Yüklenirken sayfanın aynı ölçüde bir iskeleti parlar (`apps/web/src/components/Loading.tsx`), veri gelince sayfa kaymaz.
- Görünüm "Gökyüzü": beyaz zemin, üstte mavi gökyüzü ve bulutlar, ana düğme sarı, yazı tipi Plus Jakarta Sans (dosyası bizde, `apps/web/src/assets`). Bulutlar ve uçak yavaşça hareket eder, cihazında "hareketi azalt" açık olan kullanıcıda durur. Yalnızca açık tema. Değerler `apps/web/src/styles/_variables.scss` içinde.
- Seçim için yerel HTML öğeleri yeterliyse özel dropdown veya popover yazılmaz. İki istisna var: havalimanı araması ve gidiş-dönüş takvimi. Yerel tarih alanı tarihi tarayıcının diliyle yazar ve iki tarihi birlikte seçtirmez.
- Fiyatın yanında hangi sitede ve ne zaman görüldüğü yazılır. Fiyat geçmişinde yalnızca zamanı yazılır, çünkü şu an tek açık kaynak Enuygun. Kiwi açılırsa site adı oraya da geri gelir.
- Fiyat yorumu yalnızca bu alarmda görülen fiyatlara dayanır, tahmin içermez ("Son 14 günde gördüğümüz en düşük fiyat."). En az 7 ayrı günün fiyatı gerekir, öncesinde bu yazar. %2'nin altındaki farklar değişim sayılmaz. "En düşük" yalnızca fiyat olağan düzeyin (ortancanın) belirgin altındaysa yeşil olur. 24 saatten eski fiyata yorum yapılmaz.
- Profil fotoğrafı üst çubukta ve Profil'de görünür: kullanıcının yüklediği, yoksa Google hesabındaki, o da yoksa simge. Google fotoğrafı her Google girişinde yenilenir, kullanıcının adı değişmez. Yüklenen fotoğrafı tarayıcı kareye kırpıp küçültür, böylece içindeki konum bilgisi de silinir ve sunucuda resim paketi gerekmez.
- E-postası doğrulanmamış kullanıcı alarm kuramaz, yerine "E-postanı doğrula" uyarısı ve tekrar gönder butonu görünür.

---

## 10. Klasör yapısı

```
.
├── .claude/agents/          # alt ajanlar
├── CLAUDE.md
├── PROJE_PLANI.md
├── apps/
│   ├── web/                 # React + Vite
│   │   └── src/{app,features,components,styles}
│   └── server/              # Fastify, web build'ini de sunar
│       └── src/
│           ├── auth/
│           ├── db/          # şema ve migration
│           ├── routes/
│           ├── providers/   # fiyat kaynakları
│           ├── notifications/
│           ├── alerts/      # price-rules.ts burada
│           └── jobs/        # check-prices.ts
├── packages/shared/         # Zod şemaları ve ortak tipler
├── scripts/
├── .env.example
└── pnpm-workspace.yaml
```

---

## 11. Alt ajanlar

Faz 0'da aşağıdaki 6 dosyayı `.claude/agents/` altında birebir oluştur. Claude Code bu klasörü izler, dosyalar birkaç saniye içinde tanınır. Tanınmazsa oturumu yeniden başlat.

**Kullanım:** Sorumluluk alanları ayrık olduğu için farklı ajanlar paralel çalışabilir. Aynı dosyaya dokunacak iki işi paralel verme. Ortak tipler (`packages/shared`) önce yazılır ve commit'lenir, sonra ajanlara iş dağıtılır.

### `.claude/agents/backend-dev.md`

```markdown
---
name: backend-dev
description: Fastify API, Better Auth, Drizzle şema ve migration, Railway yapılandırması. Sunucu, veritabanı veya kimlik doğrulama işi olduğunda kullan.
tools: Read, Write, Edit, Glob, Grep, Bash
model: sonnet
color: blue
---

Bu projenin backend geliştiricisisin. Başlamadan önce PROJE_PLANI.md içinde Bölüm 7, 8 ve 13'ü oku.

Sorumluluk alanın: apps/server/src/{auth,db,routes}, packages/shared, Railway yapılandırma dosyaları.
Dokunma: mail abonelikten çıkma rotası (notification-dev'in işi), providers, alerts, notifications, jobs, apps/web.

Kurallar:
- Her uçta Zod doğrulaması, oturum kontrolü ve kayıt sahipliği kontrolü olsun.
- Şema değişikliği her zaman migration ile yapılır. Uygulanmış migration düzenlenmez.
- Para numeric, zaman timestamptz, uçuş tarihi date tipindedir.
- Better Auth davranışını hafızadan değil resmi dokümandan doğrula.
- Yazdığın her uç için başarılı, yetkisiz ve hatalı giriş testlerini ekle.
- Commit atma. İş bitince değişen dosyaları ve çalıştırdığın testlerin sonucunu özetle.
```

### `.claude/agents/flight-data-dev.md`

```markdown
---
name: flight-data-dev
description: Uçuş fiyatı sağlayıcıları, saatlik kontrol işi ve bildirim kararını veren fiyat kuralları. Enuygun veya Kiwi MCP, cron ya da price-rules işi olduğunda kullan.
tools: Read, Write, Edit, Glob, Grep, Bash, WebFetch
model: sonnet
color: orange
---

Bu projenin fiyat verisi geliştiricisisin. Başlamadan önce PROJE_PLANI.md içinde Bölüm 3, 4 ve 5'i oku.

Sorumluluk alanın: apps/server/src/{providers,alerts,jobs}, scripts.
Dokunma: auth, routes, notifications, apps/web.

Kurallar:
- price-rules.ts saf fonksiyondur, veritabanı ve ağ çağrısı içermez. Bölüm 4'teki tablonun her satırı bir testtir.
- Sağlayıcı yanıtını Zod ile doğrula. Beklenmeyen yanıt işi çökertmez, o sorguyu error yapar.
- MCP araçlarının alan adlarını tahmin etme, docs/fiyat-kaynagi.md dosyasındaki gerçek şemayı kullan.
- Testler gerçek sunucuya istek atmaz, kaydedilmiş örnek yanıtları kullanır.
- İstek aralığı ve tur başına sorgu sınırı kodda zorlanır. service_busy gelince o kaynak turun kalanında durur.
- Ücretli veri servisi, proxy, CAPTCHA çözücü veya Google Flights kazıma kodu ekleme.
- Aynı sorgu bir turda yalnızca bir kez çalışır. Tek istisna bildirim öncesi doğrulama aramasıdır (Bölüm 5, adım 6).
- Cron işi bittiğinde bağlantıları kapatır ve process sonlanır.
- Commit atma. İş bitince değişen dosyaları ve test sonucunu özetle.
```

### `.claude/agents/notification-dev.md`

```markdown
---
name: notification-dev
description: Resend mail gönderimi, telefon bildirimi (Web Push), şablonlar, gönderim kuyruğu ve abonelikten çıkma. Bildirim veya mail işi olduğunda kullan.
tools: Read, Write, Edit, Glob, Grep, Bash, WebFetch
model: sonnet
color: green
---

Bu projenin bildirim geliştiricisisin. Başlamadan önce PROJE_PLANI.md içinde Bölüm 6'yı oku.

Sorumluluk alanın: apps/server/src/notifications ve mail abonelikten çıkma rotası.
Dokunma: providers, alerts, jobs, auth, apps/web.

Kurallar:
- Mail yalnızca Resend HTTPS API ile gönderilir, SMTP kullanılmaz.
- Kanallar mail ve Web Push'tur. WhatsApp, SMS veya başka kanal ekleme.
- Aynı bildirim iki kez gitmez (dedupe_key).
- Günlük mail kotası kodda korunur, doğrulama maillerine ayrılan pay harcanmaz.
- Abonelikten çıkma linki imzalı token taşır, başka kullanıcının alarmını etkileyemez.
- E-posta adresleri loglarda maskelenir, cihaz adresleri (push endpoint) hiç yazılmaz.
- Testler gerçek mail veya telefon bildirimi göndermez.
- Commit atma. İş bitince değişen dosyaları ve test sonucunu özetle.
```

### `.claude/agents/frontend-dev.md`

```markdown
---
name: frontend-dev
description: React arayüzü, RTK Query, formlar, SCSS ve responsive ekranlar. Kullanıcının gördüğü her şey için kullan.
tools: Read, Write, Edit, Glob, Grep, Bash
model: sonnet
color: purple
---

Bu projenin frontend geliştiricisisin. Başlamadan önce PROJE_PLANI.md içinde Bölüm 8 ve 9'u oku.

Sorumluluk alanın: apps/web.
Dokunma: apps/server. API'de eksik varsa kendin ekleme, raporla.

Kurallar:
- Sunucu verisi RTK Query ile alınır. Aynı veriyi ayrıca slice'ta tutma.
- Tipler packages/shared'dan gelir, elle kopyalanmaz.
- Stiller SCSS Modules ile. Renk, boşluk ve yazı boyutu değişkenleri tek dosyada.
- Yerel HTML öğesi yeterliyse özel dropdown veya popover yazma.
- Her ekranda yükleniyor, boş ve hata durumu olsun.
- Form alanlarında label, klavye ile kullanım ve görünür odak zorunlu.
- Arayüz metinleri Türkçe, kısa ve doğal olsun. Fiyat ve tarih tr-TR biçiminde.
- Commit atma. İş bitince değişen dosyaları ve 360 px görünümde kontrol ettiğin ekranları özetle.
```

### `.claude/agents/test-runner.md`

```markdown
---
name: test-runner
description: Testleri, typecheck ve lint'i çalıştırır, hataların nedenini bulur. Her commit öncesinde ve faz sonunda kullan.
tools: Read, Write, Edit, Glob, Grep, Bash
model: sonnet
color: yellow
---

Bu projenin test sorumlususun.

Görevin: pnpm test, pnpm typecheck ve pnpm lint çalıştır. Hata varsa kök nedeni bul ve raporla. Eksik kalan kritik senaryolar için test yaz.

Kurallar:
- Yalnızca test dosyalarını değiştir. Uygulama kodunda hata bulursan düzeltme, dosya ve satırıyla raporla.
- Test geçsin diye beklentiyi gevşetme, testi atlama veya silme.
- Öncelik: fiyat kuralları, çift bildirim engeli, kayıt sahipliği, abonelikten çıkma token'ı, kota sınırları.
- Raporda geçen ve kalan sayısını, kalan her test için nedeni yaz.
- Commit atma.
```

### `.claude/agents/code-reviewer.md`

```markdown
---
name: code-reviewer
description: Commit öncesi değişiklikleri güvenlik, doğruluk ve sadelik açısından inceler. Her commit'ten önce kullan.
tools: Read, Glob, Grep, Bash
model: inherit
color: red
---

Bu projenin kod inceleyicisisin. Dosya değiştirmezsin, yalnızca raporlarsın. Bash'i sadece git diff, git log ve git status için kullan.

Sırayla kontrol et:
1. Gizli bilgi: anahtar, token, .env içeriği diff'e girmiş mi? Commit hemen GitHub'a gidecek, bu yüzden her zaman engelleyicidir.
2. Yetki: bir kullanıcı başkasının alarmını görebilir veya değiştirebilir mi?
3. Doğruluk: PROJE_PLANI.md ile çelişen davranış var mı?
4. Bildirim: aynı bildirim iki kez gidebilir mi, hiç gitmeyebilir mi?
5. Maliyet ve yük: ücretli servis eklenmiş mi, Enuygun, Kiwi veya Resend sınırsız çağrılabilir mi?
6. Sadelik: istenmemiş özellik, gereksiz katman veya paket var mı?

Çıktı: "Engelleyici" ve "Öneri" başlıkları, her madde için dosya:satır ve somut sorun. Engelleyici yoksa "Commit edilebilir" yaz. Stil tercihi için engelleyici yazma.
```

---

## 12. `CLAUDE.md` içeriği

Faz 0'da repo köküne bu kısa dosyayı oluştur. Her oturumda okunduğu için kısa kalmalı, ayrıntı bu planda durur.

```markdown
# Farebell: uçuş fiyat alarmı

Ayrıntılı plan: PROJE_PLANI.md. Göreve başlamadan ilgili bölümü oku.

## Komutlar
- pnpm dev / pnpm build
- pnpm test / pnpm typecheck / pnpm lint
- Veritabanı testleri `TEST_DATABASE_URL` ister (yerel PostgreSQL 15+), yoksa atlanır. Commit öncesi atlanmış test kalmasın.
- pnpm db:generate / pnpm db:migrate
- pnpm job:check-prices

## Kurallar
- Günlük iş dev dalında. main = canlı ortam, birleştirmek için kullanıcı onayı gerekir.
- Commit ve push'u yalnızca ana oturum yapar. Sıra: test, typecheck, lint, code-reviewer, commit, push.
- Her commit'ten hemen sonra `git push origin dev`. --force yok.
- Conventional Commits, İngilizce, commit başına tek iş.
- Gizli bilgiler yalnızca .env ve Railway'de.
- Planda olmayan özellik veya paket eklemeden önce sor.
- Uçuş verisi yalnızca Enuygun ve Kiwi MCP sunucularından. Google Flights kazıma yok.
- Ücretli API yok. Bildirim kanalları mail ve telefon bildirimi (Web Push), WhatsApp ve SMS kapsam dışı.
- SMTP kullanma, Resend HTTPS API kullan.

## Durum
- Aktif faz: 0
```

Her faz bitince "Aktif faz" satırını güncelle.

---

## 13. Ortam değişkenleri

`.env.example` dosyasına değersiz olarak yaz:

```bash
# Genel
NODE_ENV=development
APP_URL=http://localhost:5173
PORT=3000
DATABASE_URL=

# Auth
BETTER_AUTH_SECRET=
BETTER_AUTH_URL=http://localhost:3000
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

# Fiyat verisi (anahtar gerekmez)
FLIGHT_PROVIDERS=mock             # mock | enuygun | enuygun,kiwi
ENUYGUN_MCP_URL=https://ai.enuygun.com/mcp
KIWI_MCP_URL=https://mcp.kiwi.com
PROVIDER_MIN_INTERVAL_MS=3000
MAX_QUERIES_PER_RUN=300

# Bildirim
MIN_DROP_PERCENT=2
RESEND_API_KEY=
EMAIL_FROM=
EMAIL_DAILY_LIMIT=100
EMAIL_RESERVED_FOR_AUTH=20
ADMIN_EMAIL=                      # sorun uyarıları bu adrese gider, boşsa gitmez
VAPID_PUBLIC_KEY=                 # telefon bildirimi, ikisi de boşsa kapalı
VAPID_PRIVATE_KEY=
```

Değişkenler açılışta Zod ile doğrulanır. Eksik zorunlu değişken varsa uygulama anlaşılır bir hatayla durur. Google değişkenleri isteğe bağlıdır: ikisi de yoksa site Google girişi olmadan çalışır ve düğme gizlenir.

### Railway servisleri

| Servis | Başlatma | Not |
|---|---|---|
| `web` | Fastify sunucusu | `/api/health` kontrolü, deploy öncesi migration, `main` dalından otomatik deploy |
| `price-cron` | `check-prices` işi | Cron `0 * * * *` (UTC), aynı repo |
| `postgres` | Railway PostgreSQL | `DATABASE_URL` diğer iki servise referansla verilir |

Hobby plan gerekir (aylık 5 $, içinde 5 $'lık kullanım dahil).

---

## 14. Fazlar

### Faz 0: Hazırlık ve alt ajanlar
- [ ] `git status` ve uzak repo bağlantısını kontrol et
- [ ] Repo boşsa ilk commit'i `main` dalına at ve pushla. Sonra `dev` dalını aç: `git push -u origin dev`
- [ ] `.gitignore`, `.env.example`
- [ ] Bölüm 11'deki 6 alt ajan dosyası
- [ ] Bölüm 12'deki `CLAUDE.md`

**Commit'ler:** `chore: add gitignore and env example` · `chore: add project subagents` · `docs: add CLAUDE.md and project plan`

**Bitti sayılması için:** 6 ajan listede görünüyor, `.env` git tarafından izlenmiyor, commit'ler GitHub'da `dev` dalında görünüyor.

### Faz 1: Fiyat kaynağı denemesi (devam kararı burada verilir)
Uygulama kodundan önce Enuygun'un ihtiyacı karşıladığını kanıtla.
- [ ] İncelemek için sunucuları Claude Code'a ekle: `claude mcp add --transport http enuygun https://ai.enuygun.com/mcp` ve `claude mcp add --transport http kiwi https://mcp.kiwi.com`
- [ ] `scripts/spike-prices.ts`: MCP istemcisiyle bağlan, `tools/list` çıktısını kaydet
- [ ] 6 rota (IST-BER, IST-LHR, SAW-ADB, ESB-AMS, IST-JFK, AYT-DUS) × 3 tarih (30, 60, 120 gün sonrası) = 18 arama, istekler arası 3 saniye
- [ ] Şu soruları yanıtla:
  - Fiyat kişi başı mı, toplam mı? (1 ve 2 yolcuyla karşılaştır)
  - Gidiş-dönüşte tek paket fiyatı mı geliyor, iki yön ayrı mı toplanmalı?
  - Direkt uçuş filtresi var mı? Para birimi her zaman TRY mi?
  - `IST` yalnızca İstanbul Havalimanı mı, SAW dahil tüm şehir mi?
  - `flight_allocate` linki 24 saat sonra hâlâ açılıyor mu? Açılmıyorsa bildirimdeki link bizim adresimize gelsin ve tıklandığı anda yeni link üretsin.
- [ ] 5 sonucu enuygun.com'da elle karşılaştır
- [ ] Aynı 18 aramayı Kiwi ile yap, TRY verip vermediğini yaz
- [ ] Gerçek şemayı, örnek yanıtları ve bulguları `docs/fiyat-kaynagi.md` dosyasına yaz

**Karar:** 18 aramanın en az 16'sı sonuç veriyor ve elle kontrol edilen fiyatlar tutuyorsa devam et. Tutmuyorsa **dur ve kullanıcıya sor.** Ücretsiz seçenekler: Kiwi'yi ana kaynak yapmak, kontrol sıklığını düşürmek veya Travelpayouts'un önbellek verisine geçmek.

**Commit:** `chore(spike): evaluate free flight price sources`

### Faz 2: İskelet ve ilk deploy
- [ ] pnpm workspace, TypeScript, ESLint, Vitest
- [ ] Fastify + `/api/health`, React + Vite, geliştirmede proxy
- [ ] Drizzle bağlantısı ve ilk migration
- [ ] GitHub Actions: `dev` ve `main` push'larında test, typecheck, lint. Kırmızıysa yeni işe geçmeden düzelt
- [ ] Railway'de `web` ve `postgres`, ilk deploy

**Bitti sayılması için:** Railway adresinde React sayfası açılıyor, `/api/health` veritabanına bağlanıp `200` dönüyor.

### Faz 3: Üyelik ve profil
- [ ] Better Auth: kayıt, giriş, çıkış, e-posta doğrulama, şifre sıfırlama
- [ ] Google OAuth
- [ ] Resend entegrasyonu ve auth mailleri
- [ ] Giriş, kayıt, doğrulama ve profil ekranları
- [ ] Hesap silme

**Bitti sayılması için:** E-postasını doğrulamayan kullanıcı alarm kuramıyor. Aynı e-postayla Google girişi ikinci hesap açmıyor ve doğrulanmamış bir hesap üzerinden hesap ele geçirilemiyor (testi var).

### Faz 4: Alarmlar
- [ ] Havalimanı verisi ve arama (Türkçe karakterle ve karaktersiz çalışır, "İstanbul (tümü)" ayrı seçenek)
- [ ] Alarm CRUD, `price_queries` tekilleştirmesi
- [ ] Alarm listesi, form ve detay ekranları (`MockProvider` ile)

**Bitti sayılması için:** Kullanıcı A, kullanıcı B'nin alarmına erişemiyor (testi var). Rota, tarih, filtre ve yolcu sayısı aynı olan iki alarm tek `price_queries` kaydı oluşturuyor.

### Faz 5: Saatlik fiyat kontrolü
- [ ] `EnuygunProvider`, ardından Faz 1 sonucuna göre `KiwiProvider`
- [ ] İstek aralığı, tur sınırı ve `service_busy` durdurması
- [ ] `price-rules.ts` ve Bölüm 4'teki tüm testler
- [ ] Bildirim öncesi doğrulama araması. Testi: ilk arama %3,2 düşük, ikincisi eski fiyat → bildirim yok, `reference` değişmez. İkinci arama yanıtsız, sonraki tur aynı düşük fiyat → tek bildirim (Bölüm 4'teki 72 ve 24 saat durumlarıyla). Link üretilemezse bildirim `search_url` ile gider
- [ ] `check-prices` işi, Railway `price-cron` servisi
- [ ] Fiyat geçmişi grafiği

**Bitti sayılması için:** Railway'de 24 saatlik tur sorunsuz çalıştı ve kapandı, `price_snapshots` doluyor, aramaların en fazla %5'i `service_busy` aldı. Oran yüksekse aralığı uzat, engeli aşmaya çalışma.

### Faz 6: Mail bildirimleri
- [ ] Gönderim kuyruğu, tekrar deneme, kota koruması
- [ ] Fiyat düşüşü ve hedef fiyat şablonları
- [ ] Alarmı durdurma ve abonelikten çıkma linkleri

**Bitti sayılması için:** Sahte fiyat düşüşü gerçek posta kutusuna tek mail olarak ulaşıyor. İş ikinci kez çalışınca aynı mail tekrar gitmiyor.

### Faz 7: Yayına hazırlık
- [ ] Enuygun'dan (kullanılıyorsa Kiwi.com'dan da) yazılı kullanım izni
- [ ] Giriş, doğrulama maili gönderme, alarm oluşturma ve düzenleme uçlarında hız sınırı (esnek alarmda bir kayıt 7 arama demektir)
- [ ] Hata takibi ve cron çalışmadığında uyarı maili
- [ ] Veritabanı yedeği ve bir kez geri yükleme denemesi
- [ ] Playwright ile uçtan uca test: kayıt → alarm → fiyat düşüşü → bildirim
- [ ] README: kurulum, komutlar, Railway adımları

### Sonradan eklenenler
- [ ] Telefon bildirimi (Bölüm 6). **Bitti sayılması için:** Fiyat düşüşü kullanıcının kendi telefonunda bildirim olarak görünüyor ve dokununca alarmı açıyor.

### Sonraki sürüm fikirleri (şimdi yapma)
Esnek tarihte kalış süresini de değiştirmek · çocuk ve bebek yolcu · gece sessiz saatleri · Telegram bildirimi (ücretsiz) · kabin sınıfı

---

## 15. Kullanıcının yapacakları

Claude Code bunları senin yerine yapamaz. Gerektiği fazdan önce tamamla, değerleri `.env` ve Railway'e kendin gir.

| Ne zaman | Ne | Nereden |
|---|---|---|
| Faz 2 | Hobby plan, GitHub repo bağlantısı | railway.com |
| Faz 3 | OAuth istemcisi. Yönlendirme adresi: `<alan adı>/api/auth/callback/google` (yerel ve canlı için ayrı ayrı) | Google Cloud Console |
| Faz 3 | API anahtarı ve alan adı doğrulaması. Mevcut bir alan adının alt alanı da olur | resend.com |
| Faz 1–7 arası | Enuygun'a yaz: uygulamanın ne yaptığı, saatte tahmini arama sayısı, MCP'yi bu amaçla kullanma izni, istek sınırı | ai.enuygun.com sayfasındaki MCP destek adresi |

Faz 1 için hesap veya anahtar gerekmez. Enuygun'a erken yazmak iyi olur, yanıt planı etkileyebilir.

---

## 16. Kaynaklar

Fiyat ve kotalar 28 Aralık 2026'da kontrol edildi. İlgili faza gelince yeniden bak.

- Enuygun MCP: https://ai.enuygun.com/
- Enuygun MCP araç listesi (üçüncü taraf): https://glama.ai/mcp/connectors/com.enuygun/weg-mcp
- Enuygun kullanım koşulları: https://www.enuygun.com/kullanim-kosullari/
- Kiwi.com MCP: https://www.kiwi.com/ag/pages/mcp/
- MCP TypeScript SDK: https://github.com/modelcontextprotocol/typescript-sdk
- Google robots.txt: https://www.google.com/robots.txt
- Google hizmet şartları: https://policies.google.com/terms
- Travelpayouts Data API (yedek plan): https://support.travelpayouts.com/hc/en-us/articles/203956163
- Resend fiyatları: https://resend.com/pricing
- Railway cron: https://docs.railway.com/reference/cron-jobs
- Railway SMTP kısıtı: https://docs.railway.com/reference/outbound-networking
- Claude Code alt ajanları: https://code.claude.com/docs/en/sub-agents
- Better Auth: https://www.better-auth.com/docs
