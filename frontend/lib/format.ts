const dateTime = new Intl.DateTimeFormat("ru-RU", {
  timeZone: "Asia/Tashkent",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export const formatDateTime = (value: string) => dateTime.format(new Date(value));
const money = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });

export const formatMoney = (value: string | number) => `${money.format(Number(value))} so'm`;
export const formatNumber = (value: number) => money.format(value);
export const formatDate = (value: string) => value.split("-").reverse().join(".");
/** Tiyingacha yaxlitlash: kasr hisobidagi mayda xato summaga o'tmasin. */
export const cents = (value: number) => Math.round(value * 100) / 100;
export const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Tashkent" });
export const company = process.env.NEXT_PUBLIC_COMPANY_NAME ?? "Everest";
