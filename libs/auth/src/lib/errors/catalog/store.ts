import type { ErrorNamespace } from './types';

/**
 * The school store (LOC-001-S14): what a buyer can be told. Errors only the store's administration gets are
 * still Spanish (S21).
 */
export const STORE_ERRORS = {
  // The store and who may use it
  organizationRequired: { es: 'Organización requerida.', en: 'An organization is required.' },
  unavailable: { es: 'Tienda no disponible.', en: "The store isn't available." },
  paused: { es: 'La tienda está en pausa.', en: 'The store is paused.' },
  notPaused: { es: 'La tienda no está en pausa.', en: "The store isn't paused." },
  schoolDenied: { es: 'Escuela no encontrada o sin acceso.', en: "School not found, or you don't have access." },
  notManager: { es: 'No eres encargado de esta tienda.', en: "You're not a manager of this store." },
  notAllowed: { es: 'No autorizado.', en: 'Not allowed.' },
  studentsCantBuy: { es: 'Los estudiantes no pueden comprar en la tienda.', en: "Students can't buy in the store." },
  notYourChild: {
    es: 'Ese estudiante no está vinculado a tu cuenta en esta escuela.',
    en: "That student isn't linked to your account at this school.",
  },

  // Products and cart
  productNotFound: { es: 'Producto no encontrado.', en: 'Product not found.' },
  productUnavailable: { es: 'Producto no disponible.', en: "The product isn't available." },
  sizeNotFound: { es: 'Variante no encontrada.', en: 'Size not found.' },
  cartItemNotFound: { es: 'Ítem no encontrado.', en: 'Item not found.' },
  cartEmpty: { es: 'El carrito está vacío.', en: 'Your cart is empty.' },
  stockShort: { es: 'Stock insuficiente para: {{ item }}', en: 'Not enough stock for: {{ item }}' },
  stockShortUnnamed: { es: 'Stock insuficiente para: el producto', en: 'Not enough stock for the product' },
  eventPassed: { es: 'El evento ya pasó.', en: 'The event has already passed.' },

  // Delivery
  noDeliveryFor: {
    es: 'No hay una forma de entrega disponible para {{ name }}.',
    en: "There's no delivery option for {{ name }}.",
  },
  noDeliveryForMe: { es: 'No hay una forma de entrega disponible para ti.', en: "There's no delivery option for you." },
  deliveryRequired: { es: 'Elige cómo recibir cada pedido.', en: 'Choose how to receive each order.' },
  deliveryMismatch: {
    es: 'La entrega no corresponde a ningún pedido del carrito.',
    en: "The delivery choice doesn't match any order in your cart.",
  },
  noteTooLong: { es: 'La nota admite hasta {{ max }} caracteres.', en: 'The note can be up to {{ max }} characters.' },

  // Payment
  noPaymentMethod: {
    es: 'No hay un método de pago disponible para ti en esta tienda.',
    en: "There's no payment method for you in this store.",
  },
  digitalPayment: {
    es: 'Las entradas digitales se pagan con tarjeta o cuenta familiar.',
    en: 'Digital tickets are paid by card or family account.',
  },
  noFamilyAccountFor: {
    es: 'Cuenta familiar no está disponible: {{ name }} no tiene cuenta en este colegio.',
    en: "Family account isn't available: {{ name }} doesn't have an account at this school.",
  },
  noFamilyAccountStudent: {
    es: 'Cuenta familiar no está disponible: Un estudiante no tiene cuenta en este colegio.',
    en: "Family account isn't available: a student doesn't have an account at this school.",
  },

  // Orders
  ordersRequired: { es: 'Elige los pedidos a pagar.', en: 'Choose the orders to pay.' },
  orderNotFound: { es: 'Pedido no encontrado.', en: 'Order not found.' },
  orderNotPayable: { es: 'Este pedido no se puede pagar.', en: "This order can't be paid." },
  orderInPreparation: { es: 'El pedido ya está en preparación.', en: 'The order is already being prepared.' },
  transitionDenied: { es: 'Cambio de estado no permitido.', en: "That status change isn't allowed." },
  chargePaid: {
    es: 'No se puede cancelar: el cargo ya fue pagado.',
    en: "It can't be canceled: the charge has already been paid.",
  },
} satisfies ErrorNamespace;
