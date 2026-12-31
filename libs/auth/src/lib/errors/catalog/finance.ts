import type { ErrorNamespace } from './types';

/** Family accounts, checkout and receipts (LOC-001-S13). Errors only staff can get are still Spanish (S20). */
export const FINANCE_ERRORS = {
  // Who may see what
  denied: {
    es: 'No tienes acceso a las finanzas de esta organización',
    en: 'You don’t have access to this organization’s finances',
  },
  accountDenied: { es: 'No tienes acceso a esta cuenta', en: 'You don’t have access to this account' },
  accountNotFound: { es: 'Cuenta no encontrada', en: 'Account not found' },
  paymentNotFound: { es: 'Pago no encontrado', en: 'Payment not found' },

  // Checkout
  cardExpired: { es: 'La tarjeta está vencida', en: 'The card has expired' },
  attemptUsed: { es: 'Este intento de pago ya fue usado', en: 'This payment attempt has already been used' },
  checkoutEmpty: { es: 'Selecciona al menos un cargo', en: 'Choose at least one charge' },
  checkoutMinimum: { es: 'El pago mínimo en línea es 1.00', en: 'The minimum online payment is 1.00' },
  checkoutOnePartial: { es: 'Solo un cargo puede pagarse en parte', en: 'Only one charge can be partly paid' },
  checkoutForeignCharge: { es: 'Los cargos deben ser de tu cuenta', en: 'The charges must be from your account' },
  checkoutAlreadyPaid: { es: 'Uno de los cargos ya fue pagado', en: 'One of the charges has already been paid' },
  checkoutRepeated: { es: 'Un cargo aparece más de una vez', en: 'A charge is listed more than once' },
  checkoutCancelled: { es: 'Uno de los cargos fue cancelado', en: 'One of the charges was cancelled' },
  checkoutLineInvalid: { es: 'Cada monto debe ser mayor que cero', en: 'Each amount must be more than zero' },

  // Voiding a payment
  voidReasonRequired: { es: 'Indica el motivo de la anulación', en: 'Give the reason for voiding the payment' },
  paymentAlreadyVoided: { es: 'El pago ya está anulado', en: 'The payment has already been voided' },
  paymentNotCompleted: { es: 'Solo se anulan pagos completados', en: 'Only completed payments can be voided' },
  paymentCreditUsed: {
    es: 'El saldo a favor de este pago ya fue usado',
    en: 'The credit balance from this payment has already been used',
  },

  // Why a card was declined
  cardDeclined: { es: 'Tarjeta rechazada', en: 'Card declined' },
  insufficientFunds: { es: 'Fondos insuficientes', en: 'Insufficient funds' },
  paymentDeclined: { es: 'Pago rechazado', en: 'Payment declined' },
} satisfies ErrorNamespace;
