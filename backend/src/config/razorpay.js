const Razorpay = require('razorpay');

const isValidCredential = (value) => Boolean(value && !String(value).includes('xxxx'));

let cachedClient = null;
let cachedKeyId = null;
let cachedKeySecret = null;

function getClient() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;

  if (!isValidCredential(keyId) || !isValidCredential(keySecret)) {
    cachedClient = null;
    cachedKeyId = null;
    cachedKeySecret = null;
    return null;
  }

  if (!cachedClient || cachedKeyId !== keyId || cachedKeySecret !== keySecret) {
    cachedClient = new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    });
    cachedKeyId = keyId;
    cachedKeySecret = keySecret;
  }

  return cachedClient;
}

if (getClient()) {
  console.log('✅ Razorpay client initialized');
} else {
  console.warn('⚠️  RAZORPAY_KEY_ID or RAZORPAY_KEY_SECRET not configured');
}

module.exports = { getClient };
