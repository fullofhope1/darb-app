const { ValidationError } = require('../../../shared/kernel/DomainError');

/**
 * PaymentGatewayPort defines the unified interface for:
 *  - ManualTransferAdapter (Kuraimi / OneCash / Jawali / Al-Najm manual transfer receipt verification)
 *  - DirectWalletGatewayAdapter (Ready for live Yemeni merchant wallet API integration once merchant credentials are supplied)
 */
class ManualTransferAdapter {
  async initiate({ paymentRef, receiptMediaId }) {
    if (!paymentRef && !receiptMediaId) {
      throw new ValidationError(
        'يرجى إدخال رقم الحوالة/المرجع أو إرفاق صورة سند التحويل للمراجعة المالية.',
        'MISSING_TRANSFER_PROOF'
      );
    }
    return {
      status: 'pending',
      gatewayStatus: 'AWAITING_FINANCE_REVIEW',
    };
  }
}

class DirectWalletGatewayAdapter {
  constructor(providerName) {
    this.providerName = providerName;
  }

  async initiate() {
    throw new ValidationError(
      `الربط المباشر مع (${this.providerName}) مهيأ برمجياً ويتطلب تفعيل مفاتيح التاجر الرسمية في البيئة الإنتاجية. يمكنك استخدام التحويل اليدوي حالياً.`,
      'WALLET_API_NOT_CONFIGURED'
    );
  }
}

function getPaymentAdapter(method) {
  switch (method) {
    case 'manual_transfer':
      return new ManualTransferAdapter();
    case 'onecash_api':
      return new DirectWalletGatewayAdapter('OneCash API');
    case 'jawali_api':
      return new DirectWalletGatewayAdapter('Jawali API');
    case 'kuraimi_api':
      return new DirectWalletGatewayAdapter('Kuraimi Express API');
    default:
      throw new ValidationError('طريقة الدفع غير مدعومة.', 'UNSUPPORTED_PAYMENT_METHOD');
  }
}

module.exports = {
  ManualTransferAdapter,
  DirectWalletGatewayAdapter,
  getPaymentAdapter,
};
