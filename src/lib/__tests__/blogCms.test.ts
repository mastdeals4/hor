// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
  calculateReadingTimeMinutes,
  hasBase64Image,
  hasNonEmptyContent,
  sanitizeBlogHtml,
} from '../blogSanitize';
import { analyzeBlogContent } from '../blogSeoAnalyzer';
import {
  buildArticleSchemaJson,
  buildFaqSchemaJson,
  extractBlogImagePathsFromHtmlOrJson,
  fetchBlogAiStatus,
  requestBlogAiAssist,
  slugify,
} from '../../services/blogService';
import { AI_PROVIDERS_CATALOG } from '../aiProvidersCatalog';
import {
  deleteCompanyAiCredential,
  listStaffAiPermissions,
  saveCompanyAiCredential,
  setDefaultCompanyAiProvider,
  setStaffAiPermission,
  testCompanyAiCredential,
  updateCompanyAiModel,
} from '../../services/aiCredentialsService';
import { getSiteSeoProfile } from '../siteSeoProfiles';
import { extractArticleContext } from '../blockNoteContext';
import {
  DEFAULT_WEBSITE_PUBLIC_SETTINGS,
  isValidContactEmail,
  isValidContactPhone,
  isValidSocialUrl,
  validateWebsitePublicSettings,
} from '../websiteSettingsValidation';

vi.mock('../supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: 'test-jwt' } } }),
    },
    from: vi.fn(),
    storage: { from: vi.fn() },
  },
  getSessionWithRetry: vi.fn().mockResolvedValue({ access_token: 'test-jwt' }),
}));

describe('Blog HTML & Content Security', () => {
  it('strips script tags, event handlers, and javascript: links', () => {
    const dirty = `
      <p>Hello <script>alert(1)</script><strong>world</strong></p>
      <a href="javascript:alert('xss')" target="_blank">Click</a>
      <a href="https://houseofremedies.in/shop" target="_blank">Safe Link</a>
      <img src="https://example.com/a.jpg" onerror="alert(1)" alt="Crystal" />
    `;
    const clean = sanitizeBlogHtml(dirty);
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('javascript:');
    expect(clean).not.toContain('onerror');
    expect(clean).toContain('<strong>world</strong>');
    expect(clean).toContain('href="https://houseofremedies.in/shop"');
    expect(clean).toContain('rel="noopener noreferrer"');
    expect(clean).toContain('src="https://example.com/a.jpg"');
  });

  it('strips base64 data images and untrusted iframes while preserving YouTube embeds and tables', () => {
    const html = `
      <img src="data:image/png;base64,iVBORw0KGgo=" alt="bad" />
      <iframe src="https://evil.example/embed"></iframe>
      <iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>
      <table><thead><tr><th>Item</th></tr></thead><tbody><tr><td>Amethyst</td></tr></tbody></table>
    `;
    const clean = sanitizeBlogHtml(html);
    expect(clean).not.toContain('data:image/png;base64');
    expect(clean).not.toContain('evil.example');
    expect(clean).toContain('youtube.com/embed/dQw4w9WgXcQ');
    expect(clean).toContain('<table>');
    expect(clean).toContain('Amethyst');
  });

  it('detects base64 images in JSON or HTML and non-empty content', () => {
    expect(hasBase64Image([{ type: 'image', props: { url: 'data:image/jpeg;base64,abc' } }], '')).toBe(true);
    expect(hasBase64Image([{ type: 'image', props: { url: 'https://cdn.example.com/a.jpg' } }], '')).toBe(false);
    expect(hasNonEmptyContent([], '<p>   </p>')).toBe(false);
    expect(hasNonEmptyContent([], '<p>Vastu remedies for home</p>')).toBe(true);
    expect(hasNonEmptyContent([{ type: 'image', props: { url: 'https://cdn.example.com/a.jpg' } }], '')).toBe(true);
  });

  it('calculates reading time accurately', () => {
    const words450 = Array.from({ length: 450 }, (_, i) => `word${i}`).join(' ');
    expect(calculateReadingTimeMinutes(`<p>${words450}</p>`)).toBe(3);
    expect(calculateReadingTimeMinutes('<p>Short</p>')).toBe(1);
  });
});

