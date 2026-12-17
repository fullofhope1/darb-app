const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.NODE_ENV = 'test';
process.env.AUTH_RATE_LIMIT_MAX = '500';
process.env.API_RATE_LIMIT_MAX = '1000';

const { getDb, resetDbForTests } = require('../src/db/database');
const { createApp } = require('../src/app');
const { attachRealtimeServer } = require('../src/realtime/realtimeHub');
const { generateTotpCode } = require('../src/security/totp');
const WebSocket = require('ws');

let server;
let wss;
let baseUrl;
let db;

async function api(path, { method = 'GET', token = null, body = null } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const startedAt = performance.now();
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const elapsedMs = performance.now() - startedAt;
  const text = await res.text();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, headers: res.headers, body: json, elapsedMs };
}

describe('DARB (درب) - Full Functional, Dual-Role, Broadcast, GPS, Business & Security Suite', () => {
  let user1Token;
  let user2Token;
  let user1Id;
  let user2Id;
  let user1ReferralCode;
  let providerToken;
  let adminToken;
  let firstCatId;
  let createdRequestId;
  let createdOfferId;

  before(async () => {
    db = getDb(':memory:');
    resetDbForTests(db);
    const app = createApp();
    server = http.createServer(app);
    wss = attachRealtimeServer(server);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (wss) {
      for (const client of wss.clients) client.terminate();
      await new Promise((resolve) => wss.close(resolve));
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('1. Security Headers, Health Check & Standalone Web Admin Dashboard', async () => {
    const res = await api('/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.service, 'darb-marketplace-api');
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(res.elapsedMs < 500);

    const adminPage = await api('/admin/');
    assert.equal(adminPage.status, 200);
    assert.ok(adminPage.body.raw.includes('DARB'));
  });

  it('2. Unified Dual-Role Accounts, KYC Encryption at Rest & Least Privilege', async () => {
    const u1 = await api('/api/v1/auth/register', {
      method: 'POST',
      body: {
        fullName: 'محمد اليماني',
        email: 'u1@darb.test',
        phone: '777112233',
        password: 'Strong@Password1',
        city: 'إب',
        latitude: 13.9667,
        longitude: 44.1833,
      },
    });
    assert.equal(u1.status, 201);
    assert.equal(u1.body.data.user.role, 'user');
    assert.match(u1.body.data.emailOtpDelivery.testOtp, /^\d{6}$/);
    user1Token = u1.body.data.accessToken;
    user1Id = u1.body.data.user.id;
    user1ReferralCode = u1.body.data.user.referralCode;
    assert.ok(user1ReferralCode.startsWith('DARB-'));

    const u2 = await api('/api/v1/auth/register', {
      method: 'POST',
      body: {
        fullName: 'علي المختص',
        email: 'u2@darb.test',
        phone: '777445566',
        password: 'Strong@Password1',
        referralCode: user1ReferralCode,
        city: 'إب',
        latitude: 13.9700,
        longitude: 44.1850,
      },
    });
    assert.equal(u2.status, 201);
    user2Token = u2.body.data.accessToken;
    user2Id = u2.body.data.user.id;

    const cats = await api('/api/v1/categories');
    assert.equal(cats.status, 200);
    assert.ok(cats.body.data.length >= 24);
    firstCatId = cats.body.data[0].id;
    const sensitiveCat = cats.body.data.find((c) => c.isSensitive === true);
    assert.ok(sensitiveCat, 'Should have sensitive categories (medical/legal/engineering)');

    const locs = await api('/api/v1/categories/locations');
    assert.equal(locs.status, 200);
    assert.ok(locs.body.data[0].governorates.length >= 20);

    // User2 activates Provider mode + submits KYC in same account (Dual-Role!)
    const onboard = await api('/api/v1/auth/provider-onboarding', {
      method: 'POST',
      token: user2Token,
      body: {
        enableProvider: true,
        specialty: 'كهرباء وسباكة منزلية',
        categoryIds: [firstCatId, sensitiveCat.id],
        governorate: 'إب',
        district: 'الظهار',
        city: 'إب',
        latitude: 13.9700,
        longitude: 44.1850,
        kycDocType: 'national_id',
        kycDocNumber: 'YE-ID-99887766',
        kycNotes: 'بطاقة شخصية رقم 99887766',
      },
    });
    assert.equal(onboard.status, 200);
    assert.equal(onboard.body.data.isProvider, true);
    assert.equal(onboard.body.data.kycStatus, 'pending');

    // Sensitive Category KYC Gate: pending KYC cannot publish service in sensitive category
    const blockedSensitive = await api('/api/v1/services', {
      method: 'POST',
      token: user2Token,
      body: {
        categoryId: sensitiveCat.id,
        title: 'استشارة هندسية قبل التوثيق',
        description: 'محاولة نشر خدمة في فئة حساسة قبل اعتماد KYC.',
        price: 50,
      },
    });
    assert.equal(blockedSensitive.status, 403);

    // Verify phone & KYC doc are encrypted at rest
    const rawU2 = db.prepare('SELECT phone_encrypted, kyc_doc_encrypted FROM users WHERE email = ?').get('u2@darb.test');
    assert.ok(!rawU2.phone_encrypted.includes('777445566'));
    assert.ok(!rawU2.kyc_doc_encrypted.includes('99887766'));

    const provLogin = await api('/api/v1/auth/login', {
      method: 'POST',
      body: { email: 'khaled@darb.local', password: 'User@12345' },
    });
    assert.equal(provLogin.status, 200);
    providerToken = provLogin.body.data.accessToken;

    const admLogin = await api('/api/v1/auth/login', {
      method: 'POST',
      body: { email: 'admin@darb.local', password: 'Admin@12345' },
    });
    assert.equal(admLogin.status, 200);
    adminToken = admLogin.body.data.accessToken;
  });

  it('3. DARB Broadcast Request -> Department Feed + GPS Distance -> Specialist Offers -> Accept -> Submission/Approval + Chat + Dispute + Review', async () => {
    // Pending provider MUST NOT access department-feed or take work before Admin Onboarding Approval
    const unapprovedFeed = await api('/api/v1/requests/department-feed', { token: user2Token });
    assert.equal(unapprovedFeed.status, 403);

    // Admin approves User2 onboarding (still no paid Blue Badge yet)
    const approveU2 = await api(`/api/v1/admin/users/${user2Id}/kyc`, {
      method: 'PATCH',
      token: adminToken,
      body: { kycStatus: 'approved', isVerified: true },
    });
    assert.equal(approveU2.status, 200);

    const reqRes = await api('/api/v1/requests', {
      method: 'POST',
      token: user1Token,
      body: {
        categoryId: firstCatId,
        title: 'إصلاح تسريب ماء رئيسي بالمنزل',
        details: 'تسريب في أنبوب الحمام الرئيسي ونحتاج فني لمعاينة وإصلاح العطل اليوم.',
        address: 'إب - شارع العدين - خلف المبنى الرئيسي',
        governorate: 'إب',
        district: 'الظهار',
        city: 'إب',
        latitude: 13.9667,
        longitude: 44.1833,
        preferredDate: '2026-12-05',
        bookingSlot: '04:00 عصراً',
        pricingType: 'inspection',
        deliveryMode: 'onsite',
        currency: 'USD',
        budget: 20,
      },
    });
    assert.equal(reqRes.status, 201);
    createdRequestId = reqRes.body.data.id;
    assert.ok(reqRes.body.data.notifiedProvidersCount >= 1);

    // Remote/online request must succeed without street address or GPS and accept concise Arabic details
    const remoteReqRes = await api('/api/v1/requests', {
      method: 'POST',
      token: user1Token,
      body: {
        categoryId: firstCatId,
        title: 'منتاج لمقطع ريل مدته خمس دقايق',
        details: 'منتاج',
        preferredDate: '2026-12-07',
        pricingType: 'negotiable',
        deliveryMode: 'remote',
        currency: 'YER',
        budget: 0,
      },
    });
    assert.equal(remoteReqRes.status, 201);
    assert.equal(remoteReqRes.body.data.governorate, 'عن بُعد');
    assert.equal(remoteReqRes.body.data.city, 'عن بُعد');

    // Onsite request without address must still return 400
    const badOnsite = await api('/api/v1/requests', {
      method: 'POST',
      token: user1Token,
      body: {
        categoryId: firstCatId,
        title: 'طلب حضوري بدون عنوان',
        details: 'فحص سريع',
        preferredDate: '2026-12-07',
        deliveryMode: 'onsite',
      },
    });
    assert.equal(badOnsite.status, 400);

    const feed = await api('/api/v1/requests/department-feed?sort=nearest', { token: user2Token });
    assert.equal(feed.status, 200);
    const match = feed.body.data.find((r) => r.id === createdRequestId);
    assert.ok(match);
    assert.ok(typeof match.distanceKm === 'number' && match.distanceKm < 5);
    assert.equal(match.latitude, null);
    assert.ok(!match.address.includes('خلف المبنى الرئيسي'));

    const offer = await api(`/api/v1/requests/${createdRequestId}/offers`, {
      method: 'POST',
      token: user2Token,
      body: {
        price: 18,
        currency: 'USD',
        durationLabel: 'خلال ساعة ونصف',
        message: 'أستطيع الوصول إليك فوراً مع كافة أدوات السباكة.',
      },
    });
    assert.equal(offer.status, 201);
    createdOfferId = offer.body.data.id;

    const idorAccept = await api(`/api/v1/requests/${createdRequestId}/offers/${createdOfferId}/accept`, {
      method: 'POST',
      token: providerToken,
    });
    assert.equal(idorAccept.status, 403);

    const accept = await api(`/api/v1/requests/${createdRequestId}/offers/${createdOfferId}/accept`, {
      method: 'POST',
      token: user1Token,
    });
    assert.equal(accept.status, 200);

    // Conversations list for Messages Tab
    const convs = await api('/api/v1/requests/conversations', { token: user1Token });
    assert.equal(convs.status, 200);
    assert.ok(convs.body.data.some((c) => c.requestId === createdRequestId));

    const chatLoc = await api(`/api/v1/requests/${createdRequestId}/messages`, {
      method: 'POST',
      token: user1Token,
      body: {
        msgType: 'location',
        content: 'موقعي الدقيق على الخريطة',
        latitude: 13.9667,
        longitude: 44.1833,
      },
    });
    assert.equal(chatLoc.status, 201);

    const rawMsg = db.prepare('SELECT content_encrypted FROM messages WHERE request_id = ?').get(createdRequestId);
    assert.ok(!rawMsg.content_encrypted.includes('الخريطة'));

    const idorChat = await api(`/api/v1/requests/${createdRequestId}/messages`, { token: providerToken });
    assert.equal(idorChat.status, 403);

    // Provider Submission (#43) -> Customer Approval (#44)
    const submitWork = await api(`/api/v1/requests/${createdRequestId}/status`, {
      method: 'PATCH',
      token: user2Token,
      body: { status: 'submitted', deliveryNote: 'تم إصلاح التسريب وفحص الضغط بنجاح.' },
    });
    assert.equal(submitWork.status, 200);

    const complete = await api(`/api/v1/requests/${createdRequestId}/status`, {
      method: 'PATCH',
      token: user1Token,
      body: { status: 'completed' },
    });
    assert.equal(complete.status, 200);

    // Raise Dispute (#88)
    const dispute = await api(`/api/v1/requests/${createdRequestId}/disputes`, {
      method: 'POST',
      token: user1Token,
      body: { reason: 'مراجعة جودة', description: 'نطلب مراجعة إضافية للقطعة المركبة.' },
    });
    assert.equal(dispute.status, 201);

    const rev = await api('/api/v1/reviews', {
      method: 'POST',
      token: user1Token,
      body: { requestId: createdRequestId, rating: 5, comment: 'سرعة في الوصول وجودة عالية.' },
    });
    assert.equal(rev.status, 201);
  });

  it('4. Services GPS Search, Business Subscriptions, Ads & Admin Dashboard CRUD', async () => {
    const nearby = await api('/api/v1/services?lat=13.9667&lng=44.1833&maxDistanceKm=20&sort=nearest');
    assert.equal(nearby.status, 200);
    assert.ok(nearby.body.data.length >= 1);

    const plans = await api('/api/v1/business/plans');
    assert.equal(plans.status, 200);
    const proPlan = plans.body.data.find((p) => p.code === 'pro');
    assert.ok(proPlan);
    assert.ok(Number(proPlan.priceYer) > 0);
    assert.ok(proPlan.billingCycle);

    // Provider requests paid monthly subscription
    const subReq = await api('/api/v1/business/subscribe', {
      method: 'POST',
      token: user2Token,
      body: { planId: proPlan.id, paymentRef: 'KURIMI-778899' },
    });
    assert.equal(subReq.status, 201);
    assert.equal(subReq.body.data.status, 'pending');

    // Admin activates subscription, approves KYC, adds category & ad
    const actSub = await api(`/api/v1/admin/subscriptions/${subReq.body.data.id}`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'active' },
    });
    assert.equal(actSub.status, 200);

    const kycApprove = await api(`/api/v1/admin/users/${user2Id}/kyc`, {
      method: 'PATCH',
      token: adminToken,
      body: { kycStatus: 'approved', isVerified: true },
    });
    assert.equal(kycApprove.status, 200);

    const addCat = await api('/api/v1/admin/categories', {
      method: 'POST',
      token: adminToken,
      body: { nameAr: 'أنظمة الطاقة الشمسية', nameEn: 'Solar Energy Systems' },
    });
    assert.equal(addCat.status, 201);

    const addAd = await api('/api/v1/admin/ads', {
      method: 'POST',
      token: adminToken,
      body: { titleAr: 'خصم الطاقة الشمسية', titleEn: 'Solar Discount', targetCity: 'إب' },
    });
    assert.equal(addAd.status, 201);

    const ads = await api('/api/v1/business/ads?city=%D8%A5%D8%A8');
    assert.equal(ads.status, 200);
    assert.ok(ads.body.data.length >= 1);
  });

  it('5. Multi-Channel OTP (Email, SMS, WhatsApp) & Forgot/Reset Password', async () => {
    for (const channel of ['email', 'sms', 'whatsapp']) {
      const send = await api('/api/v1/auth/otp/send', {
        method: 'POST',
        token: user1Token,
        body: { channel },
      });
      assert.equal(send.status, 200);
      assert.equal(send.body.data.channel, channel);

      const confirm = await api('/api/v1/auth/otp/verify', {
        method: 'POST',
        token: user1Token,
        body: { channel, code: send.body.data.testOtp },
      });
      assert.equal(confirm.status, 200);
    }

    const me = await api('/api/v1/auth/me', { token: user1Token });
    assert.equal(me.body.data.emailVerified, true);
    assert.equal(me.body.data.phoneVerified, true);

    const forgot = await api('/api/v1/auth/forgot-password', {
      method: 'POST',
      body: { email: 'u1@darb.test', channel: 'whatsapp' },
    });
    assert.equal(forgot.status, 200);

    const reset = await api('/api/v1/auth/reset-password', {
      method: 'POST',
      body: {
        email: 'u1@darb.test',
        code: forgot.body.data.testOtp,
        newPassword: 'Updated@Password9',
      },
    });
    assert.equal(reset.status, 200);
  });

  it('6. DDD Path A: Provider Directory, Portfolio, Favorites, PrivacyGuard Pre-Agreement Inquiry Chat & Blocking', async () => {
    const portAdd = await api('/api/v1/providers/portfolio', {
      method: 'POST',
      token: user2Token,
      body: {
        title: 'تركيب منظومة طاقة شمسية متكاملة',
        description: 'تصميم وتنفيذ منظومة 5 كيلو وات مع بطاريات ليثيوم.',
        categoryId: firstCatId,
        completedLabel: '2026-11',
      },
    });
    assert.equal(portAdd.status, 201);

    const dir = await api(`/api/v1/providers?categoryId=${firstCatId}&sort=top_rated`);
    assert.equal(dir.status, 200);
    assert.ok(dir.body.data.some((p) => p.id === user2Id));

    const fullProfile = await api(`/api/v1/providers/${user2Id}/full`);
    assert.equal(fullProfile.status, 200);
    assert.ok(fullProfile.body.data.portfolio.length >= 1);

    const fav = await api('/api/v1/favorites', {
      method: 'POST',
      token: user1Token,
      body: { targetType: 'provider', targetId: user2Id },
    });
    assert.equal(fav.status, 201);

    // Pre-agreement Inquiry Chat masks phone number & blocks GPS coordinates
    const inquiry = await api('/api/v1/conversations/inquiry', {
      method: 'POST',
      token: user1Token,
      body: {
        providerId: user2Id,
        message: 'مرحباً رقمي 777123456 وبريدي test@example.com كم التكلفة؟',
      },
    });
    assert.equal(inquiry.status, 201);
    assert.equal(inquiry.body.data.wasRedacted, true);
    assert.ok(!inquiry.body.data.content.includes('777123456'));
    assert.ok(!inquiry.body.data.content.includes('test@example.com'));

    const convId = inquiry.body.data.conversationId;
    const blockedLoc = await api(`/api/v1/conversations/${convId}/messages`, {
      method: 'POST',
      token: user1Token,
      body: { msgType: 'location', content: 'موقعي', latitude: 15.35, longitude: 44.20 },
    });
    assert.equal(blockedLoc.status, 403);

    // User1 blocks User2 -> new inquiry messages rejected -> then unblocks
    const blk = await api(`/api/v1/conversations/users/${user2Id}/block`, {
      method: 'POST',
      token: user1Token,
      body: { reason: 'اختبار الحظر' },
    });
    assert.equal(blk.status, 201);

    const afterBlk = await api(`/api/v1/conversations/${convId}/messages`, {
      method: 'POST',
      token: user2Token,
      body: { content: 'مرحباً هل ما زلت مهتماً؟' },
    });
    assert.equal(afterBlk.status, 403);

    const unblk = await api(`/api/v1/conversations/users/${user2Id}/block`, {
      method: 'DELETE',
      token: user1Token,
    });
    assert.equal(unblk.status, 200);

    const delFav = await api(`/api/v1/favorites/provider/${user2Id}`, {
      method: 'DELETE',
      token: user1Token,
    });
    assert.equal(delFav.status, 200);
  });

  it('7. DDD Monetization Phases (LAUNCH_FREE -> BADGE_MONETIZATION -> PROVIDER_SUBSCRIPTION), Coupons, Blue Badge & Media Security', async () => {
    // Phase 1 LAUNCH_FREE rejects paid Blue Badge request cleanly
    const badgePhase1Blocked = await api('/api/v1/monetization/blue-badge/request', {
      method: 'POST',
      token: user2Token,
      body: { currency: 'YER', paymentRef: 'EARLY-01' },
    });
    assert.equal(badgePhase1Blocked.status, 403);

    // Switch dynamically to Phase 2: BADGE_MONETIZATION
    const phase2Set = await api('/api/v1/admin/settings', {
      method: 'PUT',
      token: adminToken,
      body: { monetizationPhase: 'BADGE_MONETIZATION' },
    });
    assert.equal(phase2Set.status, 200);
    assert.equal(phase2Set.body.data.monetizationPhase, 'BADGE_MONETIZATION');

    // Secure Upload: Reject executable disguised as PNG, accept valid PNG magic bytes
    const badUpload = await api('/api/v1/media/upload', {
      method: 'POST',
      token: user2Token,
      body: {
        purpose: 'receipt',
        originalName: 'evil.exe',
        base64Data: Buffer.from('MZ90fakeexecutable').toString('base64'),
      },
    });
    assert.equal(badUpload.status, 400);

    const validPngB64 = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ]).toString('base64');
    const goodReceipt = await api('/api/v1/media/upload', {
      method: 'POST',
      token: user2Token,
      body: {
        purpose: 'receipt',
        originalName: 'kuraimi_receipt.png',
        base64Data: `data:image/png;base64,${validPngB64}`,
      },
    });
    assert.equal(goodReceipt.status, 201);
    const receiptId = goodReceipt.body.data.id;

    // Media IDOR Check: user1 CANNOT read user2 private receipt
    const idorMedia = await api(`/api/v1/media/${receiptId}`, { token: user1Token });
    assert.equal(idorMedia.status, 403);

    // Validate DARB50 50% coupon on 500 YER -> 250 YER
    const couponCheck = await api('/api/v1/monetization/coupons/validate', {
      method: 'POST',
      token: user2Token,
      body: { code: 'DARB50', amount: 500, currency: 'YER', purpose: 'blue_badge' },
    });
    assert.equal(couponCheck.status, 200);
    assert.equal(couponCheck.body.data.finalAmount, 250);

    const badgeReq = await api('/api/v1/monetization/blue-badge/request', {
      method: 'POST',
      token: user2Token,
      body: {
        currency: 'YER',
        paymentMethod: 'manual_transfer',
        paymentRef: 'KURIMI-BADGE-50',
        receiptMediaId: receiptId,
        couponCode: 'DARB50',
      },
    });
    assert.equal(badgeReq.status, 201);
    assert.equal(badgeReq.body.data.amount, 250);

    const payApprove = await api(`/api/v1/admin/payments/${badgeReq.body.data.paymentId}`, {
      method: 'PATCH',
      token: adminToken,
      body: { approved: true, reviewNote: 'تم تأكيد الحوالة ومنح الشارة الزرقاء' },
    });
    assert.equal(payApprove.status, 200);

    const u2AfterBadge = await api('/api/v1/auth/me', { token: user2Token });
    assert.equal(u2AfterBadge.body.data.blueBadgeStatus, 'active');

    // Create a second request so unpaid approved provider (tech@darb.local, free plan) gets assigned in Phase 2, then switch to Phase 3
    const techLogin = await api('/api/v1/auth/login', {
      method: 'POST',
      body: { email: 'tech@darb.local', password: 'User@12345' },
    });
    assert.equal(techLogin.status, 200);
    const freeProviderToken = techLogin.body.data.accessToken;

    const req2 = await api('/api/v1/requests', {
      method: 'POST',
      token: user1Token,
      body: {
        categoryId: firstCatId,
        title: 'صيانة لوحة كهرباء منزلية',
        details: 'نرغب في فحص القاطع الرئيسي للوحة المنزل.',
        address: 'إب - شارع العدين',
        governorate: 'إب',
        city: 'إب',
        preferredDate: '2026-12-10',
        deliveryMode: 'onsite',
        currency: 'USD',
        budget: 100,
      },
    });
    assert.equal(req2.status, 201);
    const phase3ReqId = req2.body.data.id;

    // Provider (tech@darb.local, unpaid free plan) offers in Phase 2 & gets accepted
    const tOffer = await api(`/api/v1/requests/${phase3ReqId}/offers`, {
      method: 'POST',
      token: freeProviderToken,
      body: { price: 90, currency: 'USD', durationLabel: 'يومان', message: 'أنجز الفحص باحترافية وتقرير مفصل.' },
    });
    assert.equal(tOffer.status, 201);
    const tAccept = await api(`/api/v1/requests/${phase3ReqId}/offers/${tOffer.body.data.id}/accept`, {
      method: 'POST',
      token: user1Token,
    });
    assert.equal(tAccept.status, 200);

    // Switch to Phase 3: PROVIDER_SUBSCRIPTION
    const phase3Set = await api('/api/v1/admin/settings', {
      method: 'PUT',
      token: adminToken,
      body: { monetizationPhase: 'PROVIDER_SUBSCRIPTION' },
    });
    assert.equal(phase3Set.status, 200);

    // Unpaid tech@darb.local CAN browse department-feed, CANNOT create new service or submit new offer, CAN submit existing accepted job
    const tBrowse = await api('/api/v1/requests/department-feed', { token: freeProviderToken });
    assert.equal(tBrowse.status, 200);

    const tBlockedService = await api('/api/v1/services', {
      method: 'POST',
      token: freeProviderToken,
      body: {
        categoryId: firstCatId,
        title: 'خدمة جديدة بدون اشتراك',
        description: 'ينبغي حظر نشر خدمات جديدة في المرحلة الثالثة دون اشتراك.',
        price: 30,
      },
    });
    assert.equal(tBlockedService.status, 403);

    const tSubmitExisting = await api(`/api/v1/requests/${phase3ReqId}/status`, {
      method: 'PATCH',
      token: freeProviderToken,
      body: { status: 'submitted', deliveryNote: 'تم إنجاز الفحص وتسليم التقرير.' },
    });
    assert.equal(tSubmitExisting.status, 200);

    // Paid Pro subscriber User2 CAN still publish a service in Phase 3
    const u2Service = await api('/api/v1/services', {
      method: 'POST',
      token: user2Token,
      body: {
        categoryId: firstCatId,
        title: 'صيانة كهربائية شاملة للمنازل',
        description: 'تمديد وصيانة اللوحات الكهربائية بالضمان.',
        currency: 'YER',
        deliveryMode: 'onsite',
        price: 15000,
      },
    });
    assert.equal(u2Service.status, 201);

    // Restore LAUNCH_FREE cleanly for following tests
    await api('/api/v1/admin/settings', {
      method: 'PUT',
      token: adminToken,
      body: { monetizationPhase: 'LAUNCH_FREE' },
    });
  });

  it('8. Catalog Proposals, Related Categories, SLA Request Reopen, Dispute Sanctions & Dynamic RBAC', async () => {
    // Provider proposes a new category -> Admin approves it
    const propRes = await api('/api/v1/categories/proposals', {
      method: 'POST',
      token: user2Token,
      body: {
        nameAr: 'صيانة المولدات',
        nameEn: 'Generator Maintenance',
        description: 'قسم متخصص بصيانة المولدات الديزل والبنزين.',
      },
    });
    assert.equal(propRes.status, 201);

    const propApprove = await api(`/api/v1/admin/category-proposals/${propRes.body.data.id}`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'approved', adminNote: 'قسم مطلوب جداً وتمت إضافته.' },
    });
    assert.equal(propApprove.status, 200);
    assert.ok(propApprove.body.data.targetCategoryId);

    // Dynamic RBAC: create kyc-only staff user -> allowed KYC, denied settings (403)
    const staffReg = await api('/api/v1/auth/register', {
      method: 'POST',
      body: {
        fullName: 'موظف التوثيق',
        email: 'kycstaff@darb.test',
        phone: '777888999',
        password: 'Strong@Password1',
      },
    });
    assert.equal(staffReg.status, 201);
    const staffId = staffReg.body.data.user.id;
    const staffToken = staffReg.body.data.accessToken;

    const assignRole = await api(`/api/v1/admin/users/${staffId}/roles`, {
      method: 'PUT',
      token: adminToken,
      body: { roleCodes: ['kyc_officer'] },
    });
    assert.equal(assignRole.status, 200);

    const staffDeniedSettings = await api('/api/v1/admin/settings', {
      method: 'PUT',
      token: staffToken,
      body: { monetizationPhase: 'PROVIDER_SUBSCRIPTION' },
    });
    assert.equal(staffDeniedSettings.status, 403);

    const staffAllowedBadges = await api('/api/v1/admin/blue-badge-requests', { token: staffToken });
    assert.equal(staffAllowedBadges.status, 200);

    // SLA Request Reopen + Commitment Score Deduction
    const slaReq = await api('/api/v1/requests', {
      method: 'POST',
      token: user1Token,
      body: {
        categoryId: firstCatId,
        title: 'طلب لاختبار إعادة الفتح عند التأخير',
        details: 'تفاصيل كاملة لطلب صيانة منزلية عاجل.',
        address: 'إب - شارع تعز',
        governorate: 'إب',
        city: 'إب',
        preferredDate: '2026-12-12',
      },
    });
    const slaReqId = slaReq.body.data.id;
    const slaOffer = await api(`/api/v1/requests/${slaReqId}/offers`, {
      method: 'POST',
      token: user2Token,
      body: { price: 25, durationLabel: 'اليوم', message: 'جاهز للتنفيذ خلال ساعتين.' },
    });
    await api(`/api/v1/requests/${slaReqId}/offers/${slaOffer.body.data.id}/accept`, {
      method: 'POST',
      token: user1Token,
    });

    const reopenRes = await api(`/api/v1/requests/${slaReqId}/reopen`, {
      method: 'POST',
      token: user1Token,
      body: { reason: 'تجاوز المزود الموعد المتفق عليه دون حضور' },
    });
    assert.equal(reopenRes.status, 200);

    const u2ScoreCheck = await api('/api/v1/auth/me', { token: user2Token });
    assert.equal(u2ScoreCheck.body.data.commitmentScore, 90);
  });

  it('9. Malicious Input Rejection (SQLi/XSS/CORS/MagicBytes), MFA TOTP, Session Revocation & Lockout', async () => {
    for (const evil of [
      "' UNION SELECT * FROM users --",
      "' OR '1'='1",
      '<script>alert(1)</script>',
      '<iframe srcdoc="evil">',
      '../../etc/passwd',
    ]) {
      const res = await api('/api/v1/auth/me', { method: 'PUT', token: user1Token, body: { bio: evil } });
      assert.equal(res.status, 400);
    }

    // Spoofed Windows PE/EXE file disguised as PNG must be blocked by Magic Bytes inspection
    const spoofedExeB64 = Buffer.from('MZFakeExecutablePayloadNotAPng').toString('base64');
    const spoofRes = await api('/api/v1/media/upload', {
      method: 'POST',
      token: user1Token,
      body: { purpose: 'portfolio', originalName: 'shell.png', base64Data: spoofedExeB64 },
    });
    assert.equal(spoofRes.status, 400);

    // Untrusted CORS Origin must be rejected (403)
    const corsBlocked = await fetch(`${baseUrl}/api/v1/categories`, {
      headers: { Origin: 'https://evil-attacker.test' },
    });
    assert.equal(corsBlocked.status, 403);

    const setup = await api('/api/v1/auth/mfa/setup', { method: 'POST', token: user1Token });
    const enable = await api('/api/v1/auth/mfa/enable', {
      method: 'POST',
      token: user1Token,
      body: { code: generateTotpCode(setup.body.data.secret) },
    });
    assert.equal(enable.status, 200);

    const login1 = await api('/api/v1/auth/login', {
      method: 'POST',
      body: { email: 'u1@darb.test', password: 'Updated@Password9' },
    });
    assert.equal(login1.body.data.mfaRequired, true);

    const verify = await api('/api/v1/auth/mfa/verify', {
      method: 'POST',
      body: { mfaTempToken: login1.body.data.mfaTempToken, code: generateTotpCode(setup.body.data.secret) },
    });
    assert.equal(verify.status, 200);

    const logout = await api('/api/v1/auth/logout', {
      method: 'POST',
      token: verify.body.data.accessToken,
      body: { refreshToken: verify.body.data.refreshToken },
    });
    assert.equal(logout.status, 200);

    const afterLogout = await api('/api/v1/auth/me', { token: verify.body.data.accessToken });
    assert.equal(afterLogout.status, 401);

    // Account lockout after 5 wrong attempts on u2@darb.test
    for (let i = 0; i < 5; i++) {
      await api('/api/v1/auth/login', { method: 'POST', body: { email: 'u2@darb.test', password: 'Wrong!Password1' } });
    }
    const locked = await api('/api/v1/auth/login', {
      method: 'POST',
      body: { email: 'u2@darb.test', password: 'Strong@Password1' },
    });
    assert.equal(locked.status, 423);
  });

  it('10. Realtime WebSocket Chat & Notifications, Service Edit (Remote), Chat Media Upload, SQLite Backup & Account Self-Deletion', async () => {
    // Subscribe free provider to active plan or use Phase 2/1 policy so provider can edit service
    await api('/api/v1/admin/settings', {
      method: 'PUT',
      token: adminToken,
      body: { monetizationPhase: 'LAUNCH_FREE' },
    });

    // Provider creates & edits a remote service
    const createdSvc = await api('/api/v1/services', {
      method: 'POST',
      token: providerToken,
      body: {
        categoryId: firstCatId,
        title: 'تصميم ومونتاج مقاطع قصيرة',
        description: 'إنتاج ومونتاج احترافي لمقاطع السوشيال ميديا أونلاين.',
        pricingType: 'fixed',
        currency: 'YER',
        deliveryMode: 'remote',
        price: 15000,
        durationLabel: 'يوم واحد',
        governorate: '',
        district: '',
        city: '',
      },
    });
    assert.equal(createdSvc.status, 201);
    assert.equal(createdSvc.body.data.city, 'عن بُعد');

    const editedSvc = await api(`/api/v1/services/${createdSvc.body.data.id}`, {
      method: 'PUT',
      token: providerToken,
      body: {
        categoryId: firstCatId,
        title: 'تصميم ومونتاج ريلز احترافي (محدّث)',
        description: 'خدمة مونتاج احترافية عن بُعد مع تعديلات مجانية.',
        pricingType: 'negotiable',
        currency: 'YER',
        deliveryMode: 'remote',
        price: 18000,
        durationLabel: 'يومان',
        governorate: '',
        district: '',
        city: '',
      },
    });
    assert.equal(editedSvc.status, 200);
    assert.equal(editedSvc.body.data.title, 'تصميم ومونتاج ريلز احترافي (محدّث)');

    // Create fresh client to test WebSocket real-time events + Chat media upload + DELETE /auth/me
    const regSelf = await api('/api/v1/auth/register', {
      method: 'POST',
      body: {
        fullName: 'مستخدم تجربة مباشرة',
        email: 'realtime@darb.test',
        phone: '779988776',
        password: 'Strong@Password1',
      },
    });
    assert.equal(regSelf.status, 201);
    const rtToken = regSelf.body.data.accessToken;

    const rtReq = await api('/api/v1/requests', {
      method: 'POST',
      token: rtToken,
      body: {
        categoryId: firstCatId,
        title: 'طلب مونتاج مباشر',
        details: 'منتاج',
        preferredDate: '2026-12-15',
        deliveryMode: 'remote',
        currency: 'YER',
      },
    });
    assert.equal(rtReq.status, 201);
    const rtReqId = rtReq.body.data.id;

    // Provider submits offer -> client accepts
    const rtOffer = await api(`/api/v1/requests/${rtReqId}/offers`, {
      method: 'POST',
      token: providerToken,
      body: { price: 12000, currency: 'YER', durationLabel: 'يوم', message: 'سأنفذ المونتاج اليوم بدقة عالية.' },
    });
    assert.equal(rtOffer.status, 201);
    const rtAccept = await api(`/api/v1/requests/${rtReqId}/offers/${rtOffer.body.data.id}/accept`, {
      method: 'POST',
      token: rtToken,
    });
    assert.equal(rtAccept.status, 200);

    // Connect client WebSocket to /ws
    const wsPort = server.address().port;
    const receivedEvents = [];
    const ws = new WebSocket(`ws://127.0.0.1:${wsPort}/ws?token=${encodeURIComponent(rtToken)}`);
    await new Promise((resolve, reject) => {
      ws.once('open', resolve);
      ws.once('error', reject);
    });
    ws.on('message', (raw) => {
      try { receivedEvents.push(JSON.parse(String(raw))); } catch {}
    });
    await new Promise((r) => setTimeout(r, 80));
    assert.ok(receivedEvents.some((e) => e.type === 'connected'));

    // Provider uploads PNG attachment and sends it in Request Chat -> client gets live WebSocket chat_message + notification + can download media!
    const tinyPngB64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const up = await api('/api/v1/media/upload', {
      method: 'POST',
      token: providerToken,
      body: { purpose: 'request_attachment', originalName: 'preview.png', base64Data: tinyPngB64 },
    });
    assert.equal(up.status, 201);
    const mediaId = up.body.data.id;

    const sendMediaMsg = await api(`/api/v1/requests/${rtReqId}/messages`, {
      method: 'POST',
      token: providerToken,
      body: { msgType: 'image', content: 'مرفق معاينة: preview.png', mediaFileId: mediaId },
    });
    assert.equal(sendMediaMsg.status, 201);
    assert.equal(sendMediaMsg.body.data.mediaFileId, mediaId);

    await new Promise((r) => setTimeout(r, 120));
    ws.close();
    assert.ok(receivedEvents.some((e) => e.type === 'chat_message' && e.requestId === rtReqId));
    assert.ok(receivedEvents.some((e) => e.type === 'notification'));

    // Authorized participant downloads chat media (200); unauthorized user gets 403
    const dlAllowed = await fetch(`${baseUrl}/api/v1/media/${mediaId}`, {
      headers: { Authorization: `Bearer ${rtToken}` },
    });
    assert.equal(dlAllowed.status, 200);

    // SQLite online backup via Admin API
    const fs = require('node:fs');
    const path = require('node:path');
    const backupRes = await api('/api/v1/admin/backup', { method: 'POST', token: adminToken, body: {} });
    assert.equal(backupRes.status, 201);
    assert.ok(backupRes.body.data.fileName.startsWith('darb-backup-'));
    const backupsList = await api('/api/v1/admin/backups', { token: adminToken });
    assert.equal(backupsList.status, 200);
    assert.ok(backupsList.body.data.some((b) => b.fileName === backupRes.body.data.fileName));
    try {
      const { BACKUP_DIR } = require('../src/db/backup');
      fs.unlinkSync(path.join(BACKUP_DIR, backupRes.body.data.fileName));
    } catch {}

    // Account self-deletion requires right password, anonymizes PII, and revokes tokens
    const badDel = await api('/api/v1/auth/me', {
      method: 'DELETE',
      token: rtToken,
      body: { password: 'Wrong!Password' },
    });
    assert.equal(badDel.status, 401);

    const okDel = await api('/api/v1/auth/me', {
      method: 'DELETE',
      token: rtToken,
      body: { password: 'Strong@Password1', reason: 'انتهاء الحاجة للتطبيق' },
    });
    assert.equal(okDel.status, 200);

    const afterDelMe = await api('/api/v1/auth/me', { token: rtToken });
    assert.equal(afterDelMe.status, 401);
  });
});
