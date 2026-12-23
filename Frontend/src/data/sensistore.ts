export type ProductCategory = 'android' | 'iphone'
export type CatalogFilter = 'all' | ProductCategory

export interface FeaturedPack {
  id: string
  title: string
  badge: string
  platformBadge: string
  priceInr: number
  subtitle: string
  description: string
  calibrationNote: string
  highlights: string[]
  imageSrc: string
  imageAlt: string
}

export interface ProductGuide {
  id: string
  title: string
  category: ProductCategory
  categoryLabel: string
  tierTag: string
  status: 'coming-soon'
  subtitle: string
  description: string
  calibrationNote: string
  slidersIncluded: string[]
  imageSrc: string
  imageAlt: string
}

export interface GuideStep {
  number: string
  title: string
  description: string
}

export interface BenefitItem {
  id: string
  title: string
  description: string
}

export interface FaqItem {
  id: string
  question: string
  answer: string
}

export interface PolicyDocument {
  id: 'terms' | 'privacy' | 'delivery' | 'disclaimer'
  title: string
  paragraphs: string[]
}

export const FEATURED_PRICE_INR = 50
export const GENERATOR_PRICE_INR = 30

export const NAV_LINKS = [
  { label: 'Guides', to: '/' as const, hash: 'catalog' },
  { label: 'Device Sensi', to: '/generator' as const, hash: undefined },
  { label: 'Search Your Device Sensi', to: '/' as const, hash: 'device-sensi' },
  { label: 'How It Works', to: '/' as const, hash: 'how-it-works' },
  { label: 'FAQ', to: '/' as const, hash: 'faq' },
]

export const FEATURED_PACK: FeaturedPack = {
  id: 'brazilian-sensi-all',
  title: 'Brazilian Sensi — All RAMs (Android & iPhone)',
  badge: 'FEATURED FLAGSHIP PACK',
  platformBadge: 'ANDROID ALL RAMS + IPHONE',
  priceInr: FEATURED_PRICE_INR,
  subtitle: 'Universal Manual Sensitivity Baseline PDF (2GB–12GB+ RAM & iOS)',
  description:
    'One structured Brazilian-style sensitivity reference PDF covering all Android RAM tiers (4GB, 6GB, 8GB, and above) plus iPhone touch-response baselines. Built for quick drag-style manual setup without clutter.',
  calibrationNote:
    'Manual in-game slider guide only — tune ±5 points for your screen size, refresh rate, and grip.',
  highlights: [
    'Covers Android (All RAMs) & iPhone',
    'General, Red Dot, 2x, 4x, Sniper & Free Look',
    'Clean single-PDF manual reference',
    'Zero APKs, scripts, or game file edits',
  ],
  imageSrc: '/images/hero-sensi.webp',
  imageAlt:
    'Two unbranded dark smartphones side by side on a carbon pedestal lit by vivid crimson volumetric beams and geometric reticle rings',
}

