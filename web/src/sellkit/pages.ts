// تولیدشده توسط scripts/import-sellkit.py
import { body as seller_onboarding_01_account } from "./html/seller_onboarding_01_account";
import { body as seller_onboarding_02_identity } from "./html/seller_onboarding_02_identity";
import { body as seller_onboarding_03_store } from "./html/seller_onboarding_03_store";
import { body as seller_onboarding_04_locations } from "./html/seller_onboarding_04_locations";
import { body as seller_onboarding_05_bank } from "./html/seller_onboarding_05_bank";
import { body as seller_onboarding_06_documents } from "./html/seller_onboarding_06_documents";
import { body as seller_onboarding_07_operations } from "./html/seller_onboarding_07_operations";
import { body as seller_onboarding_08_terms } from "./html/seller_onboarding_08_terms";
import { body as seller_onboarding_09_review } from "./html/seller_onboarding_09_review";
import { body as seller_onboarding_10_status } from "./html/seller_onboarding_10_status";
import { body as seller_onboarding_hub } from "./html/seller_onboarding_hub";
import { body as seller_landing } from "./html/seller_landing";
import { body as admin_sellers } from "./html/admin_sellers";
import { body as admin_seller_detail } from "./html/admin_seller_detail";
import { body as admin_seller_bulk_edit } from "./html/admin_seller_bulk_edit";
import { body as admin_seller_applications } from "./html/admin_seller_applications";
import { body as admin_application_review } from "./html/admin_application_review";
import { body as admin_seller_defaults } from "./html/admin_seller_defaults";
import { body as admin_business_settings } from "./html/admin_business_settings";
import { body as buying_guide } from "./html/buying_guide";
import { body as payment_methods } from "./html/payment_methods";
import { body as shipping_methods } from "./html/shipping_methods";
import { body as faq } from "./html/faq";
export type SellPage = { slug: string; route: string; title: string; description: string; mode: string; step: number; body: string };
export const sellPages: SellPage[] = [
  {"slug": "seller-onboarding-01-account", "route": "/seller/register/account", "title": "حساب و شماره همراه | خانه‌آرا", "description": "حساب و شماره همراه؛ کیت طراحی خانه‌آرا", "mode": "journey", "step": 1, body: seller_onboarding_01_account },
  {"slug": "seller-onboarding-02-identity", "route": "/seller/register/identity", "title": "هویت حقیقی و حقوقی | خانه‌آرا", "description": "هویت حقیقی و حقوقی؛ کیت طراحی خانه‌آرا", "mode": "journey", "step": 2, body: seller_onboarding_02_identity },
  {"slug": "seller-onboarding-03-store", "route": "/seller/register/store", "title": "معرفی و لوگوی فروشگاه | خانه‌آرا", "description": "معرفی و لوگوی فروشگاه؛ کیت طراحی خانه‌آرا", "mode": "journey", "step": 3, body: seller_onboarding_03_store },
  {"slug": "seller-onboarding-04-locations", "route": "/seller/register/locations", "title": "کارگاه، مغازه و نشانی‌ها | خانه‌آرا", "description": "کارگاه، مغازه و نشانی‌ها؛ کیت طراحی خانه‌آرا", "mode": "journey", "step": 4, body: seller_onboarding_04_locations },
  {"slug": "seller-onboarding-05-bank", "route": "/seller/register/bank", "title": "اطلاعات بانکی و تسویه | خانه‌آرا", "description": "اطلاعات بانکی و تسویه؛ کیت طراحی خانه‌آرا", "mode": "journey", "step": 5, body: seller_onboarding_05_bank },
  {"slug": "seller-onboarding-06-documents", "route": "/seller/register/documents", "title": "مدارک و مجوزها | خانه‌آرا", "description": "مدارک و مجوزها؛ کیت طراحی خانه‌آرا", "mode": "journey", "step": 6, body: seller_onboarding_06_documents },
  {"slug": "seller-onboarding-07-operations", "route": "/seller/register/operations", "title": "ارسال، نصب و خدمات | خانه‌آرا", "description": "ارسال، نصب و خدمات؛ کیت طراحی خانه‌آرا", "mode": "journey", "step": 7, body: seller_onboarding_07_operations },
  {"slug": "seller-onboarding-08-terms", "route": "/seller/register/terms", "title": "شرایط همکاری فروشنده | خانه‌آرا", "description": "شرایط همکاری فروشنده؛ کیت طراحی خانه‌آرا", "mode": "journey", "step": 8, body: seller_onboarding_08_terms },
  {"slug": "seller-onboarding-09-review", "route": "/seller/register/review", "title": "بازبینی و ارسال درخواست | خانه‌آرا", "description": "بازبینی و ارسال درخواست؛ کیت طراحی خانه‌آرا", "mode": "journey", "step": 9, body: seller_onboarding_09_review },
  {"slug": "seller-onboarding-10-status", "route": "/seller/register/status", "title": "وضعیت درخواست فروشنده | خانه‌آرا", "description": "وضعیت درخواست فروشنده؛ کیت طراحی خانه‌آرا", "mode": "journey", "step": 10, body: seller_onboarding_10_status },
  {"slug": "seller-onboarding-hub", "route": "/panel/onboarding", "title": "چک‌لیست شروع فروش | خانه‌آرا", "description": "چک‌لیست شروع فروش؛ کیت طراحی خانه‌آرا", "mode": "journey", "step": 10, body: seller_onboarding_hub },
  {"slug": "seller-landing", "route": "/sell", "title": "با ما بفروش | خانه‌آرا", "description": "معرفی همکاری با فروشندگان، تولیدکنندگان و کارگاه‌های لوازم خانه؛ همراه مسیر ثبت‌نام مرحله‌ای.", "mode": "public", "step": 0, body: seller_landing },
  {"slug": "admin-sellers", "route": "/admin/sellers", "title": "همهٔ فروشندگان | خانه‌آرا", "description": "همهٔ فروشندگان؛ کیت طراحی خانه‌آرا", "mode": "admin", "step": 0, body: admin_sellers },
  {"slug": "admin-seller-detail", "route": "/admin/sellers/:id", "title": "پرونده و شرایط فروشنده | خانه‌آرا", "description": "پرونده و شرایط فروشنده؛ کیت طراحی خانه‌آرا", "mode": "admin", "step": 0, body: admin_seller_detail },
  {"slug": "admin-seller-bulk-edit", "route": "/admin/sellers/bulk-edit", "title": "ویرایش گروهی شرایط فروشندگان | خانه‌آرا", "description": "ویرایش گروهی شرایط فروشندگان؛ کیت طراحی خانه‌آرا", "mode": "admin", "step": 0, body: admin_seller_bulk_edit },
  {"slug": "admin-seller-applications", "route": "/admin/sellers/applications", "title": "درخواست‌های همکاری | خانه‌آرا", "description": "درخواست‌های همکاری؛ کیت طراحی خانه‌آرا", "mode": "admin", "step": 0, body: admin_seller_applications },
  {"slug": "admin-application-review", "route": "/admin/sellers/applications/:id", "title": "بررسی پروندهٔ متقاضی | خانه‌آرا", "description": "بررسی پروندهٔ متقاضی؛ کیت طراحی خانه‌آرا", "mode": "admin", "step": 0, body: admin_application_review },
  {"slug": "admin-seller-defaults", "route": "/admin/settings/seller-terms", "title": "شرایط پیش‌فرض فروشندگان | خانه‌آرا", "description": "شرایط پیش‌فرض فروشندگان؛ کیت طراحی خانه‌آرا", "mode": "admin", "step": 0, body: admin_seller_defaults },
  {"slug": "admin-business-settings", "route": "/admin/settings/business", "title": "مشخصات کسب‌وکار مالک | خانه‌آرا", "description": "مشخصات کسب‌وکار مالک؛ کیت طراحی خانه‌آرا", "mode": "admin", "step": 0, body: admin_business_settings },
  {"slug": "buying-guide", "route": "/buying-guide", "title": "راهنمای خرید | خانه‌آرا", "description": "راهنمای خرید؛ کیت طراحی خانه‌آرا", "mode": "public", "step": 0, body: buying_guide },
  {"slug": "payment-methods", "route": "/payment-methods", "title": "روش‌های پرداخت | خانه‌آرا", "description": "روش‌های پرداخت؛ کیت طراحی خانه‌آرا", "mode": "public", "step": 0, body: payment_methods },
  {"slug": "shipping-methods", "route": "/shipping-methods", "title": "روش‌های ارسال | خانه‌آرا", "description": "روش‌های ارسال؛ کیت طراحی خانه‌آرا", "mode": "public", "step": 0, body: shipping_methods },
  {"slug": "faq", "route": "/faq", "title": "پرسش‌های متداول | خانه‌آرا", "description": "پرسش‌های متداول؛ کیت طراحی خانه‌آرا", "mode": "public", "step": 0, body: faq }
];
