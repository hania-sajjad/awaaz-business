import { test, expect } from '@playwright/test';
import { connect, disconnect, setOtp, newPhone } from '../test/helpers.js';
test.beforeAll(connect);
test.afterAll(disconnect);

test('login, speak (mock audio), confirm, see the invoice', async ({ page }) => {
  // replaces the microphone: each recording "contains" the next command
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => ({ getTracks: () => [] });
    window.MediaRecorder = class {
      state = 'inactive'; mimeType = 'audio/webm';
      start() { this.state = 'recording'; }
      stop() { this.state = 'inactive'; this.ondataavailable({ data: 'MOCK:' + window.say }); this.onstop(); }
    };
  });
  const phone = newPhone();
  await page.goto('/');
  await page.fill('#phone', phone);
  await page.click('#send');
  await expect(page.locator('#out')).toContainText('✔');
  await setOtp(phone);
  await page.fill('#code', '123456');
  await page.click('#go');
  await expect(page.locator('#mic')).toBeVisible();

  async function speak(text) {
    await page.evaluate(t => { window.say = t; }, text);
    await page.click('#mic');
    await page.click('#mic');
    await page.locator('#card button', { hasText: '✅' }).click();
  }
  await speak(`add customer Sana ${newPhone()}`);
  await expect(page.locator('#view')).toContainText('Sana');
  await speak('send invoice of 5000 to Sana for tea');
  await expect(page.locator('#view')).toContainText('🧾 #1');
  await expect(page.locator('#view')).toContainText('Rs. 5,000');
});
