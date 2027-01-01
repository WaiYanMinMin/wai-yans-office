/**
 * Visual Studio — Domain-aware Research Briefs, Mochi's Visual UI Mockup Pictures,
 * and Byte's Complete Interactive Runnable Websites.
 *
 * Works seamlessly offline in Demo Mode and pairs with the Python Bridge's
 * localhost preview server & Gemini generation in Live Mode.
 */

function escXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toSvgDataUrl(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

function trimWords(str, maxLen) {
  const s = String(str ?? '').trim();
  if (s.length <= maxLen) return s;
  const cut = s.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > maxLen * 0.45 ? cut.slice(0, lastSpace) : cut).trimEnd() + '…';
}

function wrapTwoLines(str, maxChars) {
  const words = String(str ?? '').trim().split(/\s+/);
  let line1 = '';
  let line2 = '';
  for (const w of words) {
    if (!line2 && (line1 ? `${line1} ${w}` : w).length <= maxChars) {
      line1 = line1 ? `${line1} ${w}` : w;
    } else {
      line2 = line2 ? `${line2} ${w}` : w;
    }
  }
  return [line1, trimWords(line2, maxChars)];
}

export function inferProjectBlueprint(prompt, feedback = '') {
  const combined = `${prompt || ''} ${feedback || ''}`.toLowerCase();

  const presets = [
    {
      match: /\b(coffee|cafe|espresso|matcha|tea|boba|bakery|pastry|roastery?)\b/,
      niche: 'Cafe & Roastery',
      brand: combined.includes('matcha') ? 'Kumo Matcha House' : combined.includes('bakery') ? 'Brioche & Bloom' : 'Roast & Ember Coffee',
      tagline: 'Small-batch pours, warm pastries, and unhurried mornings.',
      cta: 'Explore the Menu',
      secondaryCta: 'Reserve a Table',
      nav: ['Menu', 'Origins', 'Roastery', 'Visit'],
      stats: [
        { value: '4.9★', label: 'Local Rating' },
        { value: '12+', label: 'Single Origins' },
        { value: '7 AM', label: 'Fresh Daily' },
      ],
      features: [
        { icon: '☕', title: 'Single-Origin Bar', desc: 'Hand-poured seasonal lots roasted in micro-batches every Tuesday.' },
        { icon: '🥐', title: 'Artisan Bakes', desc: 'Flaky laminated croissants and warm cardamom buns straight from the oven.' },
        { icon: '🪑', title: 'Cozy Work Nook', desc: 'Sunlit oak tables, gigabit Wi-Fi, and calm vinyl playlists all day.' },
      ],
      menuItems: [
        { name: 'Velvet Oat Latte', price: '$5.80', tag: 'Best Seller' },
        { name: 'Kyoto Ceremonial Matcha', price: '$6.20', tag: 'Seasonal' },
        { name: 'Brown Butter Kouign-Amann', price: '$4.90', tag: 'Fresh' },
      ],
      palette: {
        bg: '#FAF5EE',
        surface: '#FFFFFF',
        surfaceAlt: '#F2E7D8',
        primary: '#B4532A',
        accent: '#2D6A4F',
        ink: '#261C15',
        muted: '#6E5A4F',
      },
    },
    {
      match: /photo|portfolio|designer|agency|studio|creative|artist|architect|personal/,
      niche: 'Creative Portfolio',
      brand: 'Atelier Wai Studio',
      tagline: 'Visual stories, bold digital craft, and unforgettable brand worlds.',
      cta: 'View Selected Work',
      secondaryCta: 'Book a Shoot',
      nav: ['Work', 'About', 'Process', 'Contact'],
      stats: [
        { value: '48+', label: 'Shipped Projects' },
        { value: '11', label: 'Design Awards' },
        { value: '100%', label: 'Client Love' },
      ],
      features: [
        { icon: '📸', title: 'Editorial Direction', desc: 'Cinematic framing and authentic storytelling built around your brand voice.' },
        { icon: '✨', title: 'Interactive Craft', desc: 'Fluid layouts, tactile micro-interactions, and responsive motion systems.' },
        { icon: '🎯', title: 'Fast Turnaround', desc: 'Clear weekly milestones with transparent live previews from day one.' },
      ],
      menuItems: [
        { name: 'Monochrome Tokyo Editorial', price: '2026', tag: 'Photography' },
        { name: 'Solstice Brand Identity', price: '2026', tag: 'Branding' },
        { name: 'Kinfolk Interactive Lookbook', price: '2025', tag: 'Web Design' },
      ],
      palette: {
        bg: '#F7F5F2',
        surface: '#FFFFFF',
        surfaceAlt: '#ECE7E1',
        primary: '#1F2937',
        accent: '#E06D53',
        ink: '#18181B',
        muted: '#63636B',
      },
    },
    {
      match: /fitness|gym|workout|yoga|health|wellness|run|sport/,
      niche: 'Fitness & Wellness',
      brand: 'PulseFlow Studio',
      tagline: 'Smart coaching, joyful movement, and measurable daily momentum.',
      cta: 'Start 7-Day Free Trial',
      secondaryCta: 'Browse Classes',
      nav: ['Programs', 'Coaches', 'Pricing', 'Community'],
      stats: [
        { value: '18K', label: 'Active Members' },
        { value: '120+', label: 'Guided Sessions' },
        { value: '96%', label: 'Streak Rate' },
      ],
      features: [
        { icon: '⚡', title: 'Adaptive Plans', desc: 'Workouts that automatically adjust to your energy, schedule, and goals.' },
        { icon: '🧘', title: 'Strength + Mobility', desc: 'Balanced programming blending HIIT, mindful recovery, and core power.' },
        { icon: '📊', title: 'Live Progress Rings', desc: 'Track streaks, personal records, and weekly milestones in one clean view.' },
      ],
      menuItems: [
        { name: 'Morning Power Mobility', price: '25 min', tag: 'Beginner' },
        { name: 'Kettlebell Core Burn', price: '35 min', tag: 'Popular' },
        { name: 'Sunset Recovery Flow', price: '20 min', tag: 'Stretch' },
      ],
      palette: {
        bg: '#F4FAF7',
        surface: '#FFFFFF',
        surfaceAlt: '#E2F3EC',
        primary: '#0F9D7A',
        accent: '#FF6B4A',
        ink: '#132620',
        muted: '#4D6B61',
      },
    },
    {
      match: /shop|store|ecommerce|e-commerce|sneaker|fashion|clothing|merch|product|storefront/,
      niche: 'Modern Storefront',
      brand: 'Kanso Goods',
      tagline: 'Everyday essentials designed for comfort, longevity, and clean aesthetics.',
      cta: 'Shop New Arrivals',
      secondaryCta: 'Lookbook',
      nav: ['New In', 'Essentials', 'Bundles', 'Journal'],
      stats: [
        { value: '4.9★', label: '2,400+ Reviews' },
        { value: '48h', label: 'Express Dispatch' },
        { value: '30d', label: 'Easy Returns' },
      ],
      features: [
        { icon: '🛍️', title: 'Curated Drops', desc: 'Limited seasonal runs crafted from responsibly sourced materials.' },
        { icon: '🚚', title: 'Zero-Friction Cart', desc: 'Instant size guide, quick add, and transparent shipping at every step.' },
        { icon: '🌿', title: 'Built to Last', desc: 'Lifetime repair pledge and 100% recyclable minimalist packaging.' },
      ],
      menuItems: [
        { name: 'CloudWeave Hoodie', price: '$78', tag: 'New' },
        { name: 'Everyday Canvas Tote', price: '$42', tag: 'Best Seller' },
        { name: 'Ceramic Travel Tumbler', price: '$34', tag: 'Limited' },
      ],
      palette: {
        bg: '#F9F7F4',
        surface: '#FFFFFF',
        surfaceAlt: '#EFECE6',
        primary: '#2563EB',
        accent: '#F59E0B',
        ink: '#18181B',
        muted: '#5F6368',
      },
    },
    {
      match: /game|gaming|esports|arcade|indie|music|stream/,
      niche: 'Gaming & Interactive',
      brand: 'PixelNova Arcade',
      tagline: 'High-frame-rate worlds, co-op chaos, and electric neon energy.',
      cta: 'Play Demo Now',
      secondaryCta: 'Watch Trailer',
      nav: ['Games', 'Leaderboard', 'Community', 'News'],
      stats: [
        { value: '60 FPS', label: 'Silky Gameplay' },
        { value: '42K', label: 'Discord Squad' },
        { value: 'Top 5', label: 'Indie Pick' },
      ],
      features: [
        { icon: '🎮', title: 'Instant Play', desc: 'Jump straight into multiplayer lobbies with zero bloated downloads.' },
        { icon: '🏆', title: 'Seasonal Ranks', desc: 'Climb weekly tournaments and unlock animated cosmetic badges.' },
        { icon: '🎧', title: 'Custom Synth OST', desc: 'Adaptive chiptune & synthwave soundtrack reacting to every combo.' },
      ],
      menuItems: [
        { name: 'Starlight Drifter', price: 'Free Demo', tag: 'Featured' },
        { name: 'Cyber Duck Tactics', price: '$14.99', tag: 'Co-op' },
        { name: 'Neon Synth Pack', price: '$6.99', tag: 'DLC' },
      ],
      palette: {
        bg: '#101223',
        surface: '#1A1E36',
        surfaceAlt: '#242A4A',
        primary: '#8B5CF6',
        accent: '#22D3EE',
        ink: '#F8FAFC',
        muted: '#94A3B8',
      },
    },
  ];

  let chosen = presets.find((p) => p.match.test(combined));
  if (!chosen) {
    // Clean default modern SaaS / brand website tailored to the prompt
    const cleanTopic = String(prompt || 'Modern Digital Product')
      .replace(/^(please\s+)?(make|build|create|design|develop|launch)\s+(me\s+)?(a\s+|an\s+)?/i, '')
      .replace(/\s+(website|web app|app|landing page|site)\b/gi, '')
      .trim();
    const titled = cleanTopic
      ? cleanTopic
          .split(/\s+/)
          .slice(0, 3)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(' ')
      : 'NovaFlow';
    chosen = {
      niche: cleanTopic ? `${titled} Web Experience` : 'Modern Product Website',
      brand: cleanTopic ? `${titled} Studio` : 'NovaFlow HQ',
      tagline: cleanTopic
        ? `A fast, delightful digital home crafted specifically for ${cleanTopic}.`
        : 'Ship faster, delight customers, and manage every workflow in one calm workspace.',
      cta: 'Get Started Free',
      secondaryCta: 'See Live Demo',
      nav: ['Features', 'Showcase', 'Pricing', 'Contact'],
      stats: [
        { value: '3.4×', label: 'Faster Launch' },
        { value: '99.9%', label: 'Uptime SLA' },
        { value: '4.9★', label: 'User Rating' },
      ],
      features: [
        { icon: '⚡', title: 'Lightning Fast UX', desc: 'Clean layout hierarchy with instant interactive feedback and zero clutter.' },
        { icon: '🎨', title: 'Bespoke Visual Craft', desc: 'Cohesive typography, warm accessible contrast, and responsive polish.' },
        { icon: '🔒', title: 'Ready to Scale', desc: 'Modular architecture with clear calls to action and conversion-first flows.' },
      ],
      menuItems: [
        { name: 'Starter Launchpad', price: '$0/mo', tag: 'Free' },
        { name: 'Pro Workspace', price: '$24/mo', tag: 'Most Popular' },
        { name: 'Studio Team', price: '$69/mo', tag: 'Unlimited' },
      ],
      palette: {
        bg: '#F8F6F2',
        surface: '#FFFFFF',
        surfaceAlt: '#EFE9DF',
        primary: '#2563EB',
        accent: '#10B981',
        ink: '#1E1B18',
        muted: '#645D57',
      },
    };
  }

  // Deep copy palette so revision feedback can customize colors/theme!
  const palette = { ...chosen.palette };
  if (/dark|night|midnight|black|neon/.test(combined) && !/light|bright|white/.test(feedback.toLowerCase())) {
    palette.bg = '#111521';
    palette.surface = '#1B2234';
    palette.surfaceAlt = '#252F47';
    palette.ink = '#F8FAFC';
    palette.muted = '#94A3B8';
  }
  if (/pink|pastel|cute|coral|playful/.test(feedback.toLowerCase())) {
    palette.primary = '#EC4899';
    palette.accent = '#F59E0B';
  } else if (/green|emerald|nature|matcha/.test(feedback.toLowerCase())) {
    palette.primary = '#10B981';
    palette.accent = '#F59E0B';
  } else if (/purple|violet|luxury/.test(feedback.toLowerCase())) {
    palette.primary = '#7C3AED';
    palette.accent = '#EC4899';
  } else if (/orange|warm|sunset/.test(feedback.toLowerCase())) {
    palette.primary = '#EA580C';
    palette.accent = '#FACC15';
  }

  return {
    ...chosen,
    palette,
    prompt: prompt || 'Build a modern website',
    feedback: feedback || '',
  };
}

