/** POST /api/otp-send  { phone }  →  { ok, token, expiresIn, codeLength } */
const otp = require('./_otp');

module.exports = async function handler(req, res) {
  otp.cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });

  if (!otp.isConfigured()) return res.status(503).json({ error: 'not_configured' });

  const body = otp.readBody(req);
  const to = otp.normalizePhone(body.phone);
  if (!to) return res.status(400).json({ error: 'bad_phone' });

  const ip = String((req.headers['x-forwarded-for'] || '').split(',')[0] || req.socket && req.socket.remoteAddress || '');
  if (!otp.allowSend('p:' + to, 3, 10 * 60 * 1000) || !otp.allowSend('i:' + ip, 10, 10 * 60 * 1000)) {
    return res.status(429).json({ error: 'rate_limited' });
  }

  const code = otp.randomCode();
  try {
    await otp.sendWhatsApp(to, code);
  } catch (e) {
    console.error('whatsapp send failed', e.status || '', e.meta || e.message);
    return res.status(502).json({ error: 'send_failed' });
  }

  const token = otp.signToken({
    p: to,
    h: otp.hashCode(code, process.env.OTP_SECRET),
    a: otp.MAX_ATTEMPTS,
    e: Date.now() + otp.TTL_MS
  });

  return res.status(200).json({
    ok: true,
    token,
    expiresIn: Math.floor(otp.TTL_MS / 1000),
    codeLength: otp.CODE_LEN
  });
};
