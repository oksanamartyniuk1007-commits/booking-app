// Шаблони ніш: при реєстрації бізнес обирає нішу — і одразу отримує типові послуги й налаштування.

export interface ServiceTemplate {
  name: string;
  description?: string;
  duration_min: number;
  buffer_min?: number;
  price: number | null;
  prepay_mode?: 'none' | 'fixed' | 'percent' | 'full';
  prepay_value?: number;
  prepay_new_only?: boolean;
  booking_mode?: 'instant' | 'request';
}

export interface NicheTemplate {
  key: string;
  label: string;
  emoji: string;
  booking_mode: 'instant' | 'request';
  staffTitle: string;
  services: ServiceTemplate[];
  formFields: { label: string; kind: 'text' | 'textarea' | 'checkbox'; required?: boolean }[];
}

export const NICHES: NicheTemplate[] = [
  {
    key: 'dental',
    label: 'Стоматологія',
    emoji: '🦷',
    booking_mode: 'instant',
    staffTitle: 'Лікар-стоматолог',
    services: [
      { name: 'Консультація', duration_min: 30, buffer_min: 10, price: 400 },
      { name: 'Професійна гігієна', duration_min: 60, buffer_min: 15, price: 1800 },
      { name: 'Лікування карієсу', duration_min: 60, buffer_min: 15, price: null, booking_mode: 'request' },
      { name: 'Відбілювання', duration_min: 90, buffer_min: 15, price: 6000, prepay_mode: 'percent', prepay_value: 20 },
    ],
    formFields: [
      { label: 'Що турбує?', kind: 'textarea' },
      { label: 'Перший візит до нас', kind: 'checkbox' },
    ],
  },
  {
    key: 'nails',
    label: 'Манікюр / педикюр',
    emoji: '💅',
    booking_mode: 'instant',
    staffTitle: 'Майстер манікюру',
    services: [
      { name: 'Манікюр з покриттям', duration_min: 90, buffer_min: 15, price: 650, prepay_mode: 'fixed', prepay_value: 200, prepay_new_only: true },
      { name: 'Манікюр без покриття', duration_min: 60, buffer_min: 10, price: 400 },
      { name: 'Нарощування', duration_min: 150, buffer_min: 15, price: 1100, prepay_mode: 'fixed', prepay_value: 300 },
      { name: 'Педикюр', duration_min: 90, buffer_min: 15, price: 750 },
    ],
    formFields: [],
  },
  {
    key: 'brows',
    label: 'Брови та вії',
    emoji: '👁️',
    booking_mode: 'instant',
    staffTitle: 'Бровіст',
    services: [
      { name: 'Корекція та фарбування брів', duration_min: 45, buffer_min: 10, price: 450 },
      { name: 'Ламінування брів', duration_min: 60, buffer_min: 10, price: 700 },
      { name: 'Нарощування вій', duration_min: 120, buffer_min: 15, price: 900, prepay_mode: 'fixed', prepay_value: 200, prepay_new_only: true },
    ],
    formFields: [],
  },
  {
    key: 'hair',
    label: 'Перукарня',
    emoji: '💇‍♀️',
    booking_mode: 'instant',
    staffTitle: 'Майстер-перукар',
    services: [
      { name: 'Жіноча стрижка', description: 'Консультація, миття голови, стрижка та легка укладка', duration_min: 60, buffer_min: 10, price: 650 },
      { name: 'Стрижка + укладка', description: 'Стрижка та об’ємна укладка феном або праскою', duration_min: 90, buffer_min: 10, price: 900 },
      { name: 'Укладка', description: 'Святкова або повсякденна укладка', duration_min: 45, buffer_min: 10, price: 500 },
      { name: 'Чоловіча стрижка', duration_min: 40, buffer_min: 5, price: 400 },
      { name: 'Дитяча стрижка', description: 'Для дітей до 12 років', duration_min: 30, buffer_min: 5, price: 350 },
      { name: 'Фарбування в один тон', description: 'Ціна залежить від довжини та густоти волосся', duration_min: 120, buffer_min: 15, price: null, booking_mode: 'request' },
      { name: 'Складне фарбування', description: 'Балаяж, airtouch, мелірування — після консультації', duration_min: 240, buffer_min: 15, price: null, booking_mode: 'request' },
      { name: 'Догляд і відновлення', description: 'Глибоке живлення та відновлення волосся', duration_min: 60, buffer_min: 10, price: 800 },
    ],
    formFields: [{ label: 'Довжина волосся / побажання', kind: 'text' }],
  },
  {
    key: 'barber',
    label: 'Барбершоп',
    emoji: '💈',
    booking_mode: 'instant',
    staffTitle: 'Барбер',
    services: [
      { name: 'Чоловіча стрижка', duration_min: 45, buffer_min: 5, price: 500 },
      { name: 'Стрижка + борода', duration_min: 75, buffer_min: 5, price: 750 },
      { name: 'Оформлення бороди', duration_min: 30, buffer_min: 5, price: 350 },
    ],
    formFields: [],
  },
  {
    key: 'massage',
    label: 'Масаж',
    emoji: '💆',
    booking_mode: 'instant',
    staffTitle: 'Масажист',
    services: [
      { name: 'Класичний масаж спини', duration_min: 45, buffer_min: 15, price: 700 },
      { name: 'Загальний масаж', duration_min: 90, buffer_min: 15, price: 1200, prepay_mode: 'percent', prepay_value: 30 },
    ],
    formFields: [{ label: 'Протипоказання / побажання', kind: 'textarea' }],
  },
  {
    key: 'tutor',
    label: 'Репетитор / заняття',
    emoji: '📚',
    booking_mode: 'instant',
    staffTitle: 'Викладач',
    services: [
      { name: 'Пробне заняття', duration_min: 30, price: 0 },
      { name: 'Індивідуальне заняття', duration_min: 60, price: 500, prepay_mode: 'full' },
    ],
    formFields: [{ label: 'Клас / рівень', kind: 'text', required: true }],
  },
  {
    key: 'other',
    label: 'Інше',
    emoji: '📅',
    booking_mode: 'instant',
    staffTitle: 'Спеціаліст',
    services: [{ name: 'Консультація', duration_min: 60, price: null }],
    formFields: [],
  },
];