export function buildResearchBrief(prompt) {
  const bp = inferProjectBlueprint(prompt);
  return {
    title: bp.brand,
    niche: bp.niche,
    summary: `Completed UX & market research for "${bp.brand}" (${bp.niche}). Identified target audience expectations, high-converting above-the-fold layout, and 3 priority interactive sections for Mochi to design.`,
    highlights: [
      `Target Audience: Mobile-first visitors looking for immediate clarity, social proof (${bp.stats[0].value} ${bp.stats[0].label}), and a frictionless "${bp.cta}" action.`,
      `Visual Direction: High-contrast typography with a focused ${bp.palette.primary} primary CTA and clean scannable cards.`,
      `Core Sections Recommended: Hero + trust stats, 3-column feature showcase, interactive ${bp.menuItems[0].tag.toLowerCase()} preview strip, and instant contact/action bar.`,
      `Performance & UX Note: Keep hero LCP crisp, limit top nav to 4 clear links (${bp.nav.join(', ')}), and make mobile CTAs thumb-reachable.`,
    ],
    deliverable: [
      `# Professor Pip's Research Brief — ${bp.brand}`,
      `Original Request: ${prompt}`,
      '',
      '## 1. Audience & Goal',
      `Visitors arriving at ${bp.brand} want to understand the core value within 3 seconds and take action ("${bp.cta}") without hunting through dense copy.`,
      '',
      '## 2. Recommended Sitemap',
      `- Sticky minimalist nav: ${bp.nav.join(' · ')}`,
      `- Hero banner with headline, subcopy, primary CTA ("${bp.cta}"), and key trust metrics`,
      `- 3 Highlight Cards: ${bp.features.map((f) => f.title).join(', ')}`,
      `- Interactive Showcase / Offering Grid: ${bp.menuItems.map((m) => `${m.name} (${m.price})`).join(', ')}`,
      '',
      '## 3. Handoff to UI/UX (Mochi)',
      'Please craft desktop & mobile visual mockups plus a reusable color/type style guide so the Boss can visually review and approve before Byte builds it.',
    ].join('\n'),
    files: ['docs/research-brief.md', 'docs/sitemap-and-ux-insights.md'],
  };
}

