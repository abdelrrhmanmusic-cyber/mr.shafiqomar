/* إعدادات الموقع الظاهرة (مفيش أي أسرار هنا).
   المفاتيح السرية بتتحط في Vercel → Settings → Environment Variables:
     CF_ACCOUNT_ID, CF_D1_ID, CF_API_TOKEN   (قاعدة بيانات Cloudflare D1)
     SESSION_SECRET, ADMIN_PASSWORD          (توقيع الجلسات + كلمة سر الأدمن)
     WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID (لما رقم واتساب يتسجل)
*/
window.SO_CONFIG = {
  apiBase: (function () {
    // دومين المعاينة على Vercel (زي mrshafiqomar-git-account-ui-my-little-reader.vercel.app)
    // مالوش متغيرات البيئة بتاعة قاعدة البيانات، فبنكلم الـ API الحقيقي على دومين الموقع.
    try {
      if (/-my-little-reader\.vercel\.app$/.test(location.hostname)) {
        return 'https://mrshafiqomar.vercel.app';
      }
    } catch (e) {}
    return '';        // فاضي = نفس الدومين
  })(),
  siteName: 'منصة مستر شفيق عمر'
};
