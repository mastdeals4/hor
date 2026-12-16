export interface SiteSeoProfile {
  siteSlug: 'house-of-remedies' | 'prachi-ful-fagar';
  domain: string;
  brandName: string;
  brandDescription: string;
  targetAudience: string;
  mainServicesAndTopics: string[];
  geographicFocus: string;
  brandTone: string;
  relevantUrls: { label: string; url: string }[];
  mainCategories: string[];
  coreKeywords: string[];
  callsToAction: string[];
}

export const SITE_SEO_PROFILES: Record<'house-of-remedies' | 'prachi-ful-fagar', SiteSeoProfile> = {
  'house-of-remedies': {
    siteSlug: 'house-of-remedies',
    domain: 'houseofremedies.in',
    brandName: 'House of Remedies by Prachi Fulfagar',
    brandDescription:
      'Authentic Vastu remedies, healing crystals, pyramids, yantras, Feng Shui items, and spiritual home wellness products curated by Prachi Fulfagar.',
    targetAudience:
      'Homeowners, working professionals, business owners, and spiritual wellness buyers in India and globally looking for authentic, practical Vastu and crystal remedies.',
    mainServicesAndTopics: [
      'Healing crystals and gemstone bracelets',
      'Vastu pyramids, yantras, and directional remedies',
      'Feng Shui cures for home and office',
      'Crystal cleansing, charging, and placement guides',
      'Spiritual gifting and home energy balance',
    ],
    geographicFocus: 'India (pan-India delivery) and international shipping',
    brandTone:
      'Warm, trustworthy, practical, grounded, and product-helpful without exaggerated or unverified medical claims.',
    relevantUrls: [
      { label: 'Home', url: 'https://houseofremedies.in/' },
      { label: 'Shop All Remedies', url: 'https://houseofremedies.in/shop' },
      { label: 'Crystals & Bracelets', url: 'https://houseofremedies.in/crystals' },
      { label: 'Vastu & Yantras', url: 'https://houseofremedies.in/vastu' },
      { label: 'Blog', url: 'https://houseofremedies.in/blog' },
      { label: 'Contact & Product Enquiry', url: 'https://houseofremedies.in/contact' },
    ],
    mainCategories: [
      'Crystals & Gemstones',
      'Vastu Tips',
      'Feng Shui',
      'Home Remedies',
      'Spiritual Living',
    ],
    coreKeywords: [
      'vastu remedies',
      'healing crystals india',
      'crystal bracelet',
      'vastu pyramid',
      'house of remedies',
    ],
    callsToAction: [
      'Explore authentic remedies at houseofremedies.in/shop',
      'Message our product team on WhatsApp (+91 77700 01302) for item guidance',
    ],
  },
  'prachi-ful-fagar': {
    siteSlug: 'prachi-ful-fagar',
    domain: 'prachifulfagar.com',
    brandName: 'Prachi Ful Fagar',
    brandDescription:
      'Personalised Vastu Shastra, Palmistry, and Astrology consultations by Prachi Fulfagar for homes, offices, and life clarity.',
    targetAudience:
      'Individuals, families, architects, and entrepreneurs seeking personalised Vastu Shastra audits, palmistry readings, and astrological guidance.',
    mainServicesAndTopics: [
      'Residential and commercial Vastu Shastra consultations',
      'Palmistry and hand analysis insights',
      'Astrology and birth-chart guidance',
      'Non-demolition Vastu balancing principles',
      'Directional energy and space harmony',
    ],
    geographicFocus: 'India and worldwide online consultations',
    brandTone:
      'Authoritative, compassionate, insightful, clear, and consultation-oriented.',
    relevantUrls: [
      { label: 'Home', url: 'https://prachifulfagar.com/' },
      { label: 'Consultations & Services', url: 'https://prachifulfagar.com/services' },
      { label: 'Vastu Shastra', url: 'https://prachifulfagar.com/vastu' },
      { label: 'Palmistry & Astrology', url: 'https://prachifulfagar.com/astrology' },
      { label: 'Blog & Insights', url: 'https://prachifulfagar.com/blog' },
      { label: 'Book a Consultation', url: 'https://prachifulfagar.com/contact' },
    ],
    mainCategories: [
      'Vastu Shastra',
      'Palmistry',
      'Astrology',
      'Spiritual Guidance',
    ],
    coreKeywords: [
      'prachi ful fagar',
      'vastu consultant india',
      'vastu shastra for home',
      'palmistry reading',
      'astrology consultation',
    ],
    callsToAction: [
      'Book a personalised consultation at prachifulfagar.com/contact',
      'Call or WhatsApp +91 82752 67680 for consultation appointments',
    ],
  },
};

export function getSiteSeoProfile(siteSlug?: string | null): SiteSeoProfile {
  if (siteSlug === 'prachi-ful-fagar') {
    return SITE_SEO_PROFILES['prachi-ful-fagar'];
  }
  return SITE_SEO_PROFILES['house-of-remedies'];
}