export function buildVisualDesignMockups(prompt, researchBrief = null, feedback = '') {
  const bp = inferProjectBlueprint(prompt, feedback);
  const p = bp.palette;
  const isDark = p.bg.startsWith('#1');
  const borderCol = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(24,24,27,0.10)';
  const pillBg = isDark ? 'rgba(255,255,255,0.08)' : p.surfaceAlt;

  const [tagD1, tagD2] = wrapTwoLines(bp.tagline, 42);
  const [tagM1, tagM2] = wrapTwoLines(bp.tagline, 30);

  // 1. Desktop Hero & Landing Artboard (1200 x 740)
  const desktopSvg = `
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 740" width="1200" height="740">
    <defs>
      <linearGradient id="heroGlow" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${p.primary}" stop-opacity="0.18"/>
        <stop offset="100%" stop-color="${p.accent}" stop-opacity="0.16"/>
      </linearGradient>
      <linearGradient id="cardGrad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${p.primary}"/>
        <stop offset="100%" stop-color="${p.accent}"/>
      </linearGradient>
      <filter id="softShadow" x="-10%" y="-10%" width="120%" height="120%">
        <feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#000000" flood-opacity="${isDark ? '0.35' : '0.10'}"/>
      </filter>
    </defs>

    <!-- Presentation Canvas -->
    <rect width="1200" height="740" fill="${isDark ? '#0B0E17' : '#EAE3D8'}"/>
    <!-- Browser Frame -->
    <rect x="40" y="32" width="1120" height="676" rx="24" fill="${p.bg}" stroke="${borderCol}" stroke-width="2" filter="url(#softShadow)"/>
    <!-- Browser Top Chrome -->
    <rect x="40" y="32" width="1120" height="48" rx="24" fill="${p.surface}"/>
    <rect x="40" y="60" width="1120" height="20" fill="${p.surface}"/>
    <line x1="40" y1="80" x2="1160" y2="80" stroke="${borderCol}" stroke-width="1.5"/>
    <circle cx="74" cy="56" r="7" fill="#FF6B57"/>
    <circle cx="98" cy="56" r="7" fill="#FFCF56"/>
    <circle cx="122" cy="56" r="7" fill="#2EB89B"/>
    <rect x="380" y="43" width="440" height="26" rx="13" fill="${pillBg}"/>
    <text x="600" y="60" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13" font-weight="600" fill="${p.muted}">localhost:4101  •  ${escXml(bp.brand)} — UI Mockup by Mochi</text>

    <!-- Website Navbar -->
    <rect x="84" y="102" width="32" height="32" rx="10" fill="url(#cardGrad)"/>
    <text x="100" y="124" text-anchor="middle" font-family="system-ui, sans-serif" font-size="16" font-weight="800" fill="#FFFFFF">${escXml(bp.brand.charAt(0))}</text>
    <text x="128" y="124" font-family="system-ui, sans-serif" font-size="20" font-weight="800" fill="${p.ink}">${escXml(bp.brand)}</text>
    ${bp.nav
      .map(
        (n, i) =>
          `<text x="${490 + i * 105}" y="123" font-family="system-ui, sans-serif" font-size="15" font-weight="600" fill="${p.muted}">${escXml(n)}</text>`
      )
      .join('')}
    <rect x="945" y="100" width="170" height="38" rx="19" fill="${p.primary}"/>
    <text x="1030" y="124" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13.5" font-weight="700" fill="#FFFFFF">${escXml(trimWords(bp.cta, 18))}</text>

    <!-- Hero Left Copy -->
    <rect x="84" y="176" width="196" height="30" rx="15" fill="${pillBg}"/>
    <text x="182" y="196" text-anchor="middle" font-family="system-ui, sans-serif" font-size="12.5" font-weight="700" fill="${p.primary}">✦ ${escXml(bp.niche.toUpperCase())}</text>

    <text x="84" y="254" font-family="system-ui, sans-serif" font-size="42" font-weight="800" fill="${p.ink}">${escXml(bp.brand)}</text>
    <text x="84" y="302" font-family="system-ui, sans-serif" font-size="20" font-weight="500" fill="${p.muted}">${escXml(tagD1)}</text>
    <text x="84" y="330" font-family="system-ui, sans-serif" font-size="20" font-weight="500" fill="${p.muted}">${escXml(tagD2)}</text>

    <!-- CTA Buttons -->
    <rect x="84" y="362" width="196" height="48" rx="24" fill="${p.primary}"/>
    <text x="182" y="391" text-anchor="middle" font-family="system-ui, sans-serif" font-size="15" font-weight="700" fill="#FFFFFF">${escXml(bp.cta)}</text>
    <rect x="294" y="362" width="166" height="48" rx="24" fill="${p.surface}" stroke="${borderCol}" stroke-width="2"/>
    <text x="377" y="391" text-anchor="middle" font-family="system-ui, sans-serif" font-size="15" font-weight="700" fill="${p.ink}">${escXml(bp.secondaryCta)}</text>

    <!-- Stats Row -->
    ${bp.stats
      .map(
        (s, i) => `
      <text x="${84 + i * 145}" y="458" font-family="system-ui, sans-serif" font-size="26" font-weight="800" fill="${p.ink}">${escXml(s.value)}</text>
      <text x="${84 + i * 145}" y="480" font-family="system-ui, sans-serif" font-size="13" font-weight="600" fill="${p.muted}">${escXml(s.label)}</text>
    `
      )
      .join('')}

    <!-- Hero Right Showcase Card -->
    <rect x="640" y="168" width="475" height="320" rx="26" fill="url(#heroGlow)" stroke="${borderCol}" stroke-width="1.5"/>
    <rect x="668" y="196" width="419" height="176" rx="18" fill="url(#cardGrad)"/>
    <circle cx="722" cy="248" r="28" fill="rgba(255,255,255,0.24)"/>
    <text x="722" y="258" text-anchor="middle" font-size="28">${bp.features[0].icon}</text>
    <text x="766" y="244" font-family="system-ui, sans-serif" font-size="21" font-weight="800" fill="#FFFFFF">${escXml(trimWords(bp.menuItems[0].name, 22))}</text>
    <text x="766" y="270" font-family="system-ui, sans-serif" font-size="14" font-weight="600" fill="rgba(255,255,255,0.88)">${escXml(bp.menuItems[0].tag)}  •  ${escXml(bp.menuItems[0].price)}</text>
    <rect x="694" y="302" width="366" height="44" rx="14" fill="rgba(255,255,255,0.20)"/>
    <text x="716" y="329" font-family="system-ui, sans-serif" font-size="14" font-weight="700" fill="#FFFFFF">✨ Highlighted Experience Preview</text>
    <!-- Mini cards inside showcase -->
    <rect x="668" y="392" width="200" height="72" rx="16" fill="${p.surface}" stroke="${borderCol}"/>
    <text x="684" y="424" font-family="system-ui, sans-serif" font-size="13.5" font-weight="700" fill="${p.ink}">${escXml(trimWords(bp.menuItems[1].name, 20))}</text>
    <text x="684" y="446" font-family="system-ui, sans-serif" font-size="12.5" font-weight="600" fill="${p.primary}">${escXml(bp.menuItems[1].price)} • ${escXml(bp.menuItems[1].tag)}</text>

    <rect x="886" y="392" width="201" height="72" rx="16" fill="${p.surface}" stroke="${borderCol}"/>
    <text x="902" y="424" font-family="system-ui, sans-serif" font-size="13.5" font-weight="700" fill="${p.ink}">${escXml(trimWords(bp.menuItems[2].name, 20))}</text>
    <text x="902" y="446" font-family="system-ui, sans-serif" font-size="12.5" font-weight="600" fill="${p.accent}">${escXml(bp.menuItems[2].price)} • ${escXml(bp.menuItems[2].tag)}</text>

    <!-- Bottom 3 Feature Cards -->
    ${bp.features
      .map((f, i) => {
        const [f1, f2] = wrapTwoLines(f.desc, 38);
        return `
      <rect x="${84 + i * 352}" y="520" width="328" height="154" rx="20" fill="${p.surface}" stroke="${borderCol}" stroke-width="1.5"/>
      <rect x="${106 + i * 352}" y="542" width="42" height="42" rx="12" fill="${pillBg}"/>
      <text x="${127 + i * 352}" y="570" text-anchor="middle" font-size="22">${f.icon}</text>
      <text x="${160 + i * 352}" y="569" font-family="system-ui, sans-serif" font-size="18" font-weight="800" fill="${p.ink}">${escXml(f.title)}</text>
      <text x="${106 + i * 352}" y="612" font-family="system-ui, sans-serif" font-size="13.5" fill="${p.muted}">${escXml(f1)}</text>
      <text x="${106 + i * 352}" y="634" font-family="system-ui, sans-serif" font-size="13.5" fill="${p.muted}">${escXml(f2)}</text>
    `;
      })
      .join('')}
  </svg>`;

  // 2. Mobile App / Responsive Preview Artboard (640 x 820)
  const mobileSvg = `
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 820" width="640" height="820">
    <defs>
      <linearGradient id="mGrad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${p.primary}"/>
        <stop offset="100%" stop-color="${p.accent}"/>
      </linearGradient>
    </defs>
    <rect width="640" height="820" fill="${isDark ? '#0B0E17' : '#EAE3D8'}"/>
    <!-- Phone Outer Shell -->
    <rect x="130" y="34" width="380" height="752" rx="46" fill="#18181B"/>
    <rect x="144" y="48" width="352" height="724" rx="36" fill="${p.bg}"/>
    <!-- Dynamic Notch -->
    <rect x="262" y="62" width="116" height="22" rx="11" fill="#18181B"/>
    <!-- Header -->
    <text x="172" y="124" font-family="system-ui, sans-serif" font-size="18" font-weight="800" fill="${p.ink}">${escXml(trimWords(bp.brand, 21))}</text>
    <rect x="424" y="104" width="44" height="30" rx="15" fill="${pillBg}"/>
    <text x="446" y="124" text-anchor="middle" font-family="system-ui, sans-serif" font-size="16" font-weight="700" fill="${p.ink}">☰</text>

    <!-- Hero Card -->
    <rect x="168" y="148" width="304" height="214" rx="24" fill="url(#mGrad)"/>
    <text x="192" y="190" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="rgba(255,255,255,0.88)">✦ ${escXml(bp.niche.toUpperCase())}</text>
    <text x="192" y="224" font-family="system-ui, sans-serif" font-size="22" font-weight="800" fill="#FFFFFF">${escXml(trimWords(bp.brand, 21))}</text>
    <text x="192" y="254" font-family="system-ui, sans-serif" font-size="13.5" fill="rgba(255,255,255,0.92)">${escXml(tagM1)}</text>
    <text x="192" y="274" font-family="system-ui, sans-serif" font-size="13.5" fill="rgba(255,255,255,0.92)">${escXml(tagM2)}</text>
    <rect x="192" y="298" width="178" height="42" rx="21" fill="#FFFFFF"/>
    <text x="281" y="324" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13.5" font-weight="800" fill="${p.primary}">${escXml(trimWords(bp.cta, 18))}</text>

    <!-- Mobile Offering Cards -->
    <text x="172" y="400" font-family="system-ui, sans-serif" font-size="15" font-weight="800" fill="${p.ink}">Featured Highlights</text>
    ${bp.menuItems
      .map(
        (m, i) => `
      <rect x="168" y="${418 + i * 94}" width="304" height="78" rx="18" fill="${p.surface}" stroke="${borderCol}" stroke-width="1.5"/>
      <rect x="184" y="${434 + i * 94}" width="46" height="46" rx="14" fill="${pillBg}"/>
      <text x="207" y="${465 + i * 94}" text-anchor="middle" font-size="22">${bp.features[i % 3].icon}</text>
      <text x="242" y="${454 + i * 94}" font-family="system-ui, sans-serif" font-size="14" font-weight="700" fill="${p.ink}">${escXml(trimWords(m.name, 22))}</text>
      <text x="242" y="${476 + i * 94}" font-family="system-ui, sans-serif" font-size="12.5" font-weight="600" fill="${p.primary}">${escXml(m.price)}  •  ${escXml(m.tag)}</text>
    `
      )
      .join('')}

    <!-- Bottom Tab Bar -->
    <rect x="168" y="706" width="304" height="48" rx="24" fill="${p.surface}" stroke="${borderCol}"/>
    <text x="220" y="736" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13" font-weight="800" fill="${p.primary}">Home</text>
    <text x="320" y="736" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13" font-weight="600" fill="${p.muted}">Explore</text>
    <text x="418" y="736" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13" font-weight="600" fill="${p.muted}">Profile</text>
  </svg>`;

  // 3. Visual Style Guide & Color Tokens Board (1200 x 620)
  const swatches = [
    { name: 'Primary Brand', hex: p.primary },
    { name: 'Accent Pop', hex: p.accent },
    { name: 'Canvas Surface', hex: p.bg },
    { name: 'Card Layer', hex: p.surface },
    { name: 'Headline Ink', hex: p.ink },
  ];
  const styleGuideSvg = `
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 620" width="1200" height="620">
    <rect width="1200" height="620" fill="${p.bg}"/>
    <rect x="40" y="34" width="1120" height="552" rx="28" fill="${p.surface}" stroke="${borderCol}" stroke-width="2"/>
    <text x="84" y="96" font-family="system-ui, sans-serif" font-size="30" font-weight="800" fill="${p.ink}">Mochi's UI Design System — ${escXml(bp.brand)}</text>
    <text x="84" y="126" font-family="system-ui, sans-serif" font-size="16" fill="${p.muted}">Color Tokens, Typography Scale &amp; Reusable Component Specs${feedback ? ` • Revised: ${escXml(feedback.slice(0, 42))}` : ''}</text>

    <!-- Swatches -->
    <text x="84" y="176" font-family="system-ui, sans-serif" font-size="15" font-weight="800" fill="${p.muted}">COLOR PALETTE</text>
    ${swatches
      .map(
        (s, i) => `
      <rect x="${84 + i * 210}" y="194" width="190" height="120" rx="18" fill="${s.hex}" stroke="${borderCol}" stroke-width="1.5"/>
      <text x="${84 + i * 210}" y="340" font-family="system-ui, sans-serif" font-size="15" font-weight="700" fill="${p.ink}">${escXml(s.name)}</text>
      <text x="${84 + i * 210}" y="362" font-family="monospace" font-size="13" fill="${p.muted}">${escXml(s.hex.toUpperCase())}</text>
    `
      )
      .join('')}

    <!-- Typography & Buttons -->
    <text x="84" y="420" font-family="system-ui, sans-serif" font-size="15" font-weight="800" fill="${p.muted}">TYPOGRAPHY &amp; UI COMPONENTS</text>
    <text x="84" y="470" font-family="system-ui, sans-serif" font-size="36" font-weight="800" fill="${p.ink}">Aa Bb Cc — Bold Display</text>
    <text x="84" y="506" font-family="system-ui, sans-serif" font-size="18" fill="${p.muted}">Clean body copy designed for effortless readability at every viewport.</text>

    <rect x="660" y="438" width="200" height="50" rx="25" fill="${p.primary}"/>
    <text x="760" y="469" text-anchor="middle" font-family="system-ui, sans-serif" font-size="15" font-weight="700" fill="#FFFFFF">Primary CTA</text>
    <rect x="880" y="438" width="200" height="50" rx="25" fill="${p.accent}"/>
    <text x="980" y="469" text-anchor="middle" font-family="system-ui, sans-serif" font-size="15" font-weight="700" fill="#FFFFFF">Accent Action</text>
    <rect x="660" y="504" width="420" height="44" rx="14" fill="${pillBg}" stroke="${borderCol}"/>
    <text x="684" y="531" font-family="system-ui, sans-serif" font-size="14" font-weight="600" fill="${p.ink}">✓ WCAG AA Contrast Checked  •  20px Soft Radius  •  Responsive Grid</text>
  </svg>`;

  const images = [
    {
      title: 'Desktop Landing Mockup',
      caption: `Full hero, navigation, trust stats & feature grid for ${bp.brand}`,
      url: toSvgDataUrl(desktopSvg),
    },
    {
      title: 'Mobile Responsive View',
      caption: 'Thumb-friendly mobile layout with stacked cards and bottom nav',
      url: toSvgDataUrl(mobileSvg),
    },
    {
      title: 'Style Guide & Color System',
      caption: `Custom palette (${p.primary}, ${p.accent}) & component tokens`,
      url: toSvgDataUrl(styleGuideSvg),
    },
  ];

  return {
    blueprint: bp,
    palette: swatches,
    images,
    summary: feedback
      ? `Updated the visual mockups for "${bp.brand}" based on your note ("${feedback}")! Take a look at the 3 refreshed pictures below—once you approve, Byte will code and launch it live on localhost.`
      : `Ta-da! Based on ${researchBrief ? "Professor Pip's research" : 'your brief'}, I designed 3 visual UI mockups for "${bp.brand}" (Desktop, Mobile, and Style Guide). Click any picture to zoom in, then hit Approve to hand it straight to Byte!`,
    highlights: [
      `Desktop & Mobile Artboards: Crafted high-craft visual mockups for ${bp.brand} (${bp.niche}).`,
      `Color Direction: Primary ${p.primary} paired with ${p.accent} accents on ${p.bg} canvas.`,
      `UX Focus: Above-the-fold "${bp.cta}" CTA, scannable 3-column value cards, and interactive showcase items.`,
      feedback ? `Applied Your Revision: "${feedback}"` : 'Ready for Boss approval → automatic handoff to Byte (Developer).',
    ],
    deliverable: [
      `/* Mochi's Approved Design Tokens for ${bp.brand} */`,
      ':root {',
      `  --bg: ${p.bg};`,
      `  --surface: ${p.surface};`,
      `  --surface-alt: ${p.surfaceAlt};`,
      `  --primary: ${p.primary};`,
      `  --accent: ${p.accent};`,
      `  --ink: ${p.ink};`,
      `  --muted: ${p.muted};`,
      '}',
    ].join('\n'),
    files: ['design/desktop-mockup.svg', 'design/mobile-mockup.svg', 'design/style-guide.svg', 'design/tokens.css'],
  };
}

