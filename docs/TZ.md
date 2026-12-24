# Everest: mebel ERP va onlayn do'kon. Texnik topshiriq 1.11

1.0 versiyaning (buyurtmachi TZ'si) tartibga solingan va to'ldirilgan varianti.
**[+]** belgisi: 1.0 da yo'q edi, ishlab chiqishda qo'shildi. Bu bandlarni buyurtmachi o'zgartirishi mumkin.

## 1. Maqsad

Bitta kompaniya, bitta domen, bitta PostgreSQL bazasi va to'rtta interfeys: onlayn do'kon, ERP, Telegram bot, Telegram Mini App. Barcha biznes qoidalari bitta Django API ichida.

| Manzil | Vazifasi |
|---|---|
| `/` | Onlayn do'kon |
| `/erp` | ERP paneli |
| `/tg` | Telegram Mini App: mijozga do'kon, xodimga ERP ochiladi |
| `/api/v1` | REST API |
| `/admin` | Django Admin (texnik) |

Texnologiyalar: Django, DRF, PostgreSQL, Celery, Redis, Next.js, TypeScript, Tailwind CSS, aiogram 3, Nginx, Docker Compose, Ubuntu 24.04 LTS. Testlar: Pytest, Playwright. Native mobil ilova yo'q. Valyuta: UZS.

## 2. Rollar va ruxsatlar

- **Super Admin**: hamma narsa.
- **Xodim**: faqat biriktirilgan filial va omborlar, faqat berilgan ruxsatlar doirasida.
- Ruxsatlar har doim serverda tekshiriladi.
- [+] Ruxsatlar kodda belgilangan katalogdan olinadi va har bir xodimga alohida beriladi. Yangi xodim standart to'plam bilan yaratiladi. Ikki rol yetarli bo'lgani uchun alohida `roles` jadvallari ochilmaydi.
- [+] Tannarx va foyda faqat `cost.view` ruxsati bilan API javobiga qo'shiladi.
- [+] Xodim o'chirilmaydi, bloklanadi (tarix saqlanishi uchun). Bloklash barcha seanslarni darhol yopadi.
- [+] Oxirgi faol Super Admin bloklanmaydi va roli pasaytirilmaydi.

## 3. Filial va ombor

- **Filial**: savdo yoki boshqaruv birligi (markaziy yoki do'kon): nomi, kodi, manzili, telefoni, mas'ul xodimi, holati.
- **Ombor**: qoldiq saqlanadigan joy, doim bitta filialga tegishli.
- [+] Filial yaratilganda asosiy ombori avtomatik ochiladi; qo'shimcha omborlar keyin qo'shiladi.
- [+] Qoldiq faqat ombor kesimida saqlanadi, filial qoldig'i omborlar yig'indisidir. Shunda bitta son ikki joyda yozilmaydi.

## 4. Mahsulotlar

Maydonlar: SKU, shtrix-kod, nomi, kategoriya (ichma-ich), brend, model, tavsif, rasmlar, o'lchamlar, rang, material, minimal qoldiq, holati (aktiv yoki arxiv).

- [+] Rang, material yoki o'lcham farqi **variant** hisoblanadi. SKU, shtrix-kod, narx va qoldiq variantga tegishli. Oddiy mahsulotda bitta variant bo'ladi.
- Sotuv narxi filial kesimida, Super Admin belgilaydi. [+] Filial narxi bo'lmasa umumiy narx ishlaydi; onlayn do'kon narxi alohida.
- Narx o'zgarishi tarixi saqlanadi.
- Boshlang'ich kategoriyalar: ofis, rahbar, kompyuter va konferensiya stollari; ofis kreslolari; mehmon stullari; ofis shkaflari; hujjat javonlari; resepshn, yumshoq va uy mebellari; boshqa.
- Qidiruv: nom, SKU, shtrix-kod, kategoriya, brend, model, rang, filial, buyurtma raqami. [+] Imlo xatosiga chidamli (`pg_trgm`), lotin va kirill yozuvini hisobga oladi.

## 5. Ombor hisobi

- Har bir harakat `stock_movements` ga yoziladi va o'zgartirilmaydi.
- Uch son yuritiladi: **qo'lda bor**, **rezerv**, **sotish mumkin** (qo'lda bor minus rezerv). Manfiy qoldiqni baza cheklovi ham taqiqlaydi.
- Tannarx partiyalar bo'yicha, FIFO.
- **Kirim**: yetkazib beruvchi, mahsulotlar, miqdor, birlik narxi, qo'shimcha xarajatlar, ilovalar. [+] Transport kabi qo'shimcha xarajat qatorlarga qiymatiga mutanosib taqsimlanib tannarxga kiradi. Tasdiqlangan hujjat tahrirlanmaydi, faqat storno qilinadi.
- [+] **Chiqim** (sotuvsiz): shikastlangan, yo'qolgan, namuna. Sabab majburiy, qiymati zararga yoziladi.
- [+] **Inventarizatsiya**: haqiqiy son kiritiladi, farq harakatlar tarixiga yoziladi. Xodim sanaydi, farqni Super Admin tasdiqlaydi. Sanash davomida qoldiq o'zgarsa, tizim o'sha qatorni qayta sanashni so'raydi.
- [+] Ortiqcha chiqqan mahsulot oxirgi ma'lum tannarxda kirim qilinadi. Tannarxi noma'lum bo'lsa, avval kirim hujjati talab qilinadi.
- [+] Kirimni `stock.receive` ruxsati bor xodim tayyorlaydi, narx kiritish va tasdiqlash uchun `cost.view` ham kerak.
- [+] **Storno** faqat Super Adminda, sabab majburiy. Kirim partiyasidan bittasi ishlatilgan bo'lsa ham storno rad etiladi.
- [+] Mahsuloti bor ombor yoki filialni yopib bo'lmaydi.
- [+] Kirim hujjati fayllari ochiq havola bilan emas, faqat `cost.view` ruxsati orqali beriladi.

## 6. Ko'chirish

`Draft → Pending → Approved → Preparing → In Transit → Received`, shuningdek `Rejected`, `Cancelled`.

- [+] Approved: jo'natuvchi omborda rezerv. In Transit: qoldiqdan chiqadi, "yo'lda" hisoblanadi. Received: qabul qiluvchiga qo'shiladi.
- [+] FIFO partiyalari tannarxi bilan birga ko'chadi, shuning uchun foyda o'zgarmaydi.
- [+] Kam kelgan mahsulot "farq" sifatida qayd etiladi, Super Admin qaror qiladi: zarar yoki qaytarish.
- [+] In Transit holatidan keyin bekor qilib bo'lmaydi, faqat teskari ko'chirish.
- [+] `transfer.request` ruxsati bor xodim ko'chirish yaratadi (omborlardan biri o'ziniki bo'lishi shart), o'z omboridan jo'natadi va o'z omboriga qabul qiladi.
- [+] Jo'natuvchi ombordagi `transfer.approve` ruxsati bor xodim yoki Super Admin tasdiqlaydi. Xodim o'z so'rovini o'zi tasdiqlay olmaydi.
- [+] Qisman tasdiqlash mumkin. Rad etishda sabab majburiy. Muallif so'rovni tasdiqlangunga qadar bekor qila oladi, keyin jo'natuvchi ombordagi tasdiqlovchi yoki Super Admin.
- [+] Qabul qiluvchi har bir mahsulotning kelgan sonini kiritadi. Ortiqcha kelgani Super Admin qarorigacha qoldiqqa qo'shilmaydi.
- [+] Yakunlanmagan yoki farqi hal qilinmagan ko'chirishi bor ombor va filial yopilmaydi.

## 7. Sotuv va moliya

- To'lov: naqd, karta, o'tkazma, aralash, keyinroq (qarz). [+] Qarzga sotuvda xaridor va muddat majburiy.
- [+] Chegirma: xodimga foizli limit beriladi, undan ortig'ini Super Admin tasdiqlaydi. Tasdiqlanguncha qoldiq ham, kassa ham o'zgarmaydi.
- [+] Narx doim serverdan olinadi (filial narxi bo'lsa o'sha). Sotuvchi ko'rgan summa bilan mos kelmasa, sotuv o'tmaydi.
- Tannarx va sotuv narxi sotuv paytida snapshot qilinadi.
- [+] Qaytarish alohida hujjat: mahsulot omborga asl tannarxi bilan qaytadi, foyda kamayadi. Avval xaridorning qarzi kamayadi, faqat ortig'i kassadan qaytariladi. Mahsulot sotilgan omborga qaytadi. Yakunlangan sotuvni bekor qilish o'rniga to'liq qaytarish qilinadi.
- Yalpi foyda = tushum minus sotilgan mahsulot tannarxi. Sof foyda = yalpi foyda minus xarajatlar.
- [+] Sof foydaga ombor natijasi (chiqim, inventarizatsiya farqi, yo'lda yo'qolgan mahsulot) va kassa farqi ham kiradi. Yo'ldagi yo'qotish jo'natgan filialga yoziladi.
- [+] Sof foyda filial va davr bo'yicha hisoblanadi. Bitta sotuvdagi sof foyda taxminiy ko'rsatkich: davr xarajatlari tushumga mutanosib taqsimlanadi.
- [+] Kassa: har filialda naqd, karta va bank hisoblari; kun oxirida kassa yopiladi va farq yoziladi (sababi majburiy). Hisob qoldig'i manfiy bo'lmaydi. Kassaga kiritilgan yoki olingan pul foydaga ta'sir qilmaydi.
- [+] To'lov, xarajat va yetkazib beruvchi to'lovini faqat Super Admin storno qiladi. Xaridorsiz sotuvning to'lovi storno qilinmaydi.
- [+] Hisob faqat so'mda. Dollar kerak bo'lsa, alohida ish.
- Moliyaviy yozuv o'chirilmaydi, storno bilan tuzatiladi. Pul `Decimal`. Ichki ko'chirish sotuv emas.
- Xarajatlar: ijara, ish haqi, transport, yetkazib berish, kommunal, reklama, ta'mirlash, boshqa.

## 8. Xaridor va yetkazib beruvchi

Aloqa ma'lumotlari, operatsiyalar tarixi, to'lovlar va qarz. [+] Xaridor telefon raqami bo'yicha yagona: onlayn buyurtma va do'kondagi sotuv bitta tarixga tushadi. Xodim xaridorning faqat o'z filiallaridagi qarzini ko'radi.

[+] Yetkazib beruvchiga qarz = tasdiqlangan kirimlar summasi (transporti bilan) minus to'lovlar. Kirimdagi transport tannarxga kiradi, shuning uchun u xarajat sifatida qayta kiritilmaydi.

## 9. Onlayn do'kon

Sahifalar: bosh sahifa, katalog, kategoriya, mahsulot, qidiruv, savatcha, rasmiylashtirish, buyurtmani kuzatish, biz haqimizda, aloqa, yetkazib berish va qaytarish.

- Ro'yxatdan o'tish shart emas. [+] Kuzatish buyurtma raqami va telefon orqali.
- Holatlar: `New → Confirmed → Processing → Ready → Delivering → Delivered → Completed`, `Cancelled`, `Returned`.
- Confirmed: rezerv. Cancelled: rezerv bo'shaydi. [+] Completed: buyurtmadan sotuv yozuvi avtomatik ochiladi, tushum shu paytda tan olinadi.
- [+] Bitta buyurtma bitta ombordan bajariladi. Yetmagan mahsulot avval ko'chirish bilan yig'iladi.
- [+] Qoldiq mijozga son bilan emas, "Mavjud", "Kam qoldi", "Buyurtma asosida" ko'rinishida beriladi.
- [+] SEO: server render, sitemap, Open Graph, mahsulot uchun strukturalangan ma'lumot.
- [+] Onlayn narx bo'sh bo'lsa umumiy narx ishlaydi. Har mahsulotda "Onlayn do'konda ko'rinadi" belgisi bor, narxi 0 bo'lgani ko'rinmaydi.
- [+] Narx buyurtma paytida qotiriladi. Mijoz ko'rgan summa serverdagidan farq qilsa, buyurtma o'tmaydi va yangi summa ko'rsatiladi.
- [+] Olish usuli: yetkazib berish yoki do'kondan olib ketish. Olib ketishda buyurtma o'sha filial omboridan bajariladi.
- [+] Yangi buyurtmani `order.view` ruxsati bor barcha xodimlar ko'radi (olib ketishnikini faqat o'sha filial). Tasdiqlangach, faqat ombori biriktirilgan filial xodimlari ko'radi.
- [+] Buyurtma tarkibi va olish usuli faqat "Yangi" holatida o'zgaradi. Yetkazish va yig'ish summasi yakunlangunga qadar o'zgarishi mumkin, u tushumga kiradi va mahsulot qaytsa ham qaytmaydi.
- [+] Yakunlashda to'lov (yoki ruxsat bo'lsa qarz) kiritiladi va sotuv yoziladi. Topshirilgan, lekin puli olinmagan buyurtma "Qaytarildi" qilinsa, rezerv bo'shaydi. Yakunlangani sotuv orqali qaytariladi; to'liq qaytsa buyurtma ham "Qaytarildi" bo'ladi.
- [+] Himoya: bitta telefondan ko'pi bilan 5 ta kutilayotgan buyurtma, bitta IP dan soatiga 60 ta urinish. Kuzatish sahifasi manzil, ichki izoh va xodim ismini ko'rsatmaydi.
- [+] Aloqa, "Biz haqimizda", yetkazish va qaytarish matnlarini Super Admin ERP'dagi "Do'kon sozlamalari"dan o'zgartiradi.
- To'lov: qabul qilganda. Payme va Click uchun provayder interfeysi tayyor turadi.