export const PRODUCTS: ProductGuide[] = [
  {
    id: 'android-4gb',
    title: 'Android 4GB RAM',
    category: 'android',
    categoryLabel: 'ANDROID',
    tierTag: '4GB RAM TIER',
    status: 'coming-soon',
    subtitle: 'Entry & Budget Android Baseline PDF',
    description:
      'Organized manual sensitivity values tailored as a steady starting point for 4GB RAM Android phones where consistent swipe pacing matters most.',
    calibrationNote:
      'Check the live store card for current availability and price.',
    slidersIncluded: ['General', 'Red Dot', '2x & 4x Scope', 'Sniper & Free Look'],
    imageSrc: '/images/thumb-android-4gb.webp',
    imageAlt:
      'Dark studio render of an unbranded matte-black Android smartphone on brushed slate with crimson circuit traces and a geometric crosshair glow',
  },
  {
    id: 'android-6gb',
    title: 'Android 6GB RAM',
    category: 'android',
    categoryLabel: 'ANDROID',
    tierTag: '6GB RAM TIER',
    status: 'coming-soon',
    subtitle: 'Mid-Range Android Baseline PDF',
    description:
      'Cleanly structured sensitivity numbers and scope-pacing notes formatted for 6GB RAM Android handsets across standard 60Hz and 90Hz displays.',
    calibrationNote:
      'Check the live store card for current availability and price.',
    slidersIncluded: ['General', 'Red Dot', '2x & 4x Scope', 'Sniper & Free Look'],
    imageSrc: '/images/thumb-android-6gb.webp',
    imageAlt:
      'Landscape gaming Android phone floating over carbon fiber framed by glowing crimson laser grid planes in a dark studio',
  },
  {
    id: 'android-8gb',
    title: 'Android 8GB RAM',
    category: 'android',
    categoryLabel: 'ANDROID',
    tierTag: '8GB RAM TIER',
    status: 'coming-soon',
    subtitle: 'High-Memory Android Baseline PDF',
    description:
      'Focused manual sensitivity chart for 8GB RAM Android devices, giving high-refresh-rate players an orderly baseline without cluttered web tables.',
    calibrationNote:
      'Check the live store card for current availability and price.',
    slidersIncluded: ['General', 'Red Dot', '2x & 4x Scope', 'Sniper & Free Look'],
    imageSrc: '/images/thumb-android-8gb.webp',
    imageAlt:
      'Bezel-less dark Android smartphone hovering over obsidian hexagonal armor plates encircled by crimson gyroscopic light rings',
  },
  {
    id: 'iphone',
    title: 'iPhone',
    category: 'iphone',
    categoryLabel: 'IPHONE',
    tierTag: 'IOS TIER',
    status: 'coming-soon',
    subtitle: 'iOS Touch-Response Baseline PDF',
    description:
      'Dedicated iOS sensitivity reference PDF covering all in-game sliders and manual calibration cues built specifically as a starting point for iPhone players.',
    calibrationNote:
      'Check the live store card for current availability and price.',
    slidersIncluded: ['General', 'Red Dot', '2x & 4x Scope', 'Sniper & Free Look'],
    imageSrc: '/images/thumb-iphone.webp',
    imageAlt:
      'Unbranded flat-edged dark titanium smartphone angled on reflective black obsidian glass with a sharp crimson edge highlight',
  },
]

export const GUIDE_STEPS: GuideStep[] = [
  {
    number: '01',
    title: 'Pick Pack or Device Generator',
    description:
      'Choose a product card to see its current price, then follow the checkout steps shown for that product.',
  },
  {
    number: '02',
    title: 'Pay with UPI',
    description:
      'Enter the device details, pay using UPI, and wait for the store owner to approve the payment. The custom profile then generates on the page.',
  },
  {
    number: '03',
    title: 'Get Structured Reference Values',
    description:
      'Every guide presents General, Red Dot, 2x, 4x, Sniper, and Free Look values in one clear reference layout.',
  },
  {
    number: '04',
    title: 'Apply Manually & Fine-Tune',
    description:
      'Enter the numbers into Free Fire MAX Settings yourself, then adjust ±5 points for your screen size, refresh rate, and drag style.',
  },
]

export const BENEFITS: BenefitItem[] = [
  {
    id: 'clarity',
    title: 'All RAMs & iPhone in One Pack',
    description:
      'Instead of hunting separate pages for 4GB, 6GB, 8GB, or iOS, the Brazilian Sensi card brings Android and iPhone starting baselines together.',
  },
  {
    id: 'manual-only',
    title: 'Downloadable Products & Manual Settings',
    description:
      'Guides contain manual slider references. Other files, including APKs, appear as separate product cards with their own descriptions and prices.',
  },
  {
    id: 'starting-point',
    title: 'Custom Device Model Sensi',
    description:
      'Because RAM alone ignores display size and hardware feel, our Generate Your Device Sensi page lets you enter your exact phone model for a custom profile.',
  },
  {
    id: 'flat-pricing',
    title: 'Clear product pricing',
    description:
      'Each product card shows the current price set for that item before checkout.',
  },
]

export const FAQS: FaqItem[] = [
  {
    id: 'faq-guarantees',
    question: 'Do these sensitivity guides guarantee headshots or win rates?',
    answer:
      'No. No sensitivity chart can guarantee headshots or match outcomes. Sensitivity is a personal starting baseline—your aim depends on practice, finger movement, screen size, refresh rate, and hardware behavior.',
  },
  {
    id: 'faq-security',
    question: 'Are APKs included with the sensitivity guides?',
    answer:
      'APK files, when offered, are shown as their own product cards and are not bundled with sensitivity guides. Check the seller, file details, and requested permissions before installing any app.',
  },
  {
    id: 'faq-brazilian',
    question: 'What is included in the Brazilian Sensi pack?',
    answer:
      'The Brazilian Sensi PDF covers Android RAM tiers and iPhone. After paying with UPI, upload a screenshot of the payment. The store owner reviews it manually; once approved, the download page unlocks.',
  },
  {
    id: 'faq-generator',
    question: 'How does the "Generate Your Device Sensi" page work?',
    answer:
      'On /generator, enter the phone model, RAM, refresh rate, and play style. Pay with UPI; after the store owner approves payment, the AI generated six slider values appear on the same order page.',
  },
]

