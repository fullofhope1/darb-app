const { ValidationError } = require('./DomainError');

const SUPPORTED_CURRENCIES = ['YER', 'SAR', 'USD'];

class Money {
  constructor(amount, currency = 'USD') {
    const parsed = Number(amount);
    if (!Number.isFinite(parsed) || parsed < 0) {
      throw new ValidationError('المبلغ المالي يجب أن يكون رقماً غير سالب.', 'INVALID_MONEY_AMOUNT');
    }
    const normCurrency = String(currency || 'USD').trim().toUpperCase();
    if (!SUPPORTED_CURRENCIES.includes(normCurrency)) {
      throw new ValidationError(
        `العملة غير مدعومة. العملات المعتمدة هي: ${SUPPORTED_CURRENCIES.join(', ')}`,
        'UNSUPPORTED_CURRENCY'
      );
    }
    this.amount = Math.round(parsed * 100) / 100;
    this.currency = normCurrency;
    Object.freeze(this);
  }

  static isSupported(currency) {
    return SUPPORTED_CURRENCIES.includes(String(currency || '').trim().toUpperCase());
  }

  applyDiscount({ type, value }) {
    const discountVal = Number(value || 0);
    if (discountVal <= 0) return this;
    let next = this.amount;
    if (type === 'percent') {
      next = this.amount * Math.max(0, 1 - discountVal / 100);
    } else if (type === 'fixed') {
      next = Math.max(0, this.amount - discountVal);
    }
    return new Money(next, this.currency);
  }

  toJSON() {
    return { amount: this.amount, currency: this.currency };
  }
}

module.exports = {
  Money,
  SUPPORTED_CURRENCIES,
};