## 10. Telegram

- Bot: sotuv, buyurtma, kirim, chiqim, so'rov, tasdiqlash, kunlik hisobot va kam qoldiq xabarlari. Har birida ERP havolasi.
- [+] Bog'lash: ERP bir martalik havola beradi (10 daqiqa), xodim uni bosib hisobini ulaydi. Parol almashsa, hisob bloklansa yoki Telegram uzilsa, bog'lanish ham, seanslar ham bekor bo'ladi.
- [+] Kim nima oladi: har kim faqat o'zi ko'ra oladigan hujjat haqida xabar oladi, kerakmas turini profilda o'chiradi. O'zi bajargan amal haqida xabar kelmaydi. Sotuv, kirim, chiqim va kunlik hisobot uchun `report.view` kerak, foyda qatori faqat `cost.view` bilan.
- [+] Kunlik hisobot 20:00 da, kam qoldiq 9:00 da. Telegram ishlamay qolsa sotuv to'xtamaydi, xabar keyin qayta yuboriladi.

### 10.1. Mini App: bitta ilova, ikki rejim

| Kim ochdi | Nima ko'radi |
|---|---|
| Mijoz (kanal yoki bot orqali) | Onlayn do'kon |
| ERP hisobiga bog'langan xodim yoki Super Admin | ERP, ruxsatlari doirasida. [+] Do'kon ko'rinishiga ham o'ta oladi |

