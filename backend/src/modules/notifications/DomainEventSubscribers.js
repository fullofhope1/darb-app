const { domainEventBus } = require('../../shared/kernel/DomainEventBus');
const { createNotification } = require('../../services/notificationService');

let registered = false;

function registerNotificationSubscribers() {
  if (registered) return;
  registered = true;

  domainEventBus.subscribe('BLUE_BADGE_DECIDED', ({ userId, status, note }) => {
    createNotification({
      userId,
      title: 'تحديث طلب الشارة الزرقاء ✓',
      body:
        status === 'active'
          ? 'تهانينا! تم تفعيل الشارة الزرقاء الموثّقة في حسابك.'
          : `تم رفض أو سحب الشارة الزرقاء: ${note || 'يرجى مراجعة الملاحظات الإدارية.'}`,
      type: 'blue_badge',
    });
  });

  domainEventBus.subscribe('PAYMENT_DECIDED', ({ userId, purpose, approved, reviewNote }) => {
    const label = purpose === 'blue_badge' ? 'طلب الشارة الزرقاء' : 'الاشتراك';
    createNotification({
      userId,
      title: approved ? `تم اعتماد دفع ${label}` : `تم رفض إيصال دفع ${label}`,
      body: approved
        ? `تمت مراجعة واعتماد ${label} وتفعيله في حسابك بنجاح.`
        : `تعذر اعتماد إيصال الدفع: ${reviewNote || 'يرجى التحقق من المرجع والمحاولة.'}`,
      type: 'payment_decision',
    });
  });

  domainEventBus.subscribe('PROPOSAL_DECIDED', ({ userId, status, nameAr, adminNote }) => {
    createNotification({
      userId,
      title: 'قرار الإدارة حول مقترح القسم الجديد',
      body:
        status === 'approved'
          ? `تمت الموافقة وإضافة قسم (${nameAr}) إلى قائمة أقسام المنصة.`
          : `تم تحديث مقترح (${nameAr}) إلى: ${status}. ${adminNote || ''}`,
      type: 'category_proposal',
    });
  });

  domainEventBus.subscribe('REFERRAL_REWARDED', ({ referrerId }) => {
    createNotification({
      userId: referrerId,
      title: 'مكافأة إحالة جديدة!',
      body: 'أكمل أحد المدعوين عبر رابط إحالتك أول تفعيل أو باقة — تم إضافة مكافأة الإحالة لحسابك.',
      type: 'referral_reward',
    });
  });

  domainEventBus.subscribe('DISPUTE_RESOLVED', ({ userId, requestId, action, note }) => {
    createNotification({
      userId,
      title: 'قرار الإدارة بشأن النزاع',
      body: `تمت معالجة النزاع على الطلب #${requestId} (الإجراء: ${action}). ${note || ''}`,
      type: 'dispute_resolved',
      referenceId: requestId,
    });
  });
}

module.exports = { registerNotificationSubscribers };
