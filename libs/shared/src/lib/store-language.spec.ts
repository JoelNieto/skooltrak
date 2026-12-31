import {
  deliveryGroups,
  groupByChild,
  nextSteps,
  noMethodsText,
  paymentFailedText,
  paymentMethodHint,
  PAYMENT_FAILED_TEXT,
  PAYMENT_METHOD_HINT,
} from './store-buying';
import {
  buyerPaymentText,
  buyerStatusText,
  deliveryText,
  forText,
  lowStockNote,
  ORDER_STATUS_LABEL,
  orderForText,
  orderStatusLabel,
  paymentMethodLabel,
  PAYMENT_METHOD_LABEL,
  storePickupText,
} from './store-format';

/** LOC-001-S14: the shared store wording takes a language; without one it writes what it wrote before. */
describe('store wording by language', () => {
  const statuses = ['PENDING', 'CONFIRMED', 'PROCESSING', 'READY', 'DELIVERED', 'CANCELLED'] as const;
  const payment = (paymentStatus: string, paymentMethod: string, status = 'PENDING') =>
    ({ status, paymentStatus, paymentMethod }) as never;
  const payments = [
    payment('PAID', 'CARD'),
    payment('REFUNDED', 'CARD', 'CANCELLED'),
    payment('PENDING', 'CARD', 'CANCELLED'),
    payment('PENDING', 'FAMILY_ACCOUNT'),
    payment('PENDING', 'COUNTER'),
    payment('FAILED', 'CARD'),
  ];
  const lines = [
    { studentId: 'ana', student: { firstName: 'Ana' } },
    { studentId: null, student: null },
  ];
  const options = {
    children: [{ id: 'ana', firstName: 'Ana', classGroupName: '7°A', deliveryMethods: ['CLASSROOM', 'PICKUP'] }],
    selfDeliveryMethods: [],
    pickupLocation: 'Biblioteca',
    pickupHours: '7 a 8',
  } as never;

  /** Every helper's answers, written with `language` as the last argument (or none). */
  const all = (...language: [] | ['es'] | ['en']) => ({
    statuses: statuses.map((s) => orderStatusLabel(s, ...language)),
    methods: (['FAMILY_ACCOUNT', 'CARD', 'COUNTER'] as const).map((m) => [
      paymentMethodLabel(m, ...language),
      paymentMethodHint(m, ...language),
    ]),
    payments: payments.map((p) => buyerPaymentText(p, ...language)),
    classroomReady: buyerStatusText({ status: 'READY', deliveryMethod: 'CLASSROOM' }, ...language),
    delivery: [
      deliveryText({ deliveryMethod: 'PICKUP' }, ...language),
      deliveryText({ deliveryMethod: 'CLASSROOM' }, ...language),
      deliveryText({ deliveryMethod: 'CLASSROOM', classGroupName: '7°A' }, ...language),
      deliveryText({ deliveryMethod: 'DIGITAL' }, ...language),
    ],
    for: [orderForText({ studentName: 'Ana' }, ...language), orderForText({}, ...language), forText(null, ...language)],
    stock: [1, 3].flatMap((n) => [
      lowStockNote(n, 'M', false, ...language),
      lowStockNote(n, 'Única', true, ...language),
    ]),
    pickup: [
      storePickupText({ pickupEnabled: true }, ...language),
      storePickupText({ pickupEnabled: true, pickupHours: '7' }, ...language),
      storePickupText({ pickupEnabled: true, pickupLocation: 'Kiosco' }, ...language),
    ],
    none: [noMethodsText(true, ...language), noMethodsText(false, ...language), paymentFailedText(...language)],
    steps: [
      nextSteps({ paymentStatus: 'PAID', paymentMethod: 'CARD', deliveryMethod: 'DIGITAL' }, ...language),
      nextSteps(
        { paymentStatus: 'PENDING', paymentMethod: 'FAMILY_ACCOUNT', deliveryMethod: 'CLASSROOM' },
        ...language,
      ),
      nextSteps(
        {
          paymentStatus: 'PENDING',
          paymentMethod: 'COUNTER',
          deliveryMethod: 'PICKUP',
          pickup: { enabled: true, hours: '7' },
        },
        ...language,
      ),
      nextSteps({ paymentStatus: 'PAID', paymentMethod: 'CARD' }, ...language),
    ],
    groups: groupByChild(lines, ...language).map((g) => g.title),
    deliveries: deliveryGroups(lines, options, {}, ...language).map((g) => [g.title, g.labels, g.blocked]),
  });

  it('writes Spanish without a language, exactly as the family app and the administration read it', () => {
    expect(all()).toEqual(all('es'));
    expect(all()).toEqual({
      statuses: ['Nuevo', 'Nuevo', 'Preparando', 'Listo para retirar', 'Entregado', 'Cancelado'],
      methods: [
        ['Cuenta familiar', 'Se carga a tu cuenta familiar.'],
        ['Tarjeta', 'Pagas ahora con tu tarjeta.'],
        ['Pagar al retirar', 'Pagas cuando retires tu pedido.'],
      ],
      payments: [
        'Pagado',
        'Reembolsado',
        'Sin cobro',
        'Cargado a tu cuenta familiar',
        'Pagas al retirar',
        'Pago pendiente',
      ],
      classroomReady: 'Va a su salón',
      delivery: ['Retiro en la tienda', 'En su salón', 'En su salón · 7°A', 'Digital'],
      for: ['Para Ana', 'Para mí', 'Para mí'],
      stock: ['Quedan 1 en talla M.', 'Quedan 1 entradas.', 'Quedan 3 en talla M.', 'Quedan 3 entradas.'],
      pickup: ['Retiro en la escuela', 'Retiro en la escuela · 7', 'Retiro en Kiosco'],
      none: [
        'Las entradas digitales se pagan con tarjeta o cuenta familiar.',
        'No hay un método de pago disponible para ti en esta tienda.',
        'El pago no se completó. Puedes intentarlo de nuevo desde tu pedido.',
      ],
      steps: [
        ['Tus entradas ya están listas: guarda los códigos.', 'Pagado con tarjeta.'],
        [
          'Lo entregamos en su salón cuando esté listo.',
          'Se cargó a tu cuenta familiar. Puedes pagarlo desde Estado de cuenta.',
        ],
        ['Te avisaremos cuando esté listo para retirar en la tienda (7).', 'Pagas al retirarlo.'],
        ['Pagado con tarjeta.'],
      ],
      groups: ['Para Ana', 'Para mí'],
      deliveries: [
        [
          'Para Ana',
          { CLASSROOM: 'En su salón · 7°A', PICKUP: 'Retiro en la tienda · Biblioteca (7 a 8)' },
          'Retiro en la tienda no está disponible para Ana',
        ],
        [
          'Para mí',
          { CLASSROOM: 'En su salón · ', PICKUP: 'Retiro en la tienda · Biblioteca (7 a 8)' },
          'Retiro en la tienda no está disponible para ti',
        ],
      ],
    });
    expect(ORDER_STATUS_LABEL.READY).toBe('Listo para retirar');
    expect(PAYMENT_METHOD_LABEL.CARD).toBe('Tarjeta');
    expect(PAYMENT_METHOD_HINT.CARD).toBe('Pagas ahora con tu tarjeta.');
    expect(PAYMENT_FAILED_TEXT).toBe('El pago no se completó. Puedes intentarlo de nuevo desde tu pedido.');
  });

  it('writes English, with names, sizes, groups and places as written', () => {
    expect(all('en')).toEqual({
      statuses: ['New', 'New', 'Preparing', 'Ready for pickup', 'Delivered', 'Canceled'],
      methods: [
        ['Family account', 'It’s charged to your family account.'],
        ['Card', 'You pay now with your card.'],
        ['Pay at pickup', 'You pay when you pick up your order.'],
      ],
      payments: [
        'Paid',
        'Refunded',
        'No charge',
        'Charged to your family account',
        'You pay at pickup',
        'Payment pending',
      ],
      classroomReady: 'Going to their classroom',
      delivery: ['Pickup at the store', 'To their classroom', 'To their classroom · 7°A', 'Digital'],
      for: ['For Ana', 'For me', 'For me'],
      stock: ['Only 1 left in size M.', 'Only 1 ticket left.', 'Only 3 left in size M.', 'Only 3 tickets left.'],
      pickup: ['Pickup at the school', 'Pickup at the school · 7', 'Pickup at Kiosco'],
      none: [
        'Digital tickets are paid by card or family account.',
        'There’s no payment method for you in this store.',
        'The payment didn’t go through. You can try again from your order.',
      ],
      steps: [
        ['Your tickets are ready: save the codes.', 'Paid by card.'],
        [
          'We’ll deliver it to their classroom when it’s ready.',
          'It was charged to your family account. You can pay it from Account statement.',
        ],
        ['We’ll tell you when it’s ready for pickup at the store (7).', 'You pay when you pick it up.'],
        ['Paid by card.'],
      ],
      groups: ['For Ana', 'For me'],
      deliveries: [
        [
          'For Ana',
          { CLASSROOM: 'To their classroom · 7°A', PICKUP: 'Pickup at the store · Biblioteca (7 a 8)' },
          'Pickup at the store isn’t available for Ana',
        ],
        [
          'For me',
          { CLASSROOM: 'To their classroom · ', PICKUP: 'Pickup at the store · Biblioteca (7 a 8)' },
          'Pickup at the store isn’t available for you',
        ],
      ],
    });
  });
});