- `initData` HMAC orqali serverda tekshiriladi, [+] muddati ham (ERP'ga kirish uchun 1 soat, do'kon uchun 24 soat). Rejimni server Telegram ID bo'yicha aniqlaydi. Bog'lanmagan yoki bloklangan hisob faqat do'konni ko'radi, ERP API unga yopiq.
- ERP rejimi ERP bilan, do'kon rejimi sayt bilan bir xil API'dan foydalanadi: narx, qoldiq va buyurtmalar bitta.

### 10.2. Do'kon rejimi

- Katalog, qidiruv, mahsulot sahifasi, savatcha, rasmiylashtirish, "Buyurtmalarim".
- [+] Ism Telegram'dan olinadi, telefon raqami mijozning roziligi bilan bitta tugma orqali yuboriladi. Alohida ro'yxatdan o'tish yo'q.
- Buyurtma ERP'ga saytdagi kabi tushadi, [+] manbasi "Telegram" deb belgilanadi. Buyurtmalar ro'yxatida manba bo'yicha filtr bor, hisobotda sayt va Telegram tushumi alohida ko'rinadi.
- [+] Mijoz ruxsat bersa, buyurtma holati o'zgarganda bot unga xabar yuboradi.
- To'lov saytdagi kabi mahsulotni olganda.

