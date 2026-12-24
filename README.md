# Everest: mebel ERP va onlayn do'kon

Texnik topshiriq: [docs/TZ.md](docs/TZ.md). API sxemasi: [docs/openapi.yaml](docs/openapi.yaml). Dizayn tizimi: [docs/DIZAYN.md](docs/DIZAYN.md), jonli ko'rinishi `/dizayn` sahifasida.

## Lokal ishga tushirish

Kerak: Node.js 22+, pnpm, Python 3.13. Docker shart emas.

Birinchi marta (PowerShell):

```powershell
npm install
python -m venv backend/.venv
backend/.venv/Scripts/pip install -r backend/requirements-dev.txt
Copy-Item backend/.env.example backend/.env
pnpm --dir frontend install
```

Keyin uchta alohida terminalda:

```powershell
npm run db
```
```powershell
backend/.venv/Scripts/python backend/manage.py runserver 8010
```
```powershell
pnpm --dir frontend dev
```

Bazani tayyorlash (baza ishlab turganda, birinchi marta):

```powershell
backend/.venv/Scripts/python backend/manage.py migrate
backend/.venv/Scripts/python backend/manage.py seed_dev
```

`seed_dev` sinov hisoblarini ochadi: `direktor` (Super Admin), `omborchi` va `sotuvchi` (xodimlar). Paroli `backend/.env` dagi `DEV_SEED_PASSWORD`.

- Do'kon: http://localhost:3000
- ERP: http://localhost:3000/erp
- API hujjati: http://localhost:8010/api/docs/
- Django Admin: http://localhost:8010/admin/

Testlar: `backend` papkasida `.venv/Scripts/python -m pytest`.
Testlar 4 ta parallel jarayonda ishlaydi, `npm run db` yoqilgan bo'lishi kerak.

### Namuna ma'lumotlar

`seed_dev` dan keyin bir marta ishga tushiriladi (taxminan 1 daqiqa):

```powershell
backend/.venv/Scripts/python backend/manage.py seed_demo
```

