// تولیدشده از shared/catalog.js بستهٔ طراحی — دادهٔ نمونه
export type KitProduct = { id: string; title: string; category: string; seller: string; price: string; image: string; ready: boolean; material: string; width: number; height: number; depth: number; color: string; stock: number; categoryName: string; style: string; sku: string; gallery: string[] };
export type KitSeller = { id: string; name: string; city: string; deposit: boolean; rate: number; shipping: string; initial: string; own?: boolean; commission_bp?: number; status?: string; subscription?: string };
export type KitArticle = { id: string; title: string; category: string; categoryName: string; image: string; excerpt: string; minutes: number };
export const kitProducts: KitProduct[] = [
 {
  "id": "sofa-nava",
  "title": "مبل سه‌نفره نوا",
  "category": "sofa",
  "seller": "arman",
  "price": "489000000",
  "image": "cream-sofa",
  "ready": false,
  "material": "چوب گردو و پارچه بوکله",
  "width": 220,
  "height": 78,
  "depth": 92,
  "color": "کرم",
  "stock": 6,
  "categoryName": "مبل و کاناپه",
  "style": "modern",
  "sku": "KH-101",
  "gallery": [
   "cream-sofa",
   "cream-sofa-side",
   "cream-sofa-detail"
  ]
 },
 {
  "id": "armchair-roza",
  "title": "مبل تک‌نفره رزا",
  "category": "sofa",
  "seller": "avang",
  "price": "279000000",
  "image": "rose-armchair",
  "ready": true,
  "material": "چوب گردو و پارچه بافت‌دار",
  "width": 78,
  "height": 86,
  "depth": 82,
  "color": "صورتی خاکی",
  "stock": 4,
  "categoryName": "مبل و کاناپه",
  "style": "minimal",
  "sku": "KH-102",
  "gallery": [
   "rose-armchair"
  ]
 },
 {
  "id": "table-gardo",
  "title": "میز جلو مبلی گردو",
  "category": "table",
  "seller": "choob",
  "price": "194000000",
  "image": "walnut-coffee-table",
  "ready": true,
  "material": "چوب گردو",
  "width": 110,
  "height": 42,
  "depth": 65,
  "color": "گردویی",
  "stock": 8,
  "categoryName": "میز و صندلی",
  "style": "modern",
  "sku": "KH-103",
  "gallery": [
   "walnut-coffee-table"
  ]
 },
 {
  "id": "console-ovin",
  "title": "کنسول چوبی اوین",
  "category": "storage",
  "seller": "avang",
  "price": "369000000",
  "image": "walnut-console",
  "ready": false,
  "material": "گردو و روکش طبیعی",
  "width": 160,
  "height": 78,
  "depth": 42,
  "color": "گردویی",
  "stock": 5,
  "categoryName": "کمد و کتابخانه",
  "style": "minimal",
  "sku": "KH-104",
  "gallery": [
   "walnut-console"
  ]
 },
 {
  "id": "dining-mahoor",
  "title": "ست ناهارخوری ماهور",
  "category": "table",
  "seller": "choob",
  "price": "569000000",
  "image": "oak-dining-set",
  "ready": true,
  "material": "چوب بلوط و نشیمن پارچه‌ای",
  "width": 180,
  "height": 76,
  "depth": 90,
  "color": "بلوطی",
  "stock": 3,
  "categoryName": "میز و صندلی",
  "style": "modern",
  "sku": "KH-105",
  "gallery": [
   "oak-dining-set"
  ]
 },
 {
  "id": "bookshelf-sipa",
  "title": "کتابخانه چوبی سیپا",
  "category": "storage",
  "seller": "choob",
  "price": "289000000",
  "image": "walnut-bookshelf",
  "ready": true,
  "material": "چوب بلوط و روکش طبیعی",
  "width": 100,
  "height": 190,
  "depth": 35,
  "color": "بلوطی",
  "stock": 7,
  "categoryName": "کمد و کتابخانه",
  "style": "minimal",
  "sku": "KH-106",
  "gallery": [
   "walnut-bookshelf"
  ]
 },
 {
  "id": "bed-vonis",
  "title": "تخت دونفره ونیس",
  "category": "bed",
  "seller": "arman",
  "price": "749000000",
  "image": "calm-bedroom",
  "ready": false,
  "material": "چوب بلوط و پارچه کرم",
  "width": 180,
  "height": 105,
  "depth": 210,
  "color": "کرم",
  "stock": 4,
  "categoryName": "تخت و سرویس خواب",
  "style": "modern",
  "sku": "KH-107",
  "gallery": [
   "calm-bedroom"
  ]
 },
 {
  "id": "armchair-aram",
  "title": "صندلی راحتی آرام",
  "category": "sofa",
  "seller": "arman",
  "price": "299000000",
  "image": "rose-armchair",
  "ready": false,
  "material": "گردو و پارچه بافت‌دار",
  "width": 80,
  "height": 86,
  "depth": 84,
  "color": "صورتی خاکی",
  "stock": 5,
  "categoryName": "مبل و کاناپه",
  "style": "minimal",
  "sku": "KH-108",
  "gallery": [
   "rose-armchair"
  ]
 },
 {
  "id": "table-leno",
  "title": "میز کنار مبلی لنو",
  "category": "table",
  "seller": "avang",
  "price": "129000000",
  "image": "walnut-coffee-table",
  "ready": true,
  "material": "چوب گردو",
  "width": 65,
  "height": 42,
  "depth": 65,
  "color": "گردویی",
  "stock": 5,
  "categoryName": "میز و صندلی",
  "style": "modern",
  "sku": "KH-109",
  "gallery": [
   "walnut-coffee-table"
  ]
 },
 {
  "id": "sofa-ava",
  "title": "کاناپه بوکله آوا",
  "category": "sofa",
  "seller": "arman",
  "price": "459000000",
  "image": "cream-sofa",
  "ready": true,
  "material": "چوب گردو و بوکله",
  "width": 215,
  "height": 78,
  "depth": 90,
  "color": "کرم",
  "stock": 3,
  "categoryName": "مبل و کاناپه",
  "style": "minimal",
  "sku": "KH-110",
  "gallery": [
   "cream-sofa",
   "cream-sofa-side",
   "cream-sofa-detail"
  ]
 },
 {
  "id": "drawer-nava",
  "title": "دراور چوبی نوا",
  "category": "storage",
  "seller": "own",
  "price": "249000000",
  "image": "walnut-console",
  "ready": false,
  "material": "گردو و روکش طبیعی",
  "width": 140,
  "height": 76,
  "depth": 42,
  "color": "گردویی",
  "stock": 5,
  "categoryName": "کمد و کتابخانه",
  "style": "modern",
  "sku": "KH-111",
  "gallery": [
   "walnut-console"
  ]
 },
 {
  "id": "dining-riva",
  "title": "ست ناهارخوری ریوان",
  "category": "table",
  "seller": "choob",
  "price": "649000000",
  "image": "oak-dining-set",
  "ready": false,
  "material": "بلوط و پارچه کرم",
  "width": 200,
  "height": 76,
  "depth": 95,
  "color": "بلوطی",
  "stock": 0,
  "categoryName": "میز و صندلی",
  "style": "minimal",
  "sku": "KH-112",
  "gallery": [
   "oak-dining-set"
  ]
 }
];
export const kitSellers: KitSeller[] = [
 {
  "id": "arman",
  "name": "مبلمان آرام",
  "city": "تهران",
  "deposit": true,
  "rate": 30,
  "shipping": "4500000",
  "initial": "آ"
 },
 {
  "id": "choob",
  "name": "خانه چوب",
  "city": "اصفهان",
  "deposit": false,
  "rate": 0,
  "shipping": "3800000",
  "initial": "چ"
 },
 {
  "id": "avang",
  "name": "کارگاه آونگ",
  "city": "شیراز",
  "deposit": true,
  "rate": 30,
  "shipping": "4200000",
  "initial": "و"
 },
 {
  "id": "own",
  "name": "فروشگاه خانه‌آرا",
  "city": "تهران",
  "deposit": false,
  "rate": 0,
  "shipping": "3500000",
  "initial": "خ",
  "own": true,
  "commission_bp": 0,
  "status": "active",
  "subscription": "exempt"
 }
];
export const kitArticles: KitArticle[] = [
 {
  "id": "sofa-guide",
  "title": "مبل مناسب فضای خانه‌ات را پیدا کن",
  "category": "buying",
  "categoryName": "راهنمای خرید",
  "image": "living-room-hero",
  "excerpt": "از اندازه‌گیری اتاق تا انتخاب پارچه؛ برای انتخابی که به سبک زندگی تو می‌آید.",
  "minutes": 8
 },
 {
  "id": "fabric-guide",
  "title": "پارچه‌ای که با زندگی تو جور باشد",
  "category": "materials",
  "categoryName": "متریال و نگهداری",
  "image": "fabric-and-wood-swatches",
  "excerpt": "بافت، رنگ و روش مراقبت؛ نکته‌هایی برای انتخاب دقیق‌تر کالیته.",
  "minutes": 6
 },
 {
  "id": "small-room",
  "title": "یک نشیمن کوچک، چند ایده بزرگ",
  "category": "decor",
  "categoryName": "چیدمان و دکوراسیون",
  "image": "cream-sofa",
  "excerpt": "چیدمان حساب‌شده و چند انتخاب ساده برای فضایی آرام‌تر و کاربردی‌تر.",
  "minutes": 5
 },
 {
  "id": "wood-colors",
  "title": "گرمای چوب در کنار رنگ‌های آرام",
  "category": "decor",
  "categoryName": "چیدمان و دکوراسیون",
  "image": "walnut-console",
  "excerpt": "گردو، بلوط، کرم و رز؛ ترکیبی برای خانه‌ای با شخصیت خودت.",
  "minutes": 7
 },
 {
  "id": "bedroom",
  "title": "اتاق خوابی که آرامش را به خانه می‌آورد",
  "category": "buying",
  "categoryName": "راهنمای خرید",
  "image": "calm-bedroom",
  "excerpt": "اندازه تخت، فضای رفت‌وآمد و نور؛ از کجا شروع کنیم.",
  "minutes": 7
 },
 {
  "id": "delivery",
  "title": "پیش از خرید، مسیر ورود مبلمان را اندازه بگیر",
  "category": "buying",
  "categoryName": "راهنمای خرید",
  "image": "cream-sofa-side",
  "excerpt": "در، راهرو، آسانسور و راه‌پله؛ چک‌لیست پیش از خرید.",
  "minutes": 4
 },
 {
  "id": "work-corner",
  "title": "گوشه کار جمع‌وجور و دوست‌داشتنی",
  "category": "decor",
  "categoryName": "چیدمان و دکوراسیون",
  "image": "walnut-bookshelf",
  "excerpt": "جایی برای تمرکز، با نور خوب و وسایلی به اندازه نیازت.",
  "minutes": 5
 },
 {
  "id": "workshop",
  "title": "از کارگاه تا خانه؛ قصه یک انتخاب چوبی",
  "category": "stories",
  "categoryName": "قصه کارگاه‌ها",
  "image": "artisan-workshop",
  "excerpt": "نگاهی به ساخت، جزئیات و آدم‌هایی که به چوب شکل می‌دهند.",
  "minutes": 9
 },
 {
  "id": "dining",
  "title": "میز ناهارخوری مناسب جمع تو کدام است؟",
  "category": "buying",
  "categoryName": "راهنمای خرید",
  "image": "oak-dining-set",
  "excerpt": "ابعاد، فرم میز و تعداد صندلی‌ها را کنار هم ببین.",
  "minutes": 6
 }
];
export const kitAuthor = {"name": "سارا راد", "image": "portrait-designer", "role": "نویسنده چیدمان و راهنمای خرید"};
