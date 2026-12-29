/**
 * Turkish city names for airports whose city is different, a suburb or missing in OurAirports.
 * Airports of the same city are listed by importance, search results keep that order.
 */
export const TURKISH_CITIES: Record<string, string> = {
  // Türkiye
  İstanbul: "IST SAW", İzmir: "ADB", Bodrum: "BJV", Çukurova: "COV", Alanya: "GZP", Hatay: "HTY", Kütahya: "KZR",
  Merzifon: "MZH", Zonguldak: "ONQ", Tekirdağ: "TEQ", Bursa: "YEI", Hakkari: "YKO", "Rize-Artvin": "RZV", "Ordu-Giresun": "OGU",
  // Cyprus, Greece, Balkans
  Lefkoşa: "ECN", Larnaka: "LCA", Baf: "PFO", Atina: "ATH", Selanik: "SKG", Kandiye: "HER", Hanya: "CHQ", Rodos: "RHO",
  İstanköy: "KGS", Korfu: "CFU", Santorini: "JTR", Zakintos: "ZTH", Kavala: "KVA", Kefalonya: "EFL", Midilli: "MJT",
  Sakız: "JKH", Sisam: "SMI", Mikonos: "JMK", Sofya: "SOF", Burgaz: "BOJ", Varna: "VAR", Filibe: "PDV",
  Bükreş: "OTP BBU", Köstence: "CND", "Kaloşvar": "CLJ", Temeşvar: "TSR", Yaş: "IAS", Braşov: "GHV", Kişinev: "RMO",
  Belgrad: "BEG", Niş: "INI", Saraybosna: "SJJ", Tuzla: "TZL", "Banja Luka": "BNX", Üsküp: "SKP", Ohri: "OHD",
  Tiran: "TIA", Priştine: "PRN", Podgoritsa: "TGD", Tivat: "TIV", Zagreb: "ZAG", Rijeka: "RJK", Ljubljana: "LJU",
  // Western and northern Europe
  Londra: "LHR LGW STN LTN LCY SEN", Birmingham: "BHX", Manchester: "MAN", Leeds: "LBA", Newcastle: "NCL",
  Edinburgh: "EDI", Belfast: "BFS BHD", Paris: "CDG ORY BVA", Nice: "NCE", Lyon: "LYS", Marsilya: "MRS", Toulouse: "TLS",
  Lille: "LIL", Rennes: "RNS", Strazburg: "SXB", "Basel-Mulhouse": "BSL", Berlin: "BER", Münih: "MUC", Frankfurt: "FRA HHN",
  Köln: "CGN", Nürnberg: "NUE", Leipzig: "LEJ", Münster: "FMO", Paderborn: "PAD", Karlsruhe: "FKB", Kassel: "KSF",
  Viyana: "VIE", Graz: "GRZ", Klagenfurt: "KLU", Cenevre: "GVA", Zürih: "ZRH", Brüksel: "BRU CRL", Lüksemburg: "LUX",
  Kopenhag: "CPH", Stokholm: "ARN BMA NYO VST", Göteborg: "GOT", Oslo: "OSL TRF", Helsinki: "HEL", Reykjavik: "KEF RKV",
  Lizbon: "LIS", Barselona: "BCN", Sevilla: "SVQ", Lanzarote: "ACE", Fuerteventura: "FUE", "Gran Canaria": "LPA",
  İbiza: "IBZ", Menorca: "MAH", Murcia: "RMU", Asturias: "OVD", Malta: "MLA",
  Roma: "FCO CIA", Milano: "MXP LIN BGY", Venedik: "VCE TSF", Napoli: "NAP", Floransa: "FLR", Torino: "TRN", Cenova: "GOA",
  Bolonya: "BLQ", Verona: "VRN", Ancona: "AOI", Trieste: "TRS", Katanya: "CTA",
  // Central and eastern Europe
  Prag: "PRG", Ostrava: "OSR", Budapeşte: "BUD", Varşova: "WAW WMI", Krakov: "KRK", Rzeszów: "RZE",
  Moskova: "SVO VKO DME ZIA", Kazan: "KZN", Soçi: "AER", Mahaçkale: "MCX", Astrahan: "ASF", Yaroslavl: "IAR",
  Yekaterinburg: "SVX", Vladivostok: "VVO",
  // Caucasus and Central Asia
  Bakü: "GYD", Gence: "GNJ", Nahçıvan: "NAJ", Tiflis: "TBS", Batum: "BUS", Kutaisi: "KUT", Sohum: "SUI", Erivan: "EVN",
  Almatı: "ALA", Çimkent: "CIT", Karaganda: "KGF", Aktav: "SCO", Aktöbe: "AKX", Türkistan: "HSA", Taşkent: "TAS",
  Semerkant: "SKD", Buhara: "BHK", Ürgenç: "UGC", Bişkek: "BSZ", Oş: "OSS", Duşanbe: "DYU", Hocent: "LBD", Aşkabat: "ASB",
  // Middle East and North Africa
  Tahran: "IKA THR", Tebriz: "TBZ", İsfahan: "IFN", Şiraz: "SYZ", Meşhed: "MHD", Bağdat: "BGW", Erbil: "EBL", Kerkük: "KIK",
  Basra: "BSR", Necef: "NJF", Süleymaniye: "ISU", Şam: "DAM", Halep: "ALP", Beyrut: "BEY", Akabe: "AQJ", Riyad: "RUH",
  Cidde: "JED", Medine: "MED", Dammam: "DMM", Taif: "TIF", Yanbu: "YNB", Tebük: "TUU", Dubai: "DXB DWC", "Abu Dabi": "AUH",
  Şarika: "SHJ", Kuveyt: "KWI", Bahreyn: "BAH", Maskat: "MCT", Salale: "SLL", Sana: "SAH", Kahire: "CAI SPX",
  İskenderiye: "HBE", Hurgada: "HRG", "Şarm El-Şeyh": "SSH", Luksor: "LXR", Asvan: "ASW", Trablus: "MJI", Bingazi: "BEN",
  Tunus: "TUN", Cerbe: "DJE", Cezayir: "ALG", Konstantin: "CZL", Oran: "ORN", Kazablanka: "CMN", Marakeş: "RAK",
  Tanca: "TNG", Fes: "FEZ", Agadir: "AGA", Tetuan: "TTU",
  // Africa
  "Addis Ababa": "ADD", Mogadişu: "MGQ", Hartum: "KRT", Cibuti: "JIB", Zanzibar: "ZNZ", Kilimanjaro: "JRO", Mauritius: "MRU",
  // Asia and Oceania
  Kabil: "KBL", İslamabad: "ISB", Karaçi: "KHI", Lahor: "LHE", Peşaver: "PEW", "Yeni Delhi": "DEL", Mumbai: "BOM NMI",
  Goa: "GOI GOX", Kalküta: "CCU", Kolombo: "CMB RML", Maldivler: "MLE", Katmandu: "KTM", Dakka: "DAC", "Ulan Batur": "UBN",
  Pekin: "PEK PKX", Şanghay: "PVG SHA", "Hong Kong": "HKG", Makao: "MFM", Urumçi: "URC", Kaşgar: "KHG", Tokyo: "HND NRT",
  Osaka: "KIX ITM", Nagoya: "NGO", Seul: "ICN GMP", Taipei: "TPE TSA", Bangkok: "BKK DMK", "Koh Samui": "USM", Hanoi: "HAN",
  "Ho Chi Minh": "SGN", "Phu Quoc": "PQC", "Nha Trang": "CXR", "Kuala Lumpur": "KUL SZB", Singapur: "SIN", Bali: "DPS",
  Cakarta: "CGK HLP", Lombok: "LOP", Manila: "MNL", Sidney: "SYD",
  // Americas
  "New York": "JFK EWR LGA", Chicago: "ORD MDW", "Washington": "IAD DCA", Boston: "BOS", Miami: "MIA", Houston: "IAH HOU",
  Dallas: "DFW DAL", "Los Angeles": "LAX", "San Francisco": "SFO", Meksiko: "MEX", Cancun: "CUN", Havana: "HAV",
  "São Paulo": "GRU CGH", "Rio de Janeiro": "GIG SDU", "Buenos Aires": "EZE AEP", Karakas: "CCS",
};
