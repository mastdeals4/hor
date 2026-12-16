export interface WebsitePublicSettings {
  id: string;
  website_display_name: string;
  website_tagline: string;
  product_enquiry_phone: string;
  product_whatsapp: string;
  consultation_phone: string;
  consultation_whatsapp: string;
  public_contact_email: string;
  youtube_url: string;
  youtube_enabled: boolean;
  facebook_url: string;
  facebook_enabled: boolean;
  instagram_url: string;
  instagram_enabled: boolean;
  whatsapp_url: string;
  whatsapp_enabled: boolean;
  updated_at?: string;
}

export const DEFAULT_WEBSITE_PUBLIC_SETTINGS: WebsitePublicSettings = {
  id: 'house-of-remedies',
  website_display_name: 'House of Remedies by Prachi Fulfagar',
  website_tagline: 'Authentic Vastu Remedies, Healing Crystals & Holistic Wellness',
  product_enquiry_phone: '+91 77700 01302',
  product_whatsapp: '+91 77700 01302',
  consultation_phone: '+91 82752 67680',
  consultation_whatsapp: '+91 82752 67680',
  public_contact_email: 'hello@houseofremedies.in',
  youtube_url: '',
  youtube_enabled: false,
  facebook_url: '',
  facebook_enabled: false,
  instagram_url: '',
  instagram_enabled: false,
  whatsapp_url: '',
  whatsapp_enabled: false,
};

export function isValidSocialUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isValidContactPhone(phone: string): boolean {
  const trimmed = phone.trim();
  if (!trimmed) return false;
  return /^\+?[0-9\s()-]{7,20}$/.test(trimmed);
}

export function isValidContactEmail(email: string): boolean {
  const trimmed = email.trim();
  if (!trimmed) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export function validateWebsitePublicSettings(s: WebsitePublicSettings): string | null {
  if (!s.website_display_name.trim()) {
    return 'Website display name is required.';
  }
  if (!isValidContactPhone(s.product_enquiry_phone)) {
    return 'Please enter a valid Product Enquiry Phone.';
  }
  if (!isValidContactPhone(s.product_whatsapp)) {
    return 'Please enter a valid Product WhatsApp number.';
  }
  if (!isValidContactPhone(s.consultation_phone)) {
    return 'Please enter a valid Consultation Phone.';
  }
  if (!isValidContactPhone(s.consultation_whatsapp)) {
    return 'Please enter a valid Consultation WhatsApp number.';
  }
  if (!isValidContactEmail(s.public_contact_email)) {
    return 'Please enter a valid Public Contact Email.';
  }

  const socials: Array<{ name: string; url: string; enabled: boolean }> = [
    { name: 'YouTube', url: s.youtube_url, enabled: s.youtube_enabled },
    { name: 'Facebook', url: s.facebook_url, enabled: s.facebook_enabled },
    { name: 'Instagram', url: s.instagram_url, enabled: s.instagram_enabled },
    { name: 'WhatsApp', url: s.whatsapp_url, enabled: s.whatsapp_enabled },
  ];

  for (const item of socials) {
    if (item.url.trim() && !isValidSocialUrl(item.url)) {
      return `${item.name} URL must start with https:// or http://.`;
    }
    if (item.enabled && !isValidSocialUrl(item.url)) {
      return `Cannot enable ${item.name} without a valid URL.`;
    }
  }

  return null;
}
