/* Structural checks only. These functions do not verify identity or bank ownership. */
(()=>{'use strict';
const digits=s=>String(s??'').replace(/[۰-۹]/g,c=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c));
const compact=s=>digits(s).replace(/[\s\-]/g,'');
const nationalId=s=>{s=compact(s);if(!/^\d{10}$/.test(s)||/^(\d)\1{9}$/.test(s))return false;const r=[...s.slice(0,9)].reduce((n,c,i)=>n+Number(c)*(10-i),0)%11;return Number(s[9])===(r<2?r:11-r)};
const card=s=>{s=compact(s);if(!/^\d{16}$/.test(s)||/^(\d)\1{15}$/.test(s))return false;return [...s].reduce((n,c,i)=>{let v=Number(c)*(i%2?1:2);return n+(v>9?v-9:v)},0)%10===0};
const iban=s=>{s=compact(s).toUpperCase();if(!/^IR\d{24}$/.test(s))return false;const rearranged=(s.slice(4)+s.slice(0,4)).replace(/[A-Z]/g,c=>String(c.charCodeAt(0)-55));let r=0;for(const c of rearranged)r=(r*10+Number(c))%97;return r===1};
window.KHValidators={digits,compact,nationalId,card,iban,mobile:s=>/^09\d{9}$/.test(compact(s)),landline:s=>/^0\d{10}$/.test(compact(s)),postal:s=>/^\d{10}$/.test(compact(s))&&!/^(\d)\1{9}$/.test(compact(s))};
})();