describe('Blog Slug, Schema & SEO Analyzer', () => {
  it('generates clean URL slugs', () => {
    expect(slugify('How to Place Crystal Tortoise in North!')).toBe(
      'how-to-place-crystal-tortoise-in-north'
    );
    expect(slugify('   ')).toBe('untitled-article');
  });

  it('builds valid Article and FAQPage JSON-LD schemas', () => {
    const article = buildArticleSchemaJson({
      title: 'Amethyst Benefits',
      excerpt: 'Learn how amethyst supports calm.',
      siteDomain: 'houseofremedies.in',
      slug: 'amethyst-benefits',
      author_name: 'Prachi Fulfagar',
    });
    expect(article['@type']).toBe('Article');
    expect(article.headline).toBe('Amethyst Benefits');

    expect(buildFaqSchemaJson([{ question: '', answer: '' }])).toBeNull();
    const faq = buildFaqSchemaJson([
      { question: 'Where to place it?', answer: 'In the bedroom or meditation corner.' },
    ]);
    expect(faq?.['@type']).toBe('FAQPage');
  });

  it('analyzes article SEO, duplicate titles, and unsupported claims', () => {
    const report = analyzeBlogContent({
      title: 'How to Place a Crystal Tortoise for Peace',
      slug: 'how-to-place-crystal-tortoise-for-peace',
      excerpt: 'Practical Vastu placement guide for crystal tortoise in your home or office.',
      contentHtml: `
        <h2>Best Direction for Crystal Tortoise</h2>
        <p>Placing a crystal tortoise in the North sector supports career harmony. Avoid claiming a 100% guaranteed cure.</p>
        <ul><li>Cleanse weekly</li><li>Place in a bowl of water</li></ul>
        <a href="https://houseofremedies.in/products/crystal-tortoise">View Product</a>
      `,
      coverImageUrl: 'https://cdn.example.com/cover.jpg',
      coverImageAlt: 'Crystal tortoise on wooden desk',
      seoTitle: 'Crystal Tortoise Vastu Placement Guide for Home',
      metaDescription:
        'Learn where to place a crystal tortoise in your home or office according to Vastu principles, including direction, care, and weekly cleansing tips.',
      focusKeywords: ['crystal tortoise'],
      tags: ['vastu', 'crystals'],
      faqs: [{ question: 'Which direction is best?', answer: 'North direction is ideal.' }],
      siteDomain: 'houseofremedies.in',
      existingTitles: ['How to Place a Crystal Tortoise for Peace'],
    });

    expect(report.primaryKeyword).toBe('crystal tortoise');
    expect(report.searchIntent).toContain('How-To');
    expect(report.schemaValid).toBe(true);
    expect(report.checks.find((c) => c.id === 'claims')?.status).toBe('warn');
    expect(report.checks.find((c) => c.id === 'duplicate')?.status).toBe('warn');
  });
});

describe('Blog Storage Paths & Groq Free AI Controls', () => {
  it('extracts blog-images storage paths from cover, HTML, and JSON', () => {
    const refs = extractBlogImagePathsFromHtmlOrJson(
      'https://gtyxjbpbsvzdqfiamnvh.supabase.co/storage/v1/object/public/blog-images/blog/house-of-remedies/123/cover.jpg',
      null,
      '<img src="https://gtyxjbpbsvzdqfiamnvh.supabase.co/storage/v1/object/public/blog-images/blog/house-of-remedies/123/inline.png" />',
      []
    );
    expect(refs.has('blog/house-of-remedies/123/cover.jpg')).toBe(true);
    expect(refs.has('blog/house-of-remedies/123/inline.png')).toBe(true);
  });

  it('reports shared company AI status and handles 429 rate limits and 503 unconfigured key', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          configured: true,
          available: true,
          providerId: 'groq',
          providerName: 'Groq',
          selectedModel: 'openai/gpt-oss-120b',
          connectionStatus: 'connected',
          recommendedFreeProvider: 'groq',
        }),
        { status: 200 }
      )
    );
    const status = await fetchBlogAiStatus();
    expect(status.configured).toBe(true);
    expect(status.providerId).toBe('groq');
    expect(status.selectedModel).toBe('openai/gpt-oss-120b');

    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: 'Groq rate limit reached. Please wait 30s before retrying.',
        }),
        { status: 429 }
      )
    );
    await expect(
      requestBlogAiAssist({ operation: 'rewrite', selectedText: 'Test paragraph' })
    ).rejects.toThrow(/rate limit/i);

    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: 'No shared company AI key is configured yet. An administrator can add one in Settings → AI Providers.',
        }),
        { status: 503 }
      )
    );
    await expect(
      requestBlogAiAssist({ operation: 'generate_article', topic: 'Vastu tips' })
    ).rejects.toThrow(/AI Providers/i);

    fetchSpy.mockRestore();
  });

  it('supports all 6 official providers and company credential lifecycle without storing plaintext in browser storage', async () => {
    expect(Object.keys(AI_PROVIDERS_CATALOG)).toEqual([
      'groq',
      'gemini',
      'openai',
      'anthropic',
      'mistral',
      'openrouter',
    ]);

    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const mockProviders = [
      {
        provider_id: 'groq',
        display_name: 'Groq',
        is_enabled: true,
        is_free_tier_available: true,
        requires_billing_warning: false,
        configured: true,
        selected_model: 'openai/gpt-oss-120b',
        is_default: true,
        billing_acknowledged: false,
        key_last4: '9999',
        connection_status: 'connected',
        last_tested_at: '2026-12-16T10:00:00Z',
        last_error: null,
      },
    ];

    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ providers: mockProviders, testResult: { status: 'connected', error: null } }),
        { status: 200 }
      )
    );
    const saved = await saveCompanyAiCredential({
      providerId: 'groq',
      model: 'openai/gpt-oss-120b',
      apiKey: 'gsk_secret_key_9999',
      isDefault: true,
      billingAcknowledged: false,
    });
    expect(saved.testResult.status).toBe('connected');
    expect(JSON.stringify(saved)).not.toContain('gsk_secret_key_9999');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);

    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ status: 'failed', error: 'Invalid API key' }), { status: 200 })
    );
    const testRes = await testCompanyAiCredential({ providerId: 'openai', model: 'gpt-4o-mini', apiKey: 'sk-bad' });
    expect(testRes.status).toBe('failed');

    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ providers: mockProviders }), { status: 200 }));
    await setDefaultCompanyAiProvider('groq');

    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ providers: mockProviders }), { status: 200 }));
    await updateCompanyAiModel('groq', 'openai/gpt-oss-20b');

    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ providers: [] }), { status: 200 }));
    const deleted = await deleteCompanyAiCredential('groq');
    expect(deleted.providers).toHaveLength(0);

    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          permissions: [
            {
              user_id: 'u-1',
              email: 'admin@houseofremedies.in',
              display_name: 'Admin',
              username: 'admin',
              role: 'admin',
              can_use_ai: true,
              granted_at: null,
              updated_at: null,
            },
            {
              user_id: 'u-2',
              email: 'nikhil@prachifulagar.app',
              display_name: 'Nikhil',
              username: 'nikhil',
              role: 'staff',
              can_use_ai: false,
              granted_at: null,
              updated_at: null,
            },
          ],
        }),
        { status: 200 }
      )
    );
    const perms = await listStaffAiPermissions();
    expect(perms.permissions).toHaveLength(2);
    expect(perms.permissions[1].display_name).toBe('Nikhil');
    expect(perms.permissions[1].can_use_ai).toBe(false);

    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ success: true }), { status: 200 }));
    const granted = await setStaffAiPermission('u-2', true);
    expect(granted.success).toBe(true);

    fetchSpy.mockRestore();
  });
});