export const POLICIES: Record<PolicyDocument['id'], PolicyDocument> = {
  terms: {
    id: 'terms',
    title: 'Terms & Conditions',
    paragraphs: [
      'SensiStore offers digital guides, device sensitivity profiles, APK files, and third-party product links as described on each product card. Review the product description, price, file type, and delivery method before ordering. The checkout amount is the amount for that order.',
      'Purchases are made at the buyer’s own risk. You are responsible for checking that a product suits your device, operating system, storage, and intended use. Keep a backup of important data and use a secure network and device.',
      'APK files are supplied by the store owner. Installing an APK can change your device and may involve security, compatibility, data-loss, or performance risks. Download or install only if you trust the file and accept those risks; check its source and requested permissions first. SensiStore does not promise that an APK will work on every device or remain compatible with future updates.',
      'Sensitivity values and device profiles are informational starting points only. They do not guarantee aim, rank, performance, or any particular result in a game. SensiStore is independent and is not affiliated with any game publisher or device maker.',
      'For paid orders, a UPI payment is not confirmed automatically. The store owner reviews the submitted payment screenshot and approves or rejects the order. Do not pay again while the first order is still under review. Keep your order link until delivery is complete.',
      'Once approved, a digital product is delivered by download or on-screen display. If a payment is approved but delivery fails, or the delivered file is corrupt or materially different from its description, contact the store with the order ID so the issue can be reviewed. Refunds and remedies remain subject to applicable law.',
      'Special-offer product prices are paid separately to the linked retailer; any SensiStore platform fee is displayed separately. Retailer listings, stock, delivery, and refunds are controlled by that retailer.',
      'Use the site lawfully. Do not attempt to disrupt checkout, access another customer’s order, or misuse files. Nothing in these terms removes consumer rights that cannot be waived under applicable law.',
    ],
  },
  privacy: {
    id: 'privacy',
    title: 'Privacy Notice',
    paragraphs: [
      'The store processes the payer name, selected product, order and payment status, device details when needed for a generator, and the payment screenshot you choose to upload. Never upload a UPI PIN, OTP, password, or unrelated private information.',
      'The screenshot is stored privately so the store owner can review the payment, then automatically deleted from file storage after 24 hours. Order status and basic order details may remain in the database for accounting, support, and fraud prevention; the screenshot itself is not retained there.',
      'Device model and settings are used to create the requested device profile. The store does not ask for card details or a typed UPI transaction reference. Data is shared with the hosting, database, and storage providers needed to operate the store.',
      'You may contact the store through its published support channel to ask about an order or personal data. Do not include payment credentials in support requests.',
    ],
  },
  delivery: {
    id: 'delivery',
    title: 'Delivery, Cancellation & Refunds',
    paragraphs: [
      'The checkout page shows the final amount. Free products are delivered without UPI checkout. A paid order remains pending until its screenshot is reviewed by the store owner.',
      'After approval, PDF and APK orders open a private download page; generator orders show the generated profile; special offers redirect to the retailer. Retry an interrupted download from the same order link.',
      'If payment was taken but the order was rejected, duplicated, or not delivered, contact the store through its published support channel with the order ID. The store will review the issue and arrange an appropriate resolution. Retailer purchases follow the retailer’s own refund policy.',
    ],
  },
  disclaimer: {
    id: 'disclaimer',
    title: 'Independent Store & Fair-Play Disclaimer',
    paragraphs: [
      'SensiStore is an independent digital storefront and is not affiliated with, sponsored by, endorsed by, or connected to Garena International, Free Fire, or Free Fire MAX.',
      'SensiStore is an independent storefront. An APK listing is supplied by the store owner and is not an endorsement by a device manufacturer or game publisher. Review the source and requested permissions, and install only files you trust. Sensitivity guidance is informational and does not guarantee outcomes.',
    ],
  },
}
