const P: Record<string, string> = {
  dashboard: "M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z",
  orders: "M7 4V2h10v2h4v18H3V4h4zm2 0h6V4H9zM6 9v2h12V9H6zm0 4v2h12v-2H6zm0 4v2h8v-2H6z",
  products: "M21 8l-9-5-9 5v8l9 5 9-5V8zm-9-2.7L17.5 8 12 10.7 6.5 8 12 5.3zM5 9.7l6 3v6.6l-6-3.3V9.7zm8 9.6v-6.6l6-3v6.3l-6 3.3z",
  sellers: "M12 12a4 4 0 100-8 4 4 0 000 8zm0 2c-3.3 0-8 1.7-8 5v2h16v-2c0-3.3-4.7-5-8-5z",
  settings: "M19.4 13a7.7 7.7 0 000-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 00-1.7-1L15 3.3h-4l-.4 2.6a7.4 7.4 0 00-1.7 1l-2.5-1-2 3.5L6.6 11a7.7 7.7 0 000 2l-2.1 1.6 2 3.5 2.5-1c.5.4 1.1.7 1.7 1l.4 2.6h4l.4-2.6c.6-.3 1.2-.6 1.7-1l2.5 1 2-3.5L19.4 13zM13 15.5a3.5 3.5 0 110-7 3.5 3.5 0 010 7z",
  flag: "M5 3v18h2v-7h6l1 2h6V5h-6l-1-2H5z",
  log: "M4 4h16v2H4V4zm0 4h16v2H4V8zm0 4h10v2H4v-2zm0 4h16v2H4v-2z",
  site: "M12 2a10 10 0 100 20 10 10 0 000-20zm6.9 6h-3a15.6 15.6 0 00-1.4-3.6A8 8 0 0118.9 8zM12 4c.8 1.2 1.5 2.5 1.9 4h-3.8c.4-1.5 1.1-2.8 1.9-4zM4.3 14a8.2 8.2 0 010-4h3.4a16.5 16.5 0 000 4H4.3zm.8 2h3a15.6 15.6 0 001.4 3.6A8 8 0 015.1 16zm3-8h-3a8 8 0 014.4-3.6A15.6 15.6 0 008.1 8zM12 20c-.8-1.2-1.5-2.5-1.9-4h3.8c-.4 1.5-1.1 2.8-1.9 4zm2.3-6H9.7a14.7 14.7 0 010-4h4.6a14.7 14.7 0 010 4zm.2 5.6A15.6 15.6 0 0015.9 16h3a8 8 0 01-4.4 3.6zM16.3 14a16.5 16.5 0 000-4h3.4a8.2 8.2 0 010 4h-3.4z",
  menu: "M3 6h18v2H3V6zm0 5h18v2H3v-2zm0 5h18v2H3v-2z",
  plus: "M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z",
  fold: "M15.4 7.4L14 6l-6 6 6 6 1.4-1.4L10.8 12z",
  chevron: "M7.4 8.6L12 13.2l4.6-4.6L18 10l-6 6-6-6z",
};
export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return <svg className="adm-icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={P[name] ?? P.dashboard} fill="currentColor" /></svg>;
}
