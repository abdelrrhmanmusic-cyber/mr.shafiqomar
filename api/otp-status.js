/** GET /api/otp-status  →  { ok, configured, codeLength } */
const otp = require('./_otp');

module.exports = function handler(req, res) {
  otp.cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).json({ error: 'method_not_allowed' });
  return res.status(200).json({ ok: true, configured: otp.isConfigured(), codeLength: otp.CODE_LEN });
};
