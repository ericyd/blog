import { chromium, webkit } from 'playwright';
import { writeFile } from 'node:fs/promises';

const BASE = process.env.BASE_URL ?? 'http://localhost:1313';
const WIDTHS = (process.env.WIDTHS ?? '320,360,375,390,414,430,768,1024').split(',').map(Number);
const BROWSER = process.env.BROWSER ?? 'chromium';
const SHOTS = process.env.SHOTS === '1';

const browserType = BROWSER === 'webkit' ? webkit : chromium;

async function routesFromSitemap() {
  const res = await fetch(`${BASE}/sitemap.xml`);
  if (!res.ok) return ['/'];
  const xml = await res.text();
  const routes = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((match) => {
    try {
      return new URL(match[1].trim(), BASE).pathname;
    } catch {
      return null;
    }
  });
  return [...new Set(routes.filter(Boolean))];
}

const ROUTES = process.env.ROUTES
  ? process.env.ROUTES.split(',').map((route) => route.trim()).filter(Boolean)
  : await routesFromSitemap();

const browser = await browserType.launch();

const measure = () => {
  const vw = window.innerWidth;
  const round = (value) => Math.round(value * 10) / 10;
  const inScroller = (el) => {
    for (let parent = el.parentElement; parent; parent = parent.parentElement) {
      if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(parent).overflowX)) return true;
    }
    return false;
  };
  const offenders = [];
  const walk = (root) => {
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) walk(el.shadowRoot);
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      if (rect.right > vw + 1 || rect.left < -1) {
        offenders.push({
          tag: el.tagName.toLowerCase(),
          id: el.id || '',
          cls: typeof el.className === 'string' ? el.className.slice(0, 80) : '',
          left: round(rect.left),
          right: round(rect.right),
          width: round(rect.width),
          inScroller: inScroller(el),
          text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 70),
        });
      }
    }
  };
  walk(document);
  const viewportMeta = document.querySelector('meta[name="viewport"]')?.getAttribute('content') ?? null;
  return {
    path: location.pathname,
    viewport: vw,
    htmlScrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    visualScale: window.visualViewport?.scale ?? 1,
    overflowPx: document.documentElement.scrollWidth - vw,
    viewportMeta,
    offenders: offenders.slice(0, 40),
  };
};

const results = [];
for (const route of ROUTES) {
  for (const width of WIDTHS) {
    const context = await browser.newContext({
      viewport: { width, height: 844 },
      isMobile: width < 768,
      hasTouch: width < 768,
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    await page.goto(BASE + route, { waitUntil: 'networkidle' });
    await page.waitForTimeout(150);

    const result = await page.evaluate(measure);
    results.push(result);
    console.log(JSON.stringify(result));

    if (SHOTS) {
      const name = `${route.replace(/\W+/g, '_') || 'root'}-${width}`;
      await page.screenshot({ path: `overflow-${BROWSER}-${name}.png`, fullPage: true });
    }
    await context.close();
  }
}

await browser.close();
await writeFile(`overflow-audit-${BROWSER}.json`, JSON.stringify(results, null, 2));

const overflow = results.filter((result) => result.overflowPx > 1);
const exposedOffenders = results.flatMap((result) =>
  result.offenders
    .filter((offender) => !offender.inScroller && offender.right > result.viewport + 1)
    .map((offender) => ({ ...offender, path: result.path, viewport: result.viewport })),
);
const invalidViewport = results.filter(
  (result) =>
    !result.viewportMeta ||
    /maximum-scale|user-scalable\s*=\s*(no|0)/i.test(result.viewportMeta),
);

if (overflow.length) {
  console.error(`\nOverflow found in ${overflow.length}/${results.length} measurements`);
  for (const result of overflow) {
    console.error(`${result.path} @ ${result.viewport}px: scrollWidth ${result.htmlScrollWidth} (${result.overflowPx}px)`);
    for (const offender of result.offenders.filter((item) => !item.inScroller)) {
      console.error(`  <${offender.tag}> ${offender.cls} right=${offender.right}px`);
    }
  }
}

if (exposedOffenders.length) {
  console.error(`\n${exposedOffenders.length} elements extend past the viewport outside a scroller`);
  for (const offender of exposedOffenders.slice(0, 40)) {
    console.error(
      `${offender.path} @ ${offender.viewport}px: <${offender.tag}> ${offender.cls} right=${offender.right}px`,
    );
  }
}

if (invalidViewport.length) {
  console.error(`\nViewport meta missing or blocks zoom in ${invalidViewport.length} measurements`);
}

if (overflow.length || exposedOffenders.length || invalidViewport.length) {
  process.exitCode = 1;
} else {
  console.log(
    `\nPASS: ${results.length} measurements across ${ROUTES.length} routes and ${WIDTHS.length} widths`,
  );
}
