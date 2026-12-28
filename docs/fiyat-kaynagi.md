# Fiyat kaynağı bulguları (Faz 1)

Ölçüm: 28 Aralık 2026, 13:10–13:24 UTC. Kod: `scripts/spike-prices.ts`. Ham yanıtlar repoya konmadı. Bütün sayfaların gezilmesi, `limit: 1`, tek yön toplamı ve Kiwi ayrı bilet denemeleri betikte yok, elle birer kez yapıldı.

## Karar durumu

| Ölçüt | Sonuç |
|---|---|
| 18 aramanın en az 16'sı sonuç vermeli | **Geçti:** Enuygun 18/18, Kiwi 18/18 |
| Elle kontrol edilen 5 fiyat tutmalı | **Bekliyor:** kullanıcı enuygun.com'da karşılaştıracak ([liste](#elle-karşılaştırma)) |
| `flight_allocate` linki 24 saat sonra açılmalı | **Bekliyor:** sunucu süre sınırı olmadığını söylüyor, tıklayarak doğrulanacak ([link](#satın-alma-linki)) |

## Soruların yanıtları (Enuygun)

| Soru | Yanıt |
|---|---|
| Fiyat kişi başı mı, toplam mı? | `price` **tüm yolcuların toplamı**. 1 yolcu 3.209 TL, 2 yolcu 6.418 TL. 2+ yolcuda kişi başı ortalama ayrıca `price_per_passenger` alanında gelir. Ortalama yuvarlanmış olduğu için toplam ondan hesaplanmaz (1.481 × 2 ≠ 2.961). |
| Gidiş-dönüş tek paket mi? | İkisi de olabilir, ama toplamı biz hesaplamıyoruz: iki örnekte de `round_trip.cheapest.formatted_price` en ucuz çiftin toplamı. `fare_type` IST-BER'de `combined` (paket), SAW-ADB'de `separate` (iki yön ayrı fiyatlanır) geldi. Paket 6.981 TL, aynı iki uçuş ayrı tek yön aranınca 3.209 + 3.818 = 7.027 TL. Dikkat: `combined` aramada `flights.departure[].price` de tek yönün değil, gidiş-dönüşün toplamıdır. |
| Direkt uçuş filtresi var mı? | **Var:** `direct_flight: true`. IST-JFK'de 118 sonuç yerine 3 direkt uçuş döndü. Gidiş-dönüşle birlikte denenmedi. |
| Para birimi hep TRY mi? | Bütün yanıtlarda `currency: "TRY"`. Para birimi seçen bir parametre yok, yanıtta yine de kontrol edilmeli. |
| `IST` yalnızca İstanbul Havalimanı mı? | **Hayır, SAW dahil bütün İstanbul.** Sunucu `IST` değerini `ISTA`'ya çevirip `location_note` ile söylüyor. Yalnız IST için `origin: "İstanbul Havalimanı"` yazılır, yanıtta `search_params.origin: "IST"` görünür. `BER`, `AMS` ve `DUS` da aynı şekilde şehir sayılıyor. `SAW`, `ADB`, `ESB`, `AYT`, `LHR`, `JFK` tek havalimanı olarak kaldı. |
| Link 24 saat sonra açılıyor mu? | Sunucuya göre sabit süre yok. İlk 45 dakikada aranan fiyatla açılır, sonra sayfa kendisi yeniden arar ve fiyat değişebilir. Uçuş satıştan kalktıysa arama sonuçları açılır. |

## Uygulamayı etkileyen bulgular

1. **Adres değişmiş.** `https://mcp.enuygun.com/mcp`, 308 ile kalıcı olarak `https://ai.enuygun.com/mcp` adresine yönleniyor. MCP istemcisi başka alan adına yönlendirmeyi izlemiyor, yani eski adresle bağlantı kurulamıyor.
2. **Tek istek yetiyor.** Tek yönde ilk uçuş aramanın en ucuzudur. Sunucu mesajında yazıyor, iki rotada bütün sayfalar gezilerek doğrulandı (95 ve 25 uçuş). `limit: 1` aynı uçuşu yaklaşık 2 KB yanıtla veriyor. Listenin geri kalanı fiyat sırasında değildir.
3. **Fiyat birkaç dakika içinde sebepsiz oynayabiliyor.** Aynı aramada VF57 13 denemenin 12'sinde 3.209 TL, birinde 3.105 TL geldi (%3,2). PC4110 7 denemenin 6'sında 1.458 TL, birinde 1.478 TL (%1,4). Nedeni bilinmiyor. İlk örnek %2 eşiğini geçtiği için sahte `PRICE_DROP` üretir.
4. **Link aramayla aynı MCP oturumunda üretilmeli.** `flight_allocate` başka oturumdan eski `request_id` ile çağrılınca `no_flight_search` hatası verdi. Saatlik işte arama ve link aynı oturumda kalmalı.
5. **Hata `isError` ile gelmiyor.** Uçuş yoksa `isError: false`, gövdede `success: false` ve `error_code: "no_results"` var. Bu `null` (uçuş yok) sayılır, diğer hata kodları `error`. Tek örnek görüldü (TJK-MQM) ve mesajı "API hatası: Uçuş araması başarısız oldu". Kod gerçek arama hatalarında da gelebilir, bu yüzden daha önce sonuç vermiş bir sorguda tek `no_results` yanıtına güvenilmemeli.
6. **Yanıt yapısal değil.** `structuredContent` ve `outputSchema` yok, JSON metin bloğunun içinde geliyor. Fiyat `"3.209 TL"` biçiminde bir metin. Yalnız `flight_allocate` yanıtındaki `total_price.total` sayı.
7. **Yük:** 54 çağrıda `service_busy` hiç gelmedi, bu yüzden o yanıtın biçimi de görülmedi. Arama yanıtı ortalama 4,2 sn, en uzun 11 sn. Sırayla 300 sorgu yaklaşık 20–25 dakika sürer.

## 18 arama

1 yetişkin, tek yön, en ucuz sonuç, TL. "Aynı uçuş" sütunu, Enuygun'un en ucuz uçuşunun Kiwi'deki fiyatıdır (Kiwi en fazla 15 sonuç döndürdüğü için her zaman bulunmaz).

| Rota | Tarih | Sonuç sayısı | Enuygun | Uçuş | Kiwi | Uçuş | Kiwi farkı | Aynı uçuş Kiwi'de |
|---|---|---|---|---|---|---|---|---|
| IST-BER | 27.01.2027 | 95 | 3.105 | VF57 (SAW) | 3.243 | VF57 (SAW) | +4% | 3.243 (+4%) |
| IST-BER | 26.02.2027 | 94 | 3.105 | VF57 (SAW) | 3.242 | VF57 (SAW) | +4% | 3.242 (+4%) |
| IST-BER | 27.04.2027 | 124 | 3.686 | PC981 (SAW) | 3.934 | PC981 (SAW) | +7% | 3.934 (+7%) |
| IST-LHR | 27.01.2027 | 107 | 5.523 | BA681 (IST) | 7.586 | VF57 + EW8464 (SAW) | +37% | – |
| IST-LHR | 26.02.2027 | 106 | 4.691 | BA677 (IST) | 7.039 | VF25 + EW9466 (SAW) | +50% | – |
| IST-LHR | 27.04.2027 | 123 | 4.691 | BA719 (IST) | 7.100 | LO136 + LO285 (IST) | +51% | – |
| SAW-ADB | 27.01.2027 | 25 | 1.458 | PC4110 (SAW) | 1.796 | VF3064 (SAW) | +23% | 1.899 (+30%) |
| SAW-ADB | 26.02.2027 | 23 | 1.458 | PC2182 (SAW) | 1.789 | VF3078 (SAW) | +23% | 1.898 (+30%) |
| SAW-ADB | 27.04.2027 | 32 | 1.459 | VF3084 (SAW) | 1.795 | VF3066 (SAW) | +23% | 1.812 (+24%) |
| ESB-AMS | 27.01.2027 | 73 | 6.262 | VF3007 + VF1 (ESB) | 6.496 | VF3009 + PC1251 (ESB) | +4% | – |
| ESB-AMS | 26.02.2027 | 74 | 5.692 | VF501 (ESB) | 5.995 | VF501 (ESB) | +5% | 5.995 (+5%) |
| ESB-AMS | 27.04.2027 | 61 | 9.592 | VF3001 + VF3 (ESB) | 6.395 | VF4024 + PC5015 (ESB) | -33% | 10.381 (+8%) |
| IST-JFK | 27.01.2027 | 118 | 19.332 | JU423 + JU500 (IST) | 20.433 | PC1043 + TP561 + TP209 (SAW) | +6% | – |
| IST-JFK | 26.02.2027 | 81 | 24.390 | AA7041 + AA6934 (IST) | 18.413 | PC305 + TP1241 + TP209 (SAW) | -25% | – |
| IST-JFK | 27.04.2027 | 122 | 24.390 | AA6724 + AA6940 (IST) | 18.004 | VY8613 + TP1031 + TP209 (IST) | -26% | – |
| AYT-DUS | 27.01.2027 | 93 | 4.767 | PC2019 + PC1001 (AYT) | 5.109 | PC2019 + PC1001 (AYT) | +7% | 5.109 (+7%) |
| AYT-DUS | 26.02.2027 | 87 | 3.549 | PC5011 (AYT) | 3.907 | PC5011 (AYT) | +10% | 3.907 (+10%) |
| AYT-DUS | 27.04.2027 | 110 | 3.555 | 4M211 (AYT) | 4.595 | 4M211 (AYT) | +29% | 4.595 (+29%) |

## Kiwi.com

- `currency: "TRY"` verilince fiyatı TRY döndürüyor, varsayılan EUR. 18/18 sonuç, ortalama 2,3 sn.
- `price` tüm yolcuların toplamı ve sayı olarak geliyor. Gidiş-dönüş tek toplam fiyat.
- **Tek yön:** Enuygun 18 aramanın 15'inde daha ucuz. Karşılaştırılabilen 11 aynı uçuşun hepsi Kiwi'de %4–30 pahalı.
- **Kiwi'nin ucuz çıktığı 3 arama ayrı biletlerin birleşimi.** `allow_self_transfer: false` ile (varsayılan `true`) aynı aramalar 25.622, 25.643 ve 10.381 TL verdi, yani Enuygun 18 aramanın hepsinde daha ucuz oldu. Ayrı bilette bağlantıyı kaçırma riski yolcudadır.
- **Gidiş-dönüş:** Yurt dışı örnekte Kiwi daha ucuz. Aynı VF57 + VF60 çifti 1 yolcu için 6.550 TL (Enuygun 6.981), 2 yolcu için 13.472 TL (Enuygun 13.962). Yurt içi örnekte Enuygun ucuz: 2.965 TL, Kiwi 3.583 TL. Her biri tek rota, genelleme yapılamaz.
- `IST` burada da SAW'ı kapsıyor. "İstanbul Havalimanı" yazmak da sonucu daraltmadı, kalkış havalimanı bizim tarafta süzülmeli.
- Direkt filtre: `max_sector_stopovers: 0`. Uçuş yoksa `itineraries` boş dizi.
- Satın alma linki arama yanıtında hazır (`bookingUrl`).

## Enuygun şeması

Sunucu: `enuygun-mcp-server` 1.0.0, Streamable HTTP. Tarihler `GG.AA.YYYY`.

### `flight_search` girişi

Zorunlu: `origin`, `destination`, `departure_date`.

| Alan | Tip | Not |
|---|---|---|
| `origin`, `destination` | string | Şehir ya da havalimanı adı, IATA kodu da çalışıyor |
| `departure_date`, `return_date` | string | `GG.AA.YYYY` |
| `adults`, `children`, `infants` | integer | Yetişkin ve çocuk toplam en fazla 9 |
| `cabin_class` | string | `ECONOMY`, `PREMIUM_ECONOMY`, `BUSINESS`, `FIRST` |
| `direct_flight` | boolean | Yalnız direkt uçuşlar |
| `airlines` | string[] | IATA kodları |
| `departure_after/before`, `arrival_after/before` | string | `HH:MM`, dönüş için `return_*` ve `return_arrival_*` |
| `max_price` | number | **Kişi başı** ve yön başına, paket gidiş-dönüşte paketin kişi başı fiyatı |
| `checked_baggage_kg` | integer | |
| `page`, `limit` | integer | `limit` yön başına, varsayılan 15, en fazla 20 |

### `flight_search` yanıtı (kısaltılmış)

Tek yön, 2 yetişkin:

```json
{
  "success": true,
  "data": {
    "total_count": 94,
    "search_params": {
      "origin": "ISTA", "destination": "BERA", "departure_date": "27.01.2027", "return_date": null,
      "passengers": { "adults": 2, "children": 0, "infants": 0 },
      "cabin_class": "ECONOMY", "direct_flight": false
    },
    "search_url": "https://www.enuygun.com/ucak-bileti/arama/...",
    "request_id": "56b95e1b5d584f059e51ecfa1e2df01a",
    "currency": "TRY",
    "returned_count": 20,
    "pagination": { "page": 1, "limit": 20, "has_more": true },
    "location_note": "IST hem şehir hem havalimanı kodu olduğu için İstanbul (tüm havalimanları) arandı; ...",
    "flights": {
      "departure": [
        {
          "enuid": "VF57:U:2027-01-27 11:35:00:0X1",
          "airline": "AJet",
          "flight_numbers": "VF57",
          "departure": "27.01.2027 11:35 SAW",
          "arrival": "27.01.2027 12:40 BER",
          "stops": 0,
          "duration": "3h05m",
          "price": "6.418 TL",
          "baggage": "cabin 1 parça X 4 kg el çantası (40x30x15 cm), no checked bag",
          "price_per_passenger": "3.209 TL"
        }
      ],
      "return": []
    },
    "notes": ["price is the total for all passengers; ..."]
  },
  "message": "94 uçuş bulundu, 20 tanesi listelendi. İlk uçuş aramanın en ucuzudur; ...",
  "session_id": "..."
}
```

Aktarmalı uçuşta `flight_numbers` boşlukla ayrılır (`"JU423 JU356"`), `via` alanı eklenir. `price_per_passenger` yalnız 2+ yolcuda gelir.

Gidiş-dönüşte `flights.return` dolar ve `round_trip` eklenir:

```json
{
  "round_trip": {
    "cheapest": {
      "departure_flight_id": "VF57:U:2027-01-27 11:35:00:0X1",
      "return_flight_id": "VF60:U:2027-02-03 17:05:00:0X1",
      "formatted_price": "13.962 TL",
      "fare_type": "combined",
      "listed": true,
      "average_per_passenger": 6981
    }
  }
}
```

Uçuş yok:

```json
{
  "success": false,
  "error": "Uçuş araması başarısız oldu",
  "error_code": "no_results",
  "data": { "total_count": 0, "currency": "TRY", "flights": [], "airlines": [], "airports": [] }
}
```

Dikkat: burada `flights` nesne değil **boş dizi**, `request_id` ve `returned_count` da yok.

### `flight_allocate`

Giriş: `flight_ids` (zorunlu, `enuid` değerleri, gidiş-dönüşte iki tane) ve `request_id` (aramanın `data.request_id` değeri). `package_ids`, `seats`, `baggage`, `products` isteğe bağlı, kullanmıyoruz. Rezervasyon yapmaz, ücret almaz.

```json
{
  "success": true,
  "data": {
    "deep_link_url": "https://www.enuygun.com/ucak-bileti/deep-link-handler/?...",
    "flight_count": 1,
    "total_price": { "total": 3209, "currency": "TRY", "formatted_price": "3.209 TL", "price_scope": "total_for_all_passengers" },
    "link_validity": "The link has no fixed expiry time, ..."
  }
}
```

## Kiwi şeması (kullanılan alanlar)

`search-flight` girişi: `flyFrom`, `flyTo`, `departureDate` (`GG/AA/YYYY`), `returnDate`, `adults`, `currency`, `max_sector_stopovers`, `allow_self_transfer`. Yanıt `structuredContent` içinde:

```json
{
  "currency": "TRY",
  "resultsCount": 15,
  "itineraries": [
    {
      "id": "1db80042516d000092d53e8e_0",
      "tripType": "oneway",
      "price": 3243,
      "bookingUrl": "https://kiwi.com/u/7pttwdubbd",
      "outbound": {
        "from": "SAW", "to": "BER", "stops": 0, "departureTime": "2027-01-27T11:35:00",
        "segments": [{ "from": "SAW", "to": "BER", "carrier": "VF", "carrierName": "AJet", "flightNumber": "VF57" }]
      },
      "inbound": null
    }
  ]
}
```

## Elle karşılaştırma

Fiyatlar 28 Aralık 2026, 13:14–13:16 UTC'de (TSİ 16:14–16:16) görüldü. Aradan saatler geçerse fark normaldir, o zaman aramayı yeniden çalıştırıp hemen karşılaştır.

| Arama | Beklenen en ucuz |
|---|---|
| [IST-BER, 27.01.2027](https://www.enuygun.com/ucak-bileti/arama/istanbul-berlin-ista-bera/?domain=tr&geotrip=international&gidis=27.01.2027&sinif=ekonomi&trip=international&yetiskin=1) | 3.105 TL veya 3.209 TL, VF57 11:35 |
| [IST-LHR, 26.02.2027](https://www.enuygun.com/ucak-bileti/arama/istanbul-london-heathrow-havalimani-ista-lhr/?domain=tr&geotrip=international&gidis=26.02.2027&sinif=ekonomi&trip=international&yetiskin=1) | 4.691 TL, BA677 14:55 |
| [SAW-ADB, 27.01.2027](https://www.enuygun.com/ucak-bileti/arama/istanbul-sabiha-gokcen-havalimani-izmir-adnan-menderes-havalimani-saw-adb/?domain=tr&geotrip=domestic&gidis=27.01.2027&sinif=ekonomi&trip=domestic&yetiskin=1) | 1.458 TL, PC4110 06:50 |
| [AYT-DUS, 26.02.2027](https://www.enuygun.com/ucak-bileti/arama/antalya-havalimani-dusseldorf-ayt-dusa/?domain=tr&geotrip=international&gidis=26.02.2027&sinif=ekonomi&trip=international&yetiskin=1) | 3.549 TL, PC5011 11:00 |
| [ESB-AMS, 26.02.2027](https://www.enuygun.com/ucak-bileti/arama/ankara-esenboga-havalimani-amsterdam-esb-amsa/?domain=tr&geotrip=international&gidis=26.02.2027&sinif=ekonomi&trip=international&yetiskin=1) | 5.692 TL, VF501 13:15 |

## Satın alma linki

28 Aralık 2026, 13:18 UTC'de (TSİ 16:18) üretildi. 29 Aralık TSİ 16:18'den sonra açılınca VF57 27.01.2027 sayfasına gitmeli:

https://www.enuygun.com/ucak-bileti/deep-link-handler/?origin=ISTA&destination=BERA&adult=1&child=0&infant=0&departure=27.01.2027&flight_ids%5B%5D=VF57%3AU%3A2027-01-27%2011%3A35%3A00%3A0X1&request_id=e97a826b844b46788460336d23ff84ad&currency=TRY&affiliate=5605&utm_source=mcp&utm_medium=app

## Yeniden çalıştırma

```bash
pnpm install
pnpm spike:prices matrix enuygun
```

Diğer komutlar: `tools`, `checks` (iki kaynak için), `stability`, `links` (yalnız Enuygun). Sonuçlar `spike-output/` klasörüne yazılır, git izlemez.