describe('Site SEO Profiles, BlockNote Context & Website Settings Validation', () => {
  it('keeps House of Remedies and Prachi Ful Fagar SEO profiles strictly isolated', () => {
    const hor = getSiteSeoProfile('house-of-remedies');
    const prachi = getSiteSeoProfile('prachi-ful-fagar');
    expect(hor.domain).toBe('houseofremedies.in');
    expect(hor.relevantUrls.every((u) => u.url.includes('houseofremedies.in'))).toBe(true);
    expect(prachi.domain).toBe('prachifulfagar.com');
    expect(prachi.relevantUrls.every((u) => u.url.includes('prachifulfagar.com'))).toBe(true);
  });

  it('extracts structured BlockNote context including headings, links, tables, and image captions', () => {
    const ctx = extractArticleContext({
      title: 'Crystal Placement Guide',
      slug: 'crystal-placement-guide',
      excerpt: 'Where to place crystals.',
      category: 'Crystals & Gemstones',
      tags: ['crystals'],
      siteSlug: 'house-of-remedies',
      contentJson: [
        {
          id: 'b1',
          type: 'heading',
          props: { level: 2 },
          content: [{ type: 'text', text: 'North Corner' }],
        },
        {
          id: 'b2',
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Visit ' },
            {
              type: 'link',
              href: 'https://houseofremedies.in/shop',
              content: [{ type: 'text', text: 'our shop' }],
            },
          ],
        },
        {
          id: 'b3',
          type: 'image',
          props: { url: 'https://cdn.example.com/pic.jpg', caption: 'Amethyst cluster' },
        },
      ],
      seoTitle: 'Crystal Placement',
      metaDescription: 'Placement guide',
      focusKeywords: ['crystals'],
      canonicalUrl: '',
      ogTitle: '',
      ogDescription: '',
      faqs: [{ question: 'Why North?', answer: 'Supports calm.' }],
    });

    expect(ctx.blocks).toHaveLength(3);
    expect(ctx.blocks[0].type).toBe('heading');
    expect(ctx.blocks[0].level).toBe(2);
    expect(ctx.blocks[1].links[0].href).toBe('https://houseofremedies.in/shop');
    expect(ctx.blocks[2].imageCaption).toBe('Amethyst cluster');
    expect(ctx.plainText).toContain('North Corner');
  });

  it('validates Website Public Settings contacts, emails, and social links', () => {
    expect(validateWebsitePublicSettings(DEFAULT_WEBSITE_PUBLIC_SETTINGS)).toBeNull();
    expect(isValidContactPhone('+91 77700 01302')).toBe(true);
    expect(isValidContactEmail('hello@houseofremedies.in')).toBe(true);
    expect(isValidSocialUrl('https://instagram.com/houseofremedies')).toBe(true);
    expect(isValidSocialUrl('javascript:alert(1)')).toBe(false);

    expect(
      validateWebsitePublicSettings({
        ...DEFAULT_WEBSITE_PUBLIC_SETTINGS,
        youtube_enabled: true,
        youtube_url: '',
      })
    ).toMatch(/without a valid URL/i);

    expect(
      validateWebsitePublicSettings({
        ...DEFAULT_WEBSITE_PUBLIC_SETTINGS,
        public_contact_email: 'not-an-email',
      })
    ).toMatch(/Email/i);
  });
});
