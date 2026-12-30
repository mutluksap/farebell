# Fiyat kaynağı bulguları (Faz 1)

Ölçüm: 28 Aralık 2026, 13:10–13:33 UTC. Kod: `scripts/spike-prices.ts`. Ham yanıtlar repoya konmadı. Bütün sayfaların gezilmesi, `limit: 1`, tek yön toplamı, Kiwi ayrı bilet denemeleri ve 13:32'deki ikinci ölçüm betikte yok, ayrıca yapıldı.

## Karar: devam

Enuygun ana kaynak olarak kullanılacak. Yalnızca 24 saatlik link kontrolü açık.

| Ölçüt | Sonuç |
|---|---|
| 18 aramanın en az 16'sı sonuç vermeli | **Geçti:** Enuygun 18/18, Kiwi 18/18 |
| Elle kontrol edilen 5 fiyat tutmalı | **Geçti:** kullanıcı enuygun.com'da 13:32 UTC ölçümüyle karşılaştırdı, tutuyor ([liste](#elle-karşılaştırma)) |
| `flight_allocate` linki 24 saat sonra açılmalı | **Bekliyor:** sunucu süre sınırı olmadığını söylüyor, tıklayarak doğrulanacak ([link](#satın-alma-linki)) |

## Soruların yanıtları (Enuygun)

| Soru | Yanıt |
|---|---|
| Fiyat kişi başı mı, toplam mı? | `price` **tüm yolcuların toplamı**. 1 yolcu 3.209 TL, 2 yolcu 6.418 TL. 2+ yolcuda kişi başı ortalama ayrıca `price_per_passenger` alanında gelir. Ortalama yuvarlanmış olduğu için toplam ondan hesaplanmaz (1.481 × 2 ≠ 2.961). |
| Gidiş-dönüş tek paket mi? | İkisi de olabilir, ama toplamı biz hesaplamıyoruz: iki örnekte de `round_trip.cheapest.formatted_price` en ucuz çiftin toplamı. `fare_type` IST-BER'de `combined` (paket), SAW-ADB'de `separate` (iki yön ayrı fiyatlanır) geldi. Paket 6.981 TL, aynı iki uçuş ayrı tek yön aranınca 3.209 + 3.818 = 7.027 TL. Dikkat: `combined` aramada `flights.departure[].price` de tek yönün değil, gidiş-dönüşün toplamıdır. |
| Direkt uçuş filtresi var mı? | **Var:** `direct_flight: true`. IST-JFK'de 118 sonuç yerine 3 direkt uçuş döndü. Gidiş-dönüşle birlikte de çalışıyor (29 Aralık). |
| Para birimi hep TRY mi? | Bütün yanıtlarda `currency: "TRY"`. Para birimi seçen bir parametre yok, yanıtta yine de kontrol edilmeli. |
| `IST` yalnızca İstanbul Havalimanı mı? | **Hayır, SAW dahil bütün İstanbul.** Sunucu `IST` değerini `ISTA`'ya çevirip `location_note` ile söylüyor. Yalnız IST için `origin: "İstanbul Havalimanı"` yazılır, yanıtta `search_params.origin: "IST"` görünür. `BER`, `AMS` ve `DUS` da aynı şekilde şehir sayılıyor. `SAW`, `ADB`, `ESB`, `AYT`, `LHR`, `JFK` tek havalimanı olarak kaldı. |
| Link 24 saat sonra açılıyor mu? | Sunucuya göre sabit süre yok. İlk 45 dakikada aranan fiyatla açılır, sonra sayfa kendisi yeniden arar ve fiyat değişebilir. Uçuş satıştan kalktıysa arama sonuçları açılır. |

## Uygulamayı etkileyen bulgular

1. **Adres değişmiş.** `https://mcp.enuygun.com/mcp`, 308 ile kalıcı olarak `https://ai.enuygun.com/mcp` adresine yönleniyor. MCP istemcisi başka alan adına yönlendirmeyi izlemiyor, yani eski adresle bağlantı kurulamıyor.
2. **Tek istek yetiyor.** Tek yönde ilk uçuş aramanın en ucuzudur. Sunucu mesajında yazıyor, iki rotada bütün sayfalar gezilerek doğrulandı (95 ve 25 uçuş). `limit: 1` aynı uçuşu yaklaşık 2 KB yanıtla veriyor. Listenin geri kalanı fiyat sırasında değildir.
3. **Fiyat birkaç dakika içinde yaklaşık %3 oynayabiliyor.** 13:14–13:15 turunda dört yurt dışı aramanın en ucuz uçuşu, 13:32 ölçümünden %2,7–3,4 düşük geldi ([liste](#elle-karşılaştırma)). Aynı turda diğer uçuşlar bu yönde kaymadı, kimi daha pahalıydı. VF57 15 denemenin 14'ünde 3.209 TL, yalnız o turda 3.105 TL. Yurt içinde PC4110 9 denemenin 8'inde 1.458 TL, birinde 1.478 TL (%1,4). Nedeni bilinmiyor. Site yüksek olan fiyatları gösterdi, yani düşük fiyatla bildirim gitseydi yanlış olacaktı. Bu yüzden bildirimden önce fiyat ikinci kez aranır (plan Bölüm 5, adım 6). Sapma büyük olasılıkla oturuma bağlı ([Faz 5 ölçümü](#enuygun-3lük-oynama)).
4. **Link aramayla aynı MCP oturumunda üretilmeli.** `flight_allocate` başka oturumdan eski `request_id` ile çağrılınca `no_flight_search` hatası verdi. Saatlik işte arama ve link aynı oturumda kalmalı.
5. **Hata `isError` ile gelmiyor.** Uçuş yoksa `isError: false`, gövdede `success: false` ve `error_code: "no_results"` var. Bu `null` (uçuş yok) sayılır, diğer hata kodları `error`. Tek örnek görüldü (TJK-MQM) ve mesajı "API hatası: Uçuş araması başarısız oldu". Kod gerçek arama hatalarında da gelebilir, bu yüzden daha önce sonuç vermiş bir sorguda tek `no_results` yanıtına güvenilmemeli.
6. **Yanıt yapısal değil.** `structuredContent` ve `outputSchema` yok, JSON metin bloğunun içinde geliyor. Fiyat `"3.209 TL"` biçiminde bir metin. Yalnız `flight_allocate` yanıtındaki `total_price.total` sayı.
7. **Yük:** 64 çağrıda `service_busy` hiç gelmedi, bu yüzden o yanıtın biçimi de görülmedi. Arama yanıtı ortalama 4,2 sn, en uzun 11 sn. Sırayla 300 sorgu yaklaşık 20–25 dakika sürer.

## 18 arama

1 yetişkin, tek yön, en ucuz sonuç, TL. "Aynı uçuş" sütunu, Enuygun'un en ucuz uçuşunun Kiwi'deki fiyatıdır (Kiwi en fazla 15 sonuç döndürdüğü için her zaman bulunmaz). Enuygun fiyatları düşük gelen turdan (bulgu 3), yurt dışı aramalarda Kiwi ile gerçek fark birkaç puan daha küçük olabilir.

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
- Valiz: `adults_hold_bags`, yetişkin başına bir sayı (`[1, 1]`). Ağırlık seçilemiyor, yanıtta da yok. `baggage.checkedBag` bütün yolcuların toplam valiz sayısı, `price` valiz dahil (30 Aralık 2026, tek deneme).
- Satın alma linki arama yanıtında hazır (`bookingUrl`).

## Faz 5 bulguları (29 Aralık 2026)

### Enuygun: tek havalimanı seçmek

Kod aynı zamanda şehir koduysa sunucu bütün şehri arıyor. En kötüsü `DXB`: en ucuz sonuç Şarika'dan (SHJ) geliyor. `search_params` nasıl anlaşıldığını gösterir: şehir "kod + A" (`BERA`), havalimanı yalın koddur (`BER`).

- Tek havalimanına inen adlar denendi ve `providers/enuygun.ts` içindeki listeye yazıldı: IST, AMS, BCN, BER, BKK, BRU, CPH, DUS, DXB, FRA, HOU, OSL, SHA, WAW.
- **Yeni ad denemeden eklenmez.** Ad araması benzerlikle çalışıyor: "Josep Tarradellas Barcelona-El Prat" Meksika'daki SJD'ye, "Frankfurt Main Havalimanı" ZRB'ye (tren garı) gitti ve yanlış bir `no_results` döndü.
- `KUL` ve `MUC` için tek havalimanı veren ad bulunamadı, kodla aranıyor (en ucuz sonuçlar doğru havalimanındandı). Başka şehir kodları da olabilir.
- Sunucunun hiç tanımadığı yerler var: `THR` (Tahran) `city_not_found` döndü. Bu alarmlar hep `error` olur.
- Bu yüzden her yanıtta uçuşun havalimanları kontrol edilir. Tutmuyorsa fiyat yazılmaz, sorgu `error` olur ve logda `Got a flight SAW-SHJ for ISTA-DXB` görünür. Bu satır çıkarsa listeye ad eklenmeli.

### Enuygun: %3'lük oynama

28 dakika boyunca her 90 saniyede bir aynı arama hem açık duran bir oturumda hem yeni oturumda yapıldı (SAW-FRA, VF33):

| Oturum | 3.183 TL | 3.079 TL (-%3,3) |
|---|---|---|
| Aynı oturum, 20 arama | 20 | 0 |
| Her seferinde yeni oturum, 20 arama | 18 | 2 |

Düşük fiyat iki kez, aynı oturumun 3 saniye önce yüksek fiyatı verdiği anda geldi. Aynı oturumda SAW-DUS (20 arama) ve SAW-ADB (10 arama) da hiç oynamadı. Yani **sapma zamana değil, büyük olasılıkla oturuma bağlı**: yeni oturumların kabaca onda biri yurt dışında %3 düşük fiyat görüyor. Örnek küçük, oran kesin değil. Faz 1'de bir turdaki dört yurt dışı aramanın birden düşük gelmesi de buna uyuyor.

- Doğrulamanın yeni oturumda yapılması bu yüzden doğru: sahte düşüşün geçmesi için iki oturumun da düşük fiyat görmesi gerekir, kabaca yüzde bir.
- Geçerse de kendini tekrarlamaz, çünkü `reference` o düşük fiyata iner.
- Canlıda yine de sık görülürse `MIN_DROP_PERCENT` 4'e çıkarılabilir.

### Kiwi

- **Hata boş liste gibi geliyor:** `resultsCount: 0`, `itineraries: []` ve `error: "Something went wrong."`. Uçuş yok sayılmaz.
- **Bu hata çok sık.** Aynı aramalar arka arkaya denendi: IST-BER 3/3 sonuç verdi, SAW-ADB gidiş-dönüş 0/3, SAW-AYT 0/3, uçuş olmayan TJK-MQM bazen hata bazen boş liste. Filtrelerle (`max_sector_stopovers`, `allow_self_transfer`) ilgisi bulunamadı.
- `DXB` burada da SHJ'yi kapsıyor, sonuçlar bizim tarafta süzülüyor. En çok 15 sonuç geldiği için seçilen havalimanı listede hiç olmayabilir.

### Kiwi açılmadan önce

`KiwiProvider` hazır ve test edildi, ama `FLIGHT_PROVIDERS=enuygun,kiwi` yazmadan önce şunlar çözülmeli:

1. İlk `reference` iki kaynak da yanıt verince yazılıyor (plan Bölüm 3). Kiwi'nin hep hata verdiği aramada hedefsiz alarm hiç başlamaz.
2. Enuygun turun ortasında `service_busy` derse kalan sorgular yalnız Kiwi'ye sorulur ve sıra değişmediği için her tur aynı sorgular Enuygun'suz kalır.
3. Enuygun `no_results` derken Kiwi fiyat verirse o fiyat ilk `reference` olur. Kiwi aynı uçuşta %4–30 pahalı olduğu için Enuygun dönünce sahte düşüş çıkabilir.
4. Kiwi valizin ağırlığını söylemiyor. "Valizli bilet ara" en az 15 kg vaat ettiği için 10 kg valizli ucuz bir bilet de düşüş sayılabilir.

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
| `checked_baggage_kg` | integer | Kişi başı valiz ağırlığı, aşağıda "Bagaj" |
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

`departure` ve `arrival` havalimanının yerel saatidir ve biçimi hiç değişmedi (Faz 1 yanıtlarındaki 603 uçuş). Üçte biri ertesi gün iniyor. Aktarmalı uçuşta ilk kalkış ve son varıştır.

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

### Bagaj

`baggage` her uçuşta tek satırlık metindir ve bir yolcu içindir. 30 Aralık 2026'da 10 aramada, 260 uçuşta hep `cabin ..., no checked bag` ya da `cabin ..., checked ...` biçimindeydi. İki parçanın içi değişiyor:

- `1x8 kg`, `2x23 kg`, `1 parça X 23 kg bagaj`, `1 parça bagaj`
- `1 parça X 8 kg kabin bagajı (55x40x23 cm)`, `1 parça kabin bagajı`
- `1 parça X 4 kg el çantası (40x30x15 cm)`, `El çantası`
- `1x0 kg`: 1 parça, ağırlığı bilinmiyor (kabinde de valizde de görüldü)
- `0x0 kg`: kabin hakkı bilinmiyor

Aynı uçuşun metni aramadan aramaya değişebiliyor (`1x4 kg` ya da `1 parça X 4 kg el çantası (40x30x15 cm)`). Kısa biçim türünü söylemediği için uygulama, Enuygun "el çantası" demedikçe "el bagajı" yazar. Gidiş ve dönüşün hakkı farklı olabilir. Metin okunamazsa fiyat yine geçerlidir, yalnızca bagaj gösterilmez.

**Valizli bilet aramak:** Alarmda "Valizli bilet ara" seçiliyse `checked_baggage_kg: 15` gönderilir. `price` valizsiz fiyat olarak kalabilir, valizli fiyat o zaman ayrı bir alanda gelir ve o da tüm yolcuların toplamıdır. `baggage_fare` yoksa `price` ve `baggage` zaten istenen valizi içerir.

```json
{
  "price": "6.434 TL",
  "baggage": "cabin 1 parça X 4 kg el çantası (40x30x15 cm), no checked bag",
  "baggage_fare": { "package_id": "ccd1...", "package_name": "ECOJET", "checked_baggage": "1 parça X 25 kg bagaj", "price": "9.508 TL" }
}
```

30 Aralık 2026'daki denemeler:

- İlk uçuş hep en ucuz valizli biletti, yani `limit: 1` yeterli. Gidiş-dönüşte `round_trip.cheapest` iki yönde de valizi içerir ve `round_trip.checked_baggage_kg` istenen ağırlığı tekrarlar.
- 1 kg ile 15 kg aynı bileti getirdi. İç hatta 20 kg istemek 1.463 TL'lik bileti (15 kg dahil) 2.430 TL yaptı, bu yüzden sınır 15 kg.
- Satın alma linki için `package_id` değerleri `flight_allocate` aracına `package_ids` olarak verilir. Yalnız bir yönün paketi verilse de `total_price` aramadaki valizli fiyatla aynı çıktı (4 deneme).
- `search_url` valiz filtresiyle gelir (`filter-baggages=checked_baggage_15`). Sayfanın hangi fiyatı gösterdiğine bakılmadı.
- Paketin kabin hakkı yanıtta yok, bu yüzden paketli bilette yalnız valiz gösterilir.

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

### `flight_price_calendar` (kullanılmıyor)

29 Aralık 2026'da iki kez denendi (İstanbul–Berlin). Giriş: `origin`, `destination`, `start_date`, `end_date`. Son aramalardan gelen yaklaşık **tek yön** fiyatları veriyor, bugünden itibaren 66 gün için. Daha ileri bir başlangıç `out_of_range` ile reddediliyor. Dönüş tarihi, yolcu sayısı ve direkt filtresi yok. Bu yüzden esnek tarihlerde her gün `flight_search` ile aranıyor.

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
        "from": "SAW", "to": "BER", "stops": 0, "departureTime": "2027-01-27T11:35:00", "arrivalTime": "2027-01-27T12:40:00",
        "segments": [{ "from": "SAW", "to": "BER", "carrier": "VF", "carrierName": "AJet", "flightNumber": "VF57" }]
      },
      "inbound": null
    }
  ]
}
```

## Elle karşılaştırma

Kullanıcı 28 Aralık 2026'da enuygun.com'da baktı. İlk ölçümün fiyatlarının bir kısmı tutmadı, 13:32 UTC ölçümü (iki ayrı oturumda aynı sonuç) siteyle tuttu.

| Arama | En ucuz uçuş | 13:14–13:15 | 13:32 | Fark |
|---|---|---|---|---|
| [IST-BER, 27.01.2027](https://www.enuygun.com/ucak-bileti/arama/istanbul-berlin-ista-bera/?domain=tr&geotrip=international&gidis=27.01.2027&sinif=ekonomi&trip=international&yetiskin=1) | VF57 11:35 | 3.105 TL | 3.209 TL | +%3,3 |
| [IST-LHR, 26.02.2027](https://www.enuygun.com/ucak-bileti/arama/istanbul-london-heathrow-havalimani-ista-lhr/?domain=tr&geotrip=international&gidis=26.02.2027&sinif=ekonomi&trip=international&yetiskin=1) | BA677 14:55 | 4.691 TL | 4.822 TL | +%2,8 |
| [SAW-ADB, 27.01.2027](https://www.enuygun.com/ucak-bileti/arama/istanbul-sabiha-gokcen-havalimani-izmir-adnan-menderes-havalimani-saw-adb/?domain=tr&geotrip=domestic&gidis=27.01.2027&sinif=ekonomi&trip=domestic&yetiskin=1) | PC4110 06:50 | 1.458 TL | 1.458 TL | yok |
| [AYT-DUS, 26.02.2027](https://www.enuygun.com/ucak-bileti/arama/antalya-havalimani-dusseldorf-ayt-dusa/?domain=tr&geotrip=international&gidis=26.02.2027&sinif=ekonomi&trip=international&yetiskin=1) | PC5011 11:00 | 3.549 TL | 3.648 TL | +%2,8 |
| [ESB-AMS, 26.02.2027](https://www.enuygun.com/ucak-bileti/arama/ankara-esenboga-havalimani-amsterdam-esb-amsa/?domain=tr&geotrip=international&gidis=26.02.2027&sinif=ekonomi&trip=international&yetiskin=1) | VF501 13:15 | 5.692 TL | 5.890 TL | +%3,5 |

## Satın alma linki

28 Aralık 2026, 13:18 UTC'de (TSİ 16:18) üretildi. 29 Aralık TSİ 16:18'den sonra açılınca VF57 27.01.2027 sayfasına gitmeli:

https://www.enuygun.com/ucak-bileti/deep-link-handler/?origin=ISTA&destination=BERA&adult=1&child=0&infant=0&departure=27.01.2027&flight_ids%5B%5D=VF57%3AU%3A2027-01-27%2011%3A35%3A00%3A0X1&request_id=e97a826b844b46788460336d23ff84ad&currency=TRY&affiliate=5605&utm_source=mcp&utm_medium=app

## Yeniden çalıştırma

```bash
pnpm install
pnpm spike:prices matrix enuygun
```

Diğer komutlar: `tools`, `checks` (iki kaynak için), `stability`, `links` (yalnız Enuygun). Sonuçlar `spike-output/` klasörüne yazılır, git izlemez.
