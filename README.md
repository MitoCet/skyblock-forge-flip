# Skyblock Forge Flip

Hypixel Skyblock'taki forge tariflerinin hangisinin en çok kâr getirdiğini gösteren bir web sitesi.

- **En kârlı:** Tüm forge tarifleri; item başına kâr, saatlik kâr, kâr oranı, maliyet veya süreye göre sıralanır. Bazaar / Auction House filtresi vardır.
- **Karşılaştır:** Seçtiğin itemler yan yana, kâr geçmişi grafiğiyle birlikte.
- **NPC vs Bazaar:** NPC satış fiyatı olan her Bazaar iteminde NPC'ye mi Bazaar'a mı satmanın daha iyi olduğu, ve Bazaar'dan alıp NPC'ye satmanın (NPC flip) adet başına kârı. "Farming" görünümü seçili farming itemlerinde (Enchanted Hay Bale, Mutant Nether Wart, Polished Pumpkin, Fermento, Helianthus vb.) NPC ve Bazaar fiyatını yan yana gösterir.
- **Craft mı al mı:** Crafting table tarifi olan her itemde hazır almak mı (Bazaar ya da AH lowest BIN) malzemeleri alıp craftlamak mı daha ucuz, ve craftlayıp satmanın kârı. İstersen malzemelerin alt tarifleri de hesaba katılır.
- **Craftla mı sat mı:** Elindeki malzemeleri olduğu gibi satmak mı, yoksa craftlayıp çıkan itemi satmak mı daha çok kazandırır. İki taraftan da Bazaar vergisi ve AH ücretleri düşülür; istersen NPC'ye satış (vergisiz) daha iyiyse o kullanılır. Satıra tıklayınca her malzemenin nereye kaça satıldığı görünür. Üstteki **Hesapla** kutusunda bir item seçip adet yazınca (craftlanacak item ya da elindeki ana malzeme adedi) toplam kâr veya zarar görünür.
- **Mining kârları:** Kazdığın her şey tek sekmede; üstteki seçiciyle tek tek (Tungsten, Umber, Glacite, Mithril, Titanium, Hard Stone, Refined Mineral / Glossy / Suspicious Scrap, Gemstone) ya da hepsine birden bakılır. "Sack'lerden çek" butonu tüm adetleri profilindeki sack'lerden doldurur (profil ayarlarındaki kullanıcı adı ve API anahtarıyla; oyunda Inventory API açık olmalı), istersen elle de yazabilirsin. Her malzeme için ham ya da Enchanted satmak (Tungsten, Umber ve Hard Stone'da büyük miktarda gerçekçi olmadığı için bu seçenek yok; son forge'a yetmeyen kısım sende kalır), anahtara (Tungsten/Umber Key), Refined'a ya da Glacite Amalgamation'a forgelamak, Refined'dan Plate'e forgelamak, Hard Stone'u Concentrated Stone'a craftlamak gibi yollar ek maliyet, Bazaar vergisi, forge süresi ve slot-saat başına farkla karşılaştırılır. Refined Mineral, Glossy Gemstone ve Suspicious Scrap olduğu gibi satış değeriyle görünür. Tungsten/Umber altında Perfect Plate ve Skeleton Key hesabı, Gemstone bölümünde Perfect gemstone forge tarifleri, tier sıralaması ve "Elimdeki gemstone'lar" planı yer alır. En altta her malzeme için seçtiğin yolun (varsayılan en kârlısı) ve toplama katmak için işaretlediğin malzemelerin toplamı görünür.
- **Forge planı:** Boş forge slotlarına ne koyulacağını önerir (sadece "Önerilecek itemler"de tikli olanlardan; önce elindekiyle bir şey almadan yapılabilenler, olmazsa elindeki Glacite yettiği kadar Glacite Amalgamation; Glacite yetmezse slot boş kalır ve ne kadar eksik olduğu yazar). Slottaki item adına basınca forge'daki tüm tariflerden seçilir. Gerekenler listesi (sende / craftla / satın al) ve "Moda gönder" ile (oyun açıkken doğrudan, olmazsa "Mod için kopyala") oyundaki /kazanc forge listesine aktarma burada.
- **Vanguard corpse:** Skeleton Key ile Vanguard corpse açmak değer mi. Her dropun ağırlığı ve roll sayısı wiki'den ([Frozen Corpses](https://hypixelskyblock.minecraft.wiki/w/Frozen_Corpses)), fiyatı güncel kayıttan. Sahip olduğun crystal'ları (Crystal Locking), Gifts from the Departed, milestone, Resourceful ve RNG Meter'ı seçersin (hepsi, meter XP'si ve seçili dropla birlikte Mining Profit Calc modundan kendiliğinden gelir; elle de değiştirilebilir); hangi dropu seçmenin en iyi olduğu, garantiye kalan corpse ve maliyeti, beklenen kazanç, kârda kapama ihtimali ve drop drop katkı görünür. **Corpse kârlarım:** gerçekten açtığın corpse'ların loot'u, anahtarı ve kârı; türe (Lapis, Tungsten, Umber, Vanguard) ve döneme göre toplam, ne çıktığı ve tek tek liste. Moddan kendiliğinden gelir; eskiler SkyHanni'nin toplamlarından (tek tek değil, bugünkü fiyatla) ve Skyblocker'ın geçmişinden.
- **Geçmiş:** Mining Profit Calc modunun kayıtlı session'ları (`/kazanc gecmis`): ne kazanıldı, sack kontrolü, yöntem ve Fiesta filtresi. Moddan kendiliğinden gelir, siteden de değiştirilir (etiket, Fiesta, Düzelt, Sil, ayarlar). Oyun kapalıyken tarayıcıdaki kopya görünür, değişiklikler oyun açılınca moda geçer.
- **Güncel fiyatları çek:** En kârlı, NPC vs Bazaar, Craft mı al mı, Craftla mı sat mı ve Dwarven Metal Mining sekmelerindeki buton, fiyatları o an doğrudan Hypixel'den alır (istersen AH'ı da). Bu fiyatlar hiçbir yere kaydedilmez ve grafiklere işlenmez; sayfayı yenileyince 15 dakikalık kayda dönülür.
- **Detay:** Bir satıra tıklayınca malzeme dökümü, her malzemenin ve çıktının fiyat geçmişi grafiği, elle fiyat girme.
- **Profil ve ayarlar:** Kullanıcı adınla forge slot sayını ve Quick Forge seviyeni çeker; istersen bunları elle girersin.
- **Cihazlar arası eşitleme:** Ayarlar, Geçmiş ve corpse kayıtları bilgisayar, telefon ve tablette aynı olur. Veri private `skyblock-sync` repo'sunda durur; her cihaza, sadece o repo'ya erişen (Contents: Read and write) bir GitHub token'ı bir kez yapıştırılır. Aynı ayar iki cihazda değiştiyse sonra değişen kalır. Token ve Hypixel API anahtarı eşitlenmez, tarayıcıda kalır. Kod: `js/sync.js`.