export function buildInteractiveWebsite(prompt, designData = null, feedback = '') {
  const bp = designData?.blueprint || inferProjectBlueprint(prompt, feedback);
  const p = bp.palette;
  const isDark = p.bg.startsWith('#1');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escXml(bp.brand)} — Built by Wai Yan's Office AI Team</title>
  <style>
    :root {
      --bg: ${p.bg};
      --surface: ${p.surface};
      --surface-alt: ${p.surfaceAlt};
      --primary: ${p.primary};
      --accent: ${p.accent};
      --ink: ${p.ink};
      --muted: ${p.muted};
      --border: ${isDark ? 'rgba(255,255,255,0.12)' : 'rgba(24,24,27,0.10)'};
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      background: var(--bg);
      color: var(--ink);
      line-height: 1.55;
      min-height: 100vh;
    }
    .nav {
      position: sticky; top: 0; z-index: 10;
      display: flex; align-items: center; justify-content: space-between;
      padding: 16px 6vw;
      background: ${isDark ? 'rgba(17,21,33,0.88)' : 'rgba(255,255,255,0.88)'};
      backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--border);
    }
    .brand { display: flex; align-items: center; gap: 10px; font-weight: 800; font-size: 1.1rem; }
    .brand-mark {
      width: 34px; height: 34px; border-radius: 10px;
      background: linear-gradient(135deg, var(--primary), var(--accent));
      color: #fff; display: grid; place-items: center; font-weight: 900;
    }
    .nav-links { display: flex; gap: 22px; list-style: none; font-size: 0.92rem; font-weight: 600; color: var(--muted); }
    .nav-links a { color: inherit; text-decoration: none; }
    .nav-links a:hover { color: var(--primary); }
    .btn {
      border: none; border-radius: 999px; padding: 11px 22px; font: 700 0.9rem inherit;
      cursor: pointer; transition: transform 150ms ease, filter 150ms ease;
    }
    .btn:hover { transform: translateY(-2px); filter: brightness(1.05); }
    .btn-primary { background: var(--primary); color: #fff; }
    .btn-outline { background: var(--surface); color: var(--ink); border: 1.5px solid var(--border); }
    .hero {
      max-width: 1120px; margin: 0 auto; padding: 64px 6vw 48px;
      display: grid; grid-template-columns: 1.1fr 0.9fr; gap: 40px; align-items: center;
    }
    .eyebrow {
      display: inline-block; padding: 6px 14px; border-radius: 999px;
      background: var(--surface-alt); color: var(--primary); font-size: 0.78rem; font-weight: 800;
      letter-spacing: 0.06em; text-transform: uppercase; margin-bottom: 16px;
    }
    .hero h1 { font-size: clamp(2.1rem, 4vw, 3.3rem); line-height: 1.08; letter-spacing: -0.025em; margin-bottom: 16px; }
    .hero p { font-size: 1.08rem; color: var(--muted); margin-bottom: 28px; max-width: 52ch; }
    .cta-row { display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 34px; }
    .stats { display: flex; gap: 28px; flex-wrap: wrap; }
    .stat strong { display: block; font-size: 1.5rem; font-weight: 800; }
    .stat span { font-size: 0.82rem; color: var(--muted); font-weight: 600; }
    .showcase-card {
      background: var(--surface); border: 1px solid var(--border); border-radius: 26px; padding: 22px;
      box-shadow: 0 22px 48px rgba(0,0,0,${isDark ? '0.35' : '0.08'});
    }
    .showcase-banner {
      border-radius: 18px; padding: 24px; color: #fff;
      background: linear-gradient(135deg, var(--primary), var(--accent));
      margin-bottom: 16px;
    }
    .showcase-banner h3 { font-size: 1.35rem; margin: 10px 0 4px; }
    .showcase-list { display: grid; gap: 10px; }
    .item-row {
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      padding: 13px 15px; border-radius: 14px; background: var(--bg); border: 1px solid var(--border);
    }
    .item-row strong { display: block; font-size: 0.94rem; }
    .item-row small { color: var(--muted); font-size: 0.8rem; }
    .price-pill {
      padding: 5px 12px; border-radius: 999px; background: var(--surface); border: 1px solid var(--border);
      font-weight: 700; font-size: 0.82rem; color: var(--primary); cursor: pointer;
    }
    .section { max-width: 1120px; margin: 0 auto; padding: 36px 6vw 64px; }
    .section h2 { font-size: 1.65rem; margin-bottom: 22px; }
    .grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 18px; }
    .card {
      background: var(--surface); border: 1px solid var(--border); border-radius: 20px; padding: 22px;
      transition: transform 180ms ease;
    }
    .card:hover { transform: translateY(-4px); }
    .card-icon {
      width: 44px; height: 44px; border-radius: 14px; background: var(--surface-alt);
      display: grid; place-items: center; font-size: 1.35rem; margin-bottom: 12px;
    }
    .card h3 { font-size: 1.05rem; margin-bottom: 6px; }
    .card p { font-size: 0.9rem; color: var(--muted); }
    .toast {
      position: fixed; right: 20px; bottom: 20px; background: var(--ink); color: var(--bg);
      padding: 12px 18px; border-radius: 14px; font-weight: 600; font-size: 0.88rem;
      box-shadow: 0 12px 28px rgba(0,0,0,0.22); opacity: 0; transform: translateY(10px);
      transition: opacity 200ms ease, transform 200ms ease; pointer-events: none;
    }
    .toast.show { opacity: 1; transform: translateY(0); }
    footer {
      text-align: center; padding: 28px 6vw 42px; color: var(--muted); font-size: 0.84rem;
      border-top: 1px solid var(--border);
    }
    @media (max-width: 780px) {
      .hero { grid-template-columns: 1fr; padding-top: 34px; }
      .nav-links { display: none; }
    }
  </style>