### 10.3. Kanalga ulash

- Kanaldagi postga "Do'konni ochish" tugmasi qo'yiladi va post qadab qo'yiladi. Tugma Mini App'ning to'g'ridan-to'g'ri havolasi (`t.me/<bot>/<ilova>`), chunki Telegram kanal postlarida `web_app` turidagi tugmani qo'llamaydi.
- [+] Har mahsulotning o'z havolasi bor (`?startapp=...`): bosilganda aynan shu mahsulot ochiladi.
- [+] Super Admin ERP'dan mahsulotni kanalga joylay oladi: rasm, nom, narx va "Buyurtma berish" tugmasi. Buning uchun bot kanalda administrator bo'lishi kerak.

## 11. Xavfsizlik

- [+] Access token 10 daqiqa va faqat xotirada; refresh token `httpOnly`, `SameSite=Strict` cookie, har yangilanishda almashadi.
- [+] Parol o'zgarsa yoki hisob bloklansa barcha refresh tokenlar bekor bo'ladi.
- Kirishga urinishlar cheklangan, muhim amallar audit logda (kim, qachon, nima, eski va yangi qiymat). Audit yozuvi o'zgartirilmaydi.
- Takroriy sotuv va buyurtmaga qarshi `Idempotency-Key`. HTTPS, CSRF, XSS himoyasi. Super Admin uchun 2FA.
- [+] 2FA telefondagi ilova kodi (TOTP) bilan ishlaydi. Super Admin uni yoqmaguncha ERP ma'lumotlari ochilmaydi, xodimlar uchun ixtiyoriy. Kod bir marta ishlaydi, 5 ta xatodan keyin 15 daqiqa kutiladi, 10 ta zaxira kod beriladi. Django Admin va Telegram orqali kirish ham kodni chetlab o'tmaydi.
- [+] Har kecha zaxira nusxa olinadi va tiklab tekshiriladi. Tizim holati ERP'da, Telegram'da va tashqi kuzatuvchi uchun ochiq manzilda ko'rinadi.
- [+] Yuklama mo'ljali: 100 ming sotuv va 6 ming mahsulotda odatiy sahifa so'rovi 1 soniyadan oshmaydi.