## Hesap nasıl yapılıyor

| | Kaynak |
|---|---|
| Malzeme maliyeti | Seçime göre Bazaar anında alım (satış emirleri gerekli adet kadar taranır) ya da buy order (en yüksek alış emrinin 0.1 üstü). Bazaar'da yoksa AH lowest BIN. |
| Satış (Bazaar) | Seçime göre sell offer (en düşük satış emrinin 0.1 altı) ya da anında satış (en yüksek alış emri), eksi Bazaar vergisi (varsayılan %1.25, ayarlardan değişir). |
| Satış (AH) | Lowest BIN, eksi ilan ücreti (%1 / %2 / %2.5) ve 1M üstü için %1 tahsil vergisi. |
| Süre | Tarif süresi, Quick Forge indirimiyle (seviye başına %10 + %0.5, seviye 20'de %30). |
| Kâr / saat | Item başına kâr ÷ forge süresi (tek slot). Günlük kâr slot sayınla çarpılır. 10 dakikadan kısa süren forgelar saatlik sıralamada varsayılan olarak gizlenir, çünkü o hızda satacak alıcı bulunmaz. |

Forge slot sayısı HotM seviyesinden tahmin edilir (HotM 1–2: 2, HotM 3: 3, HotM 4: 4, HotM 5+: 5). Farklıysa ayarlardan elle gir.

## Nasıl çalışıyor

- `scripts/build-recipes.mjs` forge ve crafting table tariflerini [NotEnoughUpdates-REPO](https://github.com/NotEnoughUpdates/NotEnoughUpdates-REPO)'dan günde bir kez okur.
- `scripts/collect.mjs` Hypixel'in herkese açık Bazaar ve Auction House API'lerinden fiyatları alır.
- `.github/workflows/collect.yml` bunları **15 dakikada bir** çalıştırır ve sonuçları `data` dalına yazar (`recipes.json`, `crafts.json`, `latest.json`, `market.json`, `npc.json`, `history/<ITEM>.json`, son 30 gün). `market.json` tüm Bazaar ve AH itemlerinin anlık fiyatını tutar (geçmişi yok); `npc.json` NPC satış fiyatlarını Hypixel'in item listesinden günde bir kez alır. `data` dalı her seferinde tek bir commit olarak yeniden yazılır, böylece repo büyümez.
- Site (`index.html`, `js/app.js`, `css/style.css`) bu dosyaları okur. Sunucu gerekmez.

## Kurulum (bir kez)

1. **Fiyat toplayıcıyı başlat:** GitHub'da repo → **Actions** → "Collect prices" → **Run workflow**. Sonra her 15 dakikada bir kendiliğinden çalışır.
2. **Siteyi yayınla:** repo → **Settings** → **Pages** → Source: "Deploy from a branch", Branch: `main`, klasör `/ (root)` → **Save**. Site birkaç dakika sonra `https://mitocet.github.io/skyblock-forge-flip/` adresinde açılır.
3. **Profil:** Sitede "Profil ve ayarlar" sekmesine kullanıcı adını ve Hypixel API anahtarını gir, "Profili çek"e bas. Anahtar sadece tarayıcında saklanır ve sadece `api.hypixel.net`'e gönderilir. **Modla eşleştir** (oyunda bir kez `[Ver]`) ile anahtar aynı bilgisayardaki Mining-Profit-Calc moduyla iki yönde kendiliğinden eşitlenir (127.0.0.1, internete çıkmaz). Development Key 3 günde bir yenilenmeli. Site anahtarı girdiğin zamanı hatırlar: süresi dolmasına 12 saat kala, dolunca ya da Hypixel anahtarı reddedince sayfanın üstünde yenileme adımlarıyla bir uyarı gösterir.

Bilgisayarında açmak için `index.html` dosyasını tarayıcıda açman da yeterli; veriyi yine GitHub'daki `data` dalından okur.

## Notlar

- Fiyat geçmişi toplayıcının ilk çalıştığı andan itibaren birikir.
- GitHub zamanlanmış görevleri yoğun saatlerde birkaç dakika gecikebilir.
- Oyuncu adından UUID bulmak için playerdb.co (yedek: ashcon.app) kullanılır, çünkü Mojang API'si tarayıcıdan çağrılamıyor.
