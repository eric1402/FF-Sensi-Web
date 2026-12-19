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
      'Individual tier PDF coming soon — currently covered in the ₹50 Brazilian Sensi all-in-one pack.',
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
      'Individual tier PDF coming soon — currently covered in the ₹50 Brazilian Sensi all-in-one pack.',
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
      'Individual tier PDF coming soon — currently covered in the ₹50 Brazilian Sensi all-in-one pack.',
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
      'Individual tier PDF coming soon — currently covered in the ₹50 Brazilian Sensi all-in-one pack.',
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
      'Choose the featured ₹50 Brazilian Sensi Pack (Android all RAMs + iPhone) or open Generate Your Device Sensi (₹30).',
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
      'Instead of hunting separate pages for 4GB, 6GB, 8GB, or iOS, the ₹50 Brazilian Sensi card brings Android and iPhone starting baselines together.',
  },
  {
    id: 'manual-only',
    title: '100% Manual In-Game Settings',
    description:
      'Every guide contains plain slider numbers you enter yourself inside Free Fire MAX. Zero APKs, zero scripts, zero config files, and zero client edits.',
  },
  {
    id: 'starting-point',
    title: 'Custom Device Model Sensi (₹30)',
    description:
      'Because RAM alone ignores display size and hardware feel, our Generate Your Device Sensi page lets you enter your exact phone model for a ₹30 custom profile.',
  },
  {
    id: 'flat-pricing',
    title: 'Simple ₹50 & ₹30 Pricing',
    description:
      'Choose the Brazilian Sensi pack for ₹50 or custom device-model sensitivity generation for ₹30.',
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
    question: 'Are APKs, scripts, macros, or modified game files included?',
    answer:
      'Never. Every SensiStore guide is strictly a readable reference showing manual slider numbers for Free Fire MAX’s built-in Settings menu. In line with Garena’s Game Security policy, we never distribute APKs, scripts, or file edits.',
  },
  {
    id: 'faq-brazilian',
    question: 'What is included in the ₹50 Brazilian Sensi pack?',
    answer:
      'The Brazilian Sensi PDF covers Android RAM tiers and iPhone. After paying with UPI, upload a screenshot of the payment. The store owner reviews it manually; once approved, the download page unlocks.',
  },
  {
    id: 'faq-generator',
    question: 'How does the "Generate Your Device Sensi" (₹30) page work?',
    answer:
      'On /generator, enter the phone model, RAM, refresh rate, and play style. Pay with UPI; after the store owner approves payment, the AI generated six slider values appear on the same order page.',
  },
]

export const POLICIES: Record<PolicyDocument['id'], PolicyDocument> = {
  terms: {
    id: 'terms',
    title: 'Terms of Use (Preview)',
    paragraphs: [
      'SensiStore sells a Brazilian Sensi PDF and an AI assisted device sensitivity starting profile. UPI payments are checked manually by the store owner before the product is unlocked.',
      'All sensitivity guides described on this page represent manually entered in-game slider references intended strictly as starting baselines for personalization.',
      'By browsing this preview, you acknowledge that sensitivity numbers carry no performance, rank, or headshot guarantees.',
    ],
  },
  privacy: {
    id: 'privacy',
    title: 'Privacy Notice (Preview)',
    paragraphs: [
      'Orders and their payment status are stored in the store database. SensiStore does not collect card details.',
      'Device model and selected device settings are sent to the AI service to generate the requested sensitivity profile. The profile is only generated after payment approval.',
      'Customers submit a payment screenshot for manual review. The store does not ask customers to type a UPI transaction reference or UTR.',
    ],
  },
  delivery: {
    id: 'delivery',
    title: 'Delivery & Refund Policy',
    paragraphs: [
      'The Brazilian PDF is ₹50 and the Device Sensi Generator is ₹30. Payment is made through a UPI app and manually approved by the store owner.',
      'Once approved, the Brazilian order opens a download page. The Generator order produces the six sensitivity values on the order page.',
      'The PDF includes the seller-provided refund statement. Customers should review it before paying.',
    ],
  },
  disclaimer: {
    id: 'disclaimer',
    title: 'Independent Store & Fair-Play Disclaimer',
    paragraphs: [
      'SensiStore is an independent digital storefront and is not affiliated with, sponsored by, endorsed by, or connected to Garena International, Free Fire, or Free Fire MAX.',
      'All guides describe manually applied in-game Settings values only. We do not provide, endorse, or link to APKs, scripts, macros, overlays, or modified game clients.',
    ],
  },
}
