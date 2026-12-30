/* إعدادات الموقع الظاهرة (مفيش أي أسرار هنا).
   المفاتيح السرية بتتحط في Vercel → Settings → Environment Variables:
        CF_ACCOUNT_ID, CF_D1_ID, CF_API_TOKEN   (قاعدة بيانات Cloudflare D1)
             SESSION_SECRET, ADMIN_PASSWORD          (توقيع الجلسات + كلمة سر الأدمن)
                  WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID (لما رقم واتساب يتسجل)
                  */
window.SO_CONFIG = {
     apiBase: '',        // سيبه فاضي = نفس الدومين
     siteName: 'منصة مستر شفيق عمر'
};
