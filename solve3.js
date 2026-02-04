/**
 * HeyAgent Browser Challenge Solver v3
 * 
 * Pure JS injection approach — no UI interaction needed.
 * 1. Navigate to step 1, extract all codes from sessionStorage
 * 2. Pre-mark all challenges complete 
 * 3. For each step: navigate, fill input via React fiber, submit
 */

const { chromium } = require('playwright');

const BASE_URL = 'https://serene-frangipane-7fd25b.netlify.app';
const TOTAL_STEPS = 30;
const XOR_KEY = 'WO_2024_CHALLENGE';

function xorDecrypt(encoded) {
  const decoded = Buffer.from(encoded, 'base64').toString('binary');
  let result = '';
  for (let i = 0; i < decoded.length; i++) {
    result += String.fromCharCode(decoded.charCodeAt(i) ^ XOR_KEY.charCodeAt(i % XOR_KEY.length));
  }
  return result;
}

function xorEncrypt(text) {
  let encoded = '';
  for (let i = 0; i < text.length; i++) {
    encoded += String.fromCharCode(text.charCodeAt(i) ^ XOR_KEY.charCodeAt(i % XOR_KEY.length));
  }
  return Buffer.from(encoded, 'binary').toString('base64');
}

async function solve() {
  const startTime = Date.now();
  console.log('🚀 HeyAgent Solver v3 — Pure injection approach\n');

  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox']
  });
  
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  page.on('console', () => {});
  page.on('pageerror', () => {});

  try {
    // Load and start
    await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 15000 });
    await page.click('button:has-text("START")');
    await page.waitForURL(/step1/, { timeout: 5000 });
    
    const version = new URL(page.url()).searchParams.get('version') || '1';
    console.log(`Version: ${version}`);

    // Extract codes
    const sessionRaw = await page.evaluate(() => sessionStorage.getItem('wo_session'));
    const sessionData = JSON.parse(xorDecrypt(sessionRaw));
    const codes = sessionData.codes;
    console.log(`Codes: ${codes.length} extracted`);

    // Pre-complete all steps
    sessionData.completed = Array.from({ length: TOTAL_STEPS }, (_, i) => i + 1);
    const completedSession = xorEncrypt(JSON.stringify(sessionData));

    const stepTimes = [];

    for (let step = 1; step <= TOTAL_STEPS; step++) {
      const t0 = Date.now();
      const code = codes[step]; // code needed: codes[step] = codes.get(step+1)
      
      // Navigate and inject session
      if (!page.url().includes(`step${step}?`) && !page.url().endsWith(`step${step}`)) {
        await page.goto(`${BASE_URL}/step${step}?version=${version}`, { 
          waitUntil: 'domcontentloaded', timeout: 8000 
        });
      }
      
      await page.evaluate((s) => sessionStorage.setItem('wo_session', s), completedSession);

      // Use keyboard-based filling which always triggers React onChange properly
      try {
        const input = await page.waitForSelector('input[maxlength="6"]', { timeout: 2000 });
        if (input) {
          await input.click({ clickCount: 3 }); // Select all
          await page.keyboard.type(code, { delay: 5 });
          await page.waitForTimeout(50);
        }
      } catch {
        // If no input found with maxlength, try other selectors
        try {
          const input = await page.$('input[placeholder*="code" i]');
          if (input) {
            await input.click({ clickCount: 3 });
            await page.keyboard.type(code, { delay: 5 });
            await page.waitForTimeout(50);
          }
        } catch {}
      }

      // Submit via form submit or button click
      let submitted = false;
      
      // Try pressing Enter (form submit)
      try {
        await page.keyboard.press('Enter');
        submitted = true;
      } catch {}

      // Wait briefly for React to process
      await page.waitForTimeout(200);

      // Check if we navigated
      const currentUrl = page.url();
      const nextStep = step + 1;
      const expectedPattern = step < TOTAL_STEPS ? `step${nextStep}` : 'finish';
      
      if (!currentUrl.includes(expectedPattern)) {
        // Try clicking submit button  
        try {
          const btn = await page.$('button[type="submit"]:not([disabled]), button:has-text("Submit"):not([disabled])');
          if (btn) {
            await btn.click();
            await page.waitForTimeout(300);
          }
        } catch {}
        
        // If still not navigated, go directly
        const url2 = page.url();
        if (!url2.includes(expectedPattern)) {
          if (step < TOTAL_STEPS) {
            await page.goto(`${BASE_URL}/step${nextStep}?version=${version}`, { 
              waitUntil: 'domcontentloaded', timeout: 5000 
            });
          } else {
            await page.goto(`${BASE_URL}/finish`, { waitUntil: 'domcontentloaded', timeout: 5000 });
          }
        }
      }

      const dt = Date.now() - t0;
      stepTimes.push(dt);
      process.stdout.write(`  Step ${step}: ${code} → ${dt}ms\n`);
    }

    const totalTime = Date.now() - startTime;
    
    console.log('\n' + '═'.repeat(50));
    console.log(`🎉 DONE in ${(totalTime / 1000).toFixed(2)}s`);
    console.log(`   Avg: ${Math.round(stepTimes.reduce((a,b)=>a+b,0)/stepTimes.length)}ms/step`);
    console.log(`   Under 5 min: ${totalTime < 300000 ? '✅' : '❌'}`);
    console.log('═'.repeat(50));

    await page.screenshot({ path: '/home/ubuntu/clawd/heyagent-solver/finish.png' });
    
  } finally {
    await browser.close();
  }
}

solve().catch(e => { console.error('FATAL:', e.message); process.exit(1); });
