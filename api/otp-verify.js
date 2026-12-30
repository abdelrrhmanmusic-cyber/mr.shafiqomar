/** POST /api/otp-verify  { phone, code, token }  →  { ok } أو { ok:false, error, attemptsLeft, token } */
const otp = require('./_otp');

module.exports = async function handler(req, res) {
  otp.cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });

  if (!otp.isConfigured()) return res.status(503).json({ error: 'not_configured' });

  const body = otp.readBody(req);
  const payload = otp.readToken(body.token);
  if (!payload) return res.status(400).json({ ok: false, error: 'bad_token' });

  if (Date.now() > payload.e) return res.status(400).json({ ok: false, error: 'expired' });
  if (payload.a <= 0) return res.status(429).json({ ok: false, error: 'no_attempts', attemptsLeft: 0 });

  const to = otp.normalizePhone(body.phone);
  if (!to || to !== payload.p) return res.status(400).json({ ok: false, error: 'phone_mismatch' });

  const code = String(body.code || '').replace(/[^0-9]/g, '');
  const expected = Buffer.from(payload.h);
  const actual = Buffer.from(otp.hashCode(code, process.env.OTP_SECRET));
  const match = code.length === otp.CODE_LEN && expected.length === actual.length && require('crypto').timingSafeEqual(expected, actual);

  if (!match) {
    const left = payload.a - 1;
    return res.status(400).json({
      ok: false,
      error: left <= 0 ? 'no_attempts' : 'wrong_code',
      attemptsLeft: Math.max(left, 0),
      token: otp.signToken({ p: payload.p, h: payload.h, a: Math.max(left, 0), e: payload.e })
    });
  }

  // الكود صح: التوكن بيتلغي بتوكن منتهي عشان مينفعش يتستخدم تاني
  return res.status(200).json({ ok: true, signupToken: otp.signToken({ p: payload.p, h: payload.h, a: 0, e: Date.now() + 60 * 1000 }) });
};