</head>
<body>
  <nav class="nav">
    <div class="brand">
      <span class="brand-mark">${escXml(bp.brand.charAt(0))}</span>
      <span>${escXml(bp.brand)}</span>
    </div>
    <ul class="nav-links">
      ${bp.nav.map((n) => `<li><a href="#features">${escXml(n)}</a></li>`).join('')}
    </ul>
    <button class="btn btn-primary" id="nav-cta">${escXml(bp.cta)}</button>
  </nav>

  <section class="hero">
    <div>
      <span class="eyebrow">✦ ${escXml(bp.niche)}</span>
      <h1>${escXml(bp.brand)}</h1>
      <p>${escXml(bp.tagline)}</p>
      <div class="cta-row">
        <button class="btn btn-primary" id="hero-cta">${escXml(bp.cta)}</button>
        <button class="btn btn-outline" id="hero-secondary">${escXml(bp.secondaryCta)}</button>
      </div>
      <div class="stats">
        ${bp.stats.map((s) => `<div class="stat"><strong>${escXml(s.value)}</strong><span>${escXml(s.label)}</span></div>`).join('')}
      </div>
    </div>

    <div class="showcase-card">
      <div class="showcase-banner">
        <span style="font-size:1.8rem">${bp.features[0].icon}</span>
        <h3>${escXml(bp.menuItems[0].name)}</h3>
        <p style="opacity:0.9;font-size:0.9rem">${escXml(bp.menuItems[0].tag)} • ${escXml(bp.menuItems[0].price)}</p>
      </div>
      <div class="showcase-list">
        ${bp.menuItems
          .map(
            (m) => `
          <div class="item-row">
            <div><strong>${escXml(m.name)}</strong><small>${escXml(m.tag)}</small></div>
            <button class="price-pill" data-item="${escXml(m.name)}">${escXml(m.price)} +</button>
          </div>`
          )
          .join('')}
      </div>
    </div>
  </section>

  <section class="section" id="features">
    <h2>Why people love ${escXml(bp.brand)}</h2>
    <div class="grid-3">
      ${bp.features
        .map(
          (f) => `
        <article class="card">
          <div class="card-icon">${f.icon}</div>
          <h3>${escXml(f.title)}</h3>
          <p>${escXml(f.desc)}</p>
        </article>`
        )
        .join('')}
    </div>
  </section>

  <footer>
    Crafted live by <strong>Byte</strong> from <strong>Mochi's</strong> approved UI mockups &amp; <strong>Professor Pip's</strong> research • Managed by <strong>Barnaby (PM)</strong> at Wai Yan's Office
  </footer>

  <div class="toast" id="toast"></div>
  <script>
    const toast = document.getElementById('toast');
    let tId;
    function notify(msg) {
      toast.textContent = msg;
      toast.classList.add('show');
      clearTimeout(tId);
      tId = setTimeout(() => toast.classList.remove('show'), 2600);
    }
    document.getElementById('nav-cta').addEventListener('click', () => notify('🎉 Welcome to ${escXml(bp.brand)}!'));
    document.getElementById('hero-cta').addEventListener('click', () => notify('🚀 Action triggered: ${escXml(bp.cta)}'));
    document.getElementById('hero-secondary').addEventListener('click', () => {
      document.getElementById('features').scrollIntoView({ behavior: 'smooth' });
      notify('✨ Exploring highlights...');
    });
    document.querySelectorAll('[data-item]').forEach((btn) => {
      btn.addEventListener('click', () => notify('✓ Selected "' + btn.dataset.item + '"'));
    });
  </script>
</body>
</html>`;

  return {
    blueprint: bp,
    previewHtml: html,
    summary: feedback
      ? `Updated the live website for "${bp.brand}" with your feedback ("${feedback}")! Test the interactive preview right below or open it in a full browser tab.`
      : `Your "${bp.brand}" website is built and live! I matched Mochi's approved visual mockups and color tokens—interact with the live preview below or pop it open in a new tab!`,
    highlights: [
      `Implemented Mochi's approved palette (${p.primary}, ${p.accent}) and responsive Desktop + Mobile layout.`,
      `Interactive features wired: smooth scrolling, live action buttons, and selectable showcase items.`,
      `Ready for direct review right inside Boss Mail or on localhost when the Python bridge is connected.`,
    ],
    deliverable: html,
    files: ['index.html', 'styles.css', 'app.js'],
  };
}
