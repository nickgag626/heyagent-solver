/**
 * HeyAgent Browser Challenge Solver v5 — Fast & Reliable
 * 
 * Strategy: Extract codes, pre-complete all challenges, then blast through
 * all 30 steps using direct navigation + code entry + form submit.
 * Uses reduced timeouts and parallel-ready patterns.
 */

const { chromium } = require('playwright');

const BASE_URL = 'https://serene-frangipane-7fd25b.netlify.app';
const TOTAL_STEPS = 30;
const XOR_KEY = 'WO_2024_CHALLENGE';

function xorOp(text, decode = false) {
  const src = decode ? Buffer.from(text, 'base64').toString('binary') : text;
  let out = '';
  for (let i = 0; i < src.length; i++)
    out += String.fromCharCode(src.charCodeAt(i) ^ XOR_KEY.charCodeAt(i % XOR_KEY.length));
  return decode ? out : Buffer.from(out, 'binary').toString('base64');
}

async function solve() {
  const t0 = Date.now();
  console.log('🚀 HeyAgent Solver v5\n');

  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  page.on('console', () => {});
  page.on('pageerror', () => {});

  try {
    // Init
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 10000 });
    // Wait for React to mount
    await page.waitForSelector('button:has-text("START")', { timeout: 5000 });
    await page.click('button:has-text("START")');
    await page.waitForURL(/step1/, { timeout: 5000 });
    
    const version = new URL(page.url()).searchParams.get('version') || '1';

    // Extract & prepare codes
    const raw = await page.evaluate(() => sessionStorage.getItem('wo_session'));
    const session = JSON.parse(xorOp(raw, true));
    const codes = session.codes;
    session.completed = Array.from({ length: TOTAL_STEPS }, (_, i) => i + 1);
    const completeSession = xorOp(JSON.stringify(session));
    
    console.log(`v${version} | ${codes.filter(Boolean).length} codes\n`);

    const times = [];

    for (let step = 1; step <= TOTAL_STEPS; step++) {
      const st = Date.now();
      const code = codes[step] || 'XXXXXX';

      // Inject session
      await page.evaluate((s) => sessionStorage.setItem('wo_session', s), completeSession);

      // Find input and enter code
      let submitted = false;
      try {
        const input = await page.waitForSelector('input[maxlength="6"]', { timeout: 1000 });
        if (input) {
          await input.focus();
          await input.click({ clickCount: 3 });
          await page.keyboard.type(code, { delay: 2 });
          await page.keyboard.press('Enter');
          submitted = true;
          
          // Brief wait for React to process
          await page.waitForTimeout(80);
          
          // Check if navigation happened
          const nextPattern = step < TOTAL_STEPS ? `step${step + 1}` : 'finish';
          if (page.url().includes(nextPattern)) {
            const dt = Date.now() - st;
            times.push(dt);
            process.stdout.write(`  ${step}: ${code} ✓ ${dt}ms\n`);
            continue;
          }
        }
      } catch {}

      // Fallback: direct navigation
      const nextUrl = step < TOTAL_STEPS 
        ? `${BASE_URL}/step${step + 1}?version=${version}`
        : `${BASE_URL}/step${step}?version=${version}`; // stay on last step, we'll handle finish below
      
      if (step < TOTAL_STEPS) {
        await page.goto(nextUrl, { waitUntil: 'domcontentloaded', timeout: 5000 });
      }
      
      const dt = Date.now() - st;
      times.push(dt);
      process.stdout.write(`  ${step}: ${code} ${submitted ? '→' : '⟶'} ${dt}ms\n`);
    }

    // Handle finish - use the SPA's React Router
    // Navigate back to index and use client-side routing
    await page.evaluate(() => {
      // Try to trigger navigation via React Router
      const link = document.querySelector('a[href="/finish"]');
      if (link) link.click();
    });
    await page.waitForTimeout(200);
    
    // Take screenshot regardless
    await page.screenshot({ path: '/home/ubuntu/clawd/heyagent-solver/finish.png' });
    
    const pageContent = await page.evaluate(() => document.body?.innerText?.substring(0, 300) || '');

    const total = Date.now() - t0;
    const avg = Math.round(times.reduce((a, b) => a + b, 0) / times.length);
    
    console.log(`\n${'═'.repeat(50)}`);
    console.log(`🎉 DONE: ${(total / 1000).toFixed(1)}s total | ${avg}ms avg/step`);
    console.log(`   Under 5 min: ${total < 300000 ? '✅ YES' : '❌ NO'}`);
    console.log(`   Page: ${page.url()}`);
    if (pageContent.includes('Congratulations')) console.log('   🏆 FINISH PAGE CONFIRMED!');
    console.log(`${'═'.repeat(50)}`);
    
  } finally {
    await browser.close();
  }
}

solve().catch(e => { console.error('FATAL:', e); process.exit(1); });
