# EVEREST ERP — Android APK va Windows Desktop ilovalari

Barcha platformalar (**Web**, **Telegram Mini App**, **Android APK**, **Windows Desktop**) bitta yagona serverga va bitta Django API ga ulanadi. Xodim ilovani ochganda hech qanday server manzilini so‘ramaydi — darhol **EVEREST ERP** kirish/ishchi oynasi ochiladi.

---

## 1. Yagona server manzilini belgilash

Barcha ilovalar uchun server manzili bitta faylda saqlanadi: `apps/server-config.json`

```json
{
  "serverUrl": "https://erp.everestmebel.uz",
  "startPath": "/erp/login",
  "appName": "EVEREST ERP",
  "appId": "uz.everestmebel.erp"
}
```

Saytingizni domenga (masalan `https://erp.everestmebel.uz`) joylaganingizdan keyin shu 1 qatorni o‘zgartirib build qilsangiz, barcha xodimlarga tayyor `.apk` va `.exe` chiqadi.

---

## 2. Windows Desktop (`.exe`) yig‘ish

Shu kompyuterning o‘zida (PowerShell):

```powershell
pnpm.cmd --dir apps/desktop install
$env:EVEREST_SERVER_URL="https://erp.everestmebel.uz"
pnpm.cmd --dir apps/desktop run build:win
```

Tayyor fayllar `apps/desktop/dist/` ichida chiqadi:
- `Everest-ERP-1.0.0-Setup.exe` — oddiy o‘rnatuvchi (Desktop'ga yorliq qo‘yadi)
- `Everest-ERP-1.0.0-Portable.exe` — o‘rnatishsiz, 1 bosishda ochiladigan fayl

**Qulayliklar:**
- `F11` — to‘liq ekran (kassa / POS rejimi)
- `F5` — sahifani yangilash
- `Ctrl+Shift+S` — faqat admin uchun server manzilini almashtirish (oddiy xodimga ko‘rinmaydi)
- 80mm chek va A4 hisob-faktura printerga to‘g‘ridan-to‘g‘ri chiqadi.

---

## 3. Android APK (Play Market'siz to‘g‘ridan-to‘g‘ri tarqatish)

### Eng oson yo‘l — GitHub Actions (kompyuterga Android Studio o‘rnatmasdan!)
1. GitHub repozitoriyangizga kiring: **Actions → Build Android APK & Windows Desktop**
2. **Run workflow** tugmasini bosing
3. `server_url` maydoniga serveringiz manzilini yozing (masalan `https://erp.everestmebel.uz`)
4. 3–4 daqiqada tayyor **`Everest-ERP.apk`** (va Windows `.exe`) chiqadi — yuklab olib Telegram/WhatsApp orqali xodimlarga tashlab berasiz!

### Lokal kompyuterda APK yig‘ish (Java 21 + Android SDK bo‘lsa)
```powershell
pnpm.cmd --dir apps/mobile install
$env:EVEREST_SERVER_URL="https://erp.everestmebel.uz"
pnpm.cmd --dir apps/mobile run cap:add
pnpm.cmd --dir apps/mobile run cap:assets
pnpm.cmd --dir apps/mobile run build:apk
```
Tayyor APK: `apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk`