14 ta rasmli mahsulot, 4 xodim (`madina`, `jasur`, `dilnoza`, `sardor`, paroli o'sha `DEV_SEED_PASSWORD`), 60 kunlik sotuv, kirim, chiqim, ko'chirish va buyurtmalar yaratadi. Faqat `DEBUG=true` da ishlaydi va Telegram bot ulangan bo'lsa to'xtaydi. Haqiqiy bazada ishlatilmaydi.

Rasmlar `scripts/render/furniture.py` da chizilgan 3D modellar (Blender 5.2, `bpy` moduli). Haqiqiy mahsulot fotosuratlari tayyor bo'lgach, ERP'dagi mahsulot sahifasidan almashtiriladi.

## Telegram

Bot, Mini App va kanal `.env` dagi to'rtta qiymat bilan yoqiladi (lokalda `backend/.env`, serverda ildizdagi `.env`). Ular bo'sh bo'lsa, qolgan tizim odatdagidek ishlaydi. Mini App faqat HTTPS domenda ochiladi.

1. Telegram'da [@BotFather](https://t.me/BotFather) ga `/newbot` yozing. Token `TELEGRAM_BOT_TOKEN` ga, bot nomi (`@` siz) `TELEGRAM_BOT_USERNAME` ga yoziladi. **Tokenni hech kimga yubormang.** U tarqalib ketsa, `/revoke` bilan yangisini oling.
2. BotFather'da `/newapp`: botni tanlang, manzil `https://DOMEN/tg`, qisqa nom masalan `dokon`. Shu nom `TELEGRAM_APP_NAME` ga yoziladi.
3. Kanalda botni administrator qiling: post joylash va xabarlarni tahrirlash (qadash uchun) huquqlari bilan. `TELEGRAM_CHANNEL=@kanal_nomi`.
4. Serverni qayta yoqib, botni saytga ulang:

```bash
docker compose up -d
docker compose exec backend python manage.py telegram_setup
```

5. ERP'da: Do'kon sozlamalari > Telegram bot va kanal bo'limida holat yashil bo'lsa, "Do'konni ochish" postini joylang.
6. Har bir xodim Profil > "Telegram'ni ulash" orqali o'z hisobini ulaydi.

Lokal sinov uchun alohida sinov boti oching va `backend/.venv/Scripts/python backend/manage.py telegram_poll` ni ishga tushiring: xabarlar ishlaydi, Mini App esa HTTPS'siz ochilmaydi.

## Production

Kerak: Docker o'rnatilgan Linux server (kamida 2 yadro, 4 GB xotira, 40 GB disk), domen va uning A yozuvi shu server IP manziliga qaratilgan. 80 va 443 portlar ochiq, qolganlari yopiq bo'lsin.

### Birinchi o'rnatish

1. Kodni serverga oling (`git clone`), `.env.example` dan `.env` yarating va to'ldiring. Kalit va parollarni `.env.example` dagi `openssl` buyruqlari bilan yarating. Himoyalang: `chmod 600 .env`.
2. HTTPS sertifikatini oling (keyin o'zi yangilanadi):

```bash
docker compose run --rm -p 80:80 --entrypoint certbot certbot certonly --standalone -d DOMEN -m POCHTA --agree-tos
```

3. Ishga tushiring va birinchi Super Admin'ni yarating:

```bash
bash deploy/deploy.sh
docker compose exec backend python manage.py createsuperuser
```

4. `https://DOMEN/erp` ga kiring. Super Admin birinchi kirishda ikki bosqichli kirishni yoqadi. Zaxira kodlarni qog'ozga yozib qo'ying.
5. Birinchi zaxira nusxani oling: `docker compose exec backup bash /scripts/backup.sh once`

### Yangi versiya

```bash
bash deploy/deploy.sh
```

Skript kodni oladi, yig'adi, bazadan nusxa oladi, yangilaydi va backend javob berishini kutadi. Ishga tushmasa, oldingi versiyaga qaytish buyrug'ini chiqaradi. Yangi versiya bazani ham o'zgartirgan bo'lsa, uni nusxadan tiklash kerak bo'lishi mumkin.

### Avtomatik joylash

GitHub'da `production` muhitida sozlansa, `main` ga tushgan va barcha tekshiruvdan o'tgan kod o'zi joylanadi:

- Variables: `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_PATH` (serverdagi papka). `DEPLOY_HOST` ni repozitoriy darajasida kiriting: usiz bu qadam o'tkazib yuboriladi.
- Secrets: `DEPLOY_SSH_KEY` (faqat shu ish uchun yaratilgan kalit), `DEPLOY_KNOWN_HOSTS` (`ssh-keyscan DOMEN` natijasi).

### Zaxira nusxa

Har kecha 02:30 da baza va yuklangan fayllar `BACKUP_DIR` ga saqlanadi. Har bir nusxa alohida bazaga tiklab tekshiriladi. Oxirgi 14 kunniki va har oyning birinchisi (12 oy) turadi.

**Nusxa serverning o'zida turadi, server yo'qolsa u ham yo'qoladi.** Shuning uchun boshqa kompyuterda har kuni shu buyruqni ishlatib turing (nusxalarda mijozlar ma'lumoti bor, u kompyuter ham himoyalangan bo'lsin):

```bash
rsync -a root@DOMEN:/var/backups/everest/ ./everest-nusxalar/
```

Tiklash. Nomsiz ishga tushirilsa, mavjud nusxalarni ko'rsatadi:

```bash
bash deploy/restore.sh
bash deploy/restore.sh everest-20270115-023000.dump --files
```

### Monitoring

- ERP'da "Tizim holati": baza, Redis, rejali vazifalar, disk, zaxira nusxa, server xatolari, Telegram.
- Holat yomonlashsa yoki tuzalsa, Telegram ulangan Super Admin'ga xabar boradi.
- Server butunlay o'chsa, u o'zi xabar bera olmaydi. UptimeRobot kabi tashqi xizmatga `https://DOMEN/api/health/ready/` manzilini qo'shing: hammasi joyida bo'lsa 200, muammo bo'lsa 503 qaytaradi.
- Jurnallar: `docker compose logs -f backend`. Bir soniyadan uzoq SQL so'rovlar: `docker compose logs postgres`.

### Telefon va zaxira kodlar yo'qolsa

Xodimnikini Super Admin "Xodimlar" sahifasida bekor qiladi. Super Admin'niki serverda:

```bash
docker compose exec backend python manage.py reset_2fa LOGIN
```