## 12. Dizayn

Premium Modern Glass: grafit, yumshoq och kulrang, bordo accent; nozik blur va chegaralar. Til: o'zbek (lotin). Barcha interfeyslar bitta dizayn tokenlaridan foydalanadi va mobil ekranga moslashadi.

- [+] 1.10 dan bordo asosiy rang: yon panel va pastki qism to'q bordo, asosiy tugma bordo, muhim chaqiriq oltin rangda. Bo'limlar yashil, oltin va ko'k bilan ajratiladi, grafik ranglari rang ko'rligi uchun tekshirilgan. Sarlavhalar Geologica, matn Manrope.
- [+] 1.11 dan EVEREST MEBEL dizayni bordo o'rnini egalladi: qizil #E51D2A, neytral fon, Light va Dark, almashtirish tugmasi do'kon va ERP'da, Mini App Telegram mavzusiga ergashadi. Tokenlar va komponentlar: docs/DIZAYN.md va `/dizayn`.
- [+] 1.11 dan do'konda: sevimlilar (brauzerda), takliflar chiqadigan qidiruv, Aksiyalar sahifasi. Chegirma onlayn narx do'kondagidan past bo'lganda ko'rinadi, mashhurlar haqiqiy sotuv soni bo'yicha.
- [+] Telefonda (do'kon, ERP va Mini App) asosiy bo'limlar pastki menyuda turadi. Mini App tepasi ham ilova rangida.

## 13. Hisobotlar

Sotuv, kirim, chiqim, qoldiq, foyda, xarajat, filiallar, xodimlar, onlayn do'kon, qarzdorlik. Excel, PDF, CSV. Davrlar: bugun, kecha, 7 kun, 30 kun, joriy va o'tgan oy, yil, maxsus.

- [+] Hisobotlar `report.view` ruxsati bilan ochiladi va faqat xodimning o'z filiallarini ko'rsatadi. Tannarx va foyda `cost.view`, yetkazib beruvchilarga qarz `supplier.pay` ruxsatini ham talab qiladi. Eksport ham shu qoidaga bo'ysunadi va auditga yoziladi.
- [+] Tushum sotuv yakunlangan kuni, qaytarish qaytarilgan kuni hisoblanadi. Sotuv, mahsulot, filial, xodim va foyda hisobotlarining jami bir xil.
- [+] Boshqaruv paneli tanlangan davrni undan oldingi teng davr bilan solishtiradi. 92 kundan uzun davr oylar bo'yicha ko'rsatiladi.
- [+] Qo'shimcha hisobotlar: xaridorlar, xodimlar ishi, ombor aylanmasi, ko'chirish, kassa harakati (`cash.manage` bilan). Hisobotlar to'rt guruhda: savdo, do'kon va xodimlar, ombor, moliya.
- [+] Har bir bo'lim sahifasida oxirgi 30 kunlik qisqa hisobot va to'liq hisobotga havola bor.
- [+] Bitta hisobotda ko'pi bilan 20 000 qator, PDF'da 2 000 qator. Oshsa, tizim davrni qisqartirishni yoki Excel'ni taklif qiladi.

### Kuzatuv [+]

- `/erp/activity` sahifasi har 20 soniyada yangilanadi: do'konlarning bugungi va haftalik tushumi, ochiq buyurtmalar, kam qolgan mahsulotlar, xodimlar (onlayn yoki oxirgi faolligi, bugungi savdosi), so'nggi voqealar lentasi.
- Xodim o'z filialini ko'radi. `activity.view_all` ruxsati bilan do'kon va xodimlar bir-birini ko'radi. Bu ruxsatni Super Admin xodim sahifasida beradi, standart to'plamda yo'q.
- Boshqa filial voqeasi ko'rinadi, lekin hujjati ochilmaydi. Tannarx, foyda va kassa qoldig'i kuzatuvda hech kimga ko'rsatilmaydi.
- Oxirgi 5 daqiqada tizimdan foydalangan xodim "onlayn" hisoblanadi.

## 14. Majburiy biznes testlari

1. 5 ta bor, 6 ta sotib bo'lmaydi.
2. Bitta mahsulot ikki marta sotilmaydi (parallel so'rovlar bilan).
3. Tasdiqlanmagan ko'chirish qoldiqni o'zgartirmaydi.
4. Bekor qilingan buyurtma rezervi qaytadi.
5. Ichki ko'chirish foydani oshirmaydi.
6. Qaytarilgan mahsulot tegishli omborga tushadi.
7. Aralash to'lov to'g'ri hisoblanadi.
8. Xodim boshqa filialning maxfiy ma'lumotini ko'rmaydi.
9. Mini App'ni kanaldan ochgan mijoz ERP ma'lumotlariga kira olmaydi; soxta yoki eskirgan `initData` rad etiladi.

## 15. Bosqichlar

1. Poydevor: loyiha, autentifikatsiya, rollar, filial va omborlar ro'yxati, audit, dizayn tizimi, Docker **(tayyor, Docker sinalmagan)**
2. Mahsulotlar va ombor: katalog, kirim, chiqim, FIFO, inventarizatsiya **(tayyor)**
3. Filiallar: ko'chirish, so'rovlar, tasdiqlash **(tayyor)**
4. Sotuv va moliya: sotuv, qaytarish, kassa, xarajat, qarz, foyda **(tayyor)**
5. Onlayn do'kon **(tayyor)**
6. Telegram bot, Mini App (do'kon va ERP rejimlari), kanalga ulash **(tayyor, haqiqiy bot va kanal bilan sinalmagan: token yo'q)**
7. Hisobot va tahlil: dashboard, eksport **(tayyor)**
8. Production: 2FA, yuklama, zaxira nusxa, monitoring, joylashtirish **(kod tayyor, haqiqiy serverda va Docker'da sinalmagan)**

Har bosqich testlardan o'tmaguncha keyingisi boshlanmaydi.

## 16. Buyurtmachidan kutilayotgan ma'lumotlar

| Savol | Qachongacha | Hozirgi taxmin |
|---|---|---|
| Kompaniya nomi, logotipi, domeni | Ishga tushirishdan oldin | "Everest" (papka nomidan) |
| Filiallar soni va nomlari | 3-bosqich | Paneldan kiritiladi |
| Eski mahsulotlar ro'yxati (Excel) bormi | Ishga tushirishdan oldin | Yo'q, qo'lda kiritiladi |
| Narx yetkazib beruvchidan dollarda keladimi | Haqiqiy kirimlar boshlanishidan oldin | Faqat so'm |
| Yetkazib berish va yig'ish pullikmi | Ishga tushirishdan oldin | Buyurtmaga qo'lda summa kiritiladi |
| Telegram bot tokeni va kanal manzili (token faqat `.env` fayliga yoziladi) | 6-bosqich | Hali yo'q |
| Do'kon rus tilida ham kerakmi | Ishga tushirishdan oldin | Faqat o'zbek |
| Do'kon telefoni, manzili, ish vaqti, yetkazish va qaytarish shartlari | Ishga tushirishdan oldin | Bo'sh, saytda umumiy matn chiqadi |
