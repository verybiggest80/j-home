// 用兩個 iPhone 大小的瀏覽器走完整流程。執行前：npx vite build --mode emulator --outDir /tmp/emu
// 執行：npx firebase-tools emulators:exec --only auth,firestore --project demo-jhome "node test/phones.mjs /tmp/emu /tmp/shots"
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { preview } from 'vite'

const [, , outDir, shots] = process.argv
mkdirSync(shots, { recursive: true })
const server = await preview({ configFile: false, build: { outDir }, preview: { port: 4174, host: '127.0.0.1' } })
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined })
const errors = []
async function phone(name, scheme) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: scheme, locale: 'zh-TW', timezoneId: 'Asia/Taipei' })
  const page = await ctx.newPage()
  page.setDefaultTimeout(10000)
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`))
  await page.goto('http://127.0.0.1:4174/')
  return Object.assign(page, { shot: (n) => page.screenshot({ path: `${shots}/${n}.png` }) })
}
const signup = async (p, email) => {
  await p.getByText('第一次使用').click()
  await p.getByLabel('電子郵件').fill(email)
  await p.getByLabel(/密碼/).fill('secret12')
  await p.getByRole('button', { name: '註冊', exact: true }).click()
}
const shows = (p, who, amount) => p.waitForFunction(([w, a]) =>
  document.querySelector('.who')?.textContent === w && document.querySelector('.big')?.textContent === `NT$${a}`, [who, amount])

try {
  const a = await phone('a', 'light'), b = await phone('b', 'dark')
  await a.shot('1-login')
  await signup(a, `a${Date.now()}@example.com`)
  await a.getByText('還沒，我來建立').click()
  await a.getByLabel('你的名字').fill('先生')
  await a.getByLabel('另一半的名字').fill('太太')
  await a.getByRole('button', { name: '建立', exact: true }).click()
  await a.getByText('產生邀請碼').click()
  const code = await a.getByTestId('code').textContent()
  await a.shot('2-invite')

  await signup(b, `b${Date.now()}@example.com`)
  await b.getByText('我有邀請碼').click()
  await b.getByLabel('對方給你的邀請碼').fill(code)
  await b.getByRole('button', { name: '加入', exact: true }).click()
  await shows(b, '帳都清了，只欠一個抱抱', '0')
  await a.getByText('太太還沒加入').waitFor({ state: 'detached' })

  await a.getByRole('button', { name: '記一筆' }).click()
  await a.getByLabel('金額').fill('1280')
  await a.getByLabel('項目').fill('週末聚餐')
  await a.shot('3-entry')
  let t = Date.now()
  await a.getByRole('button', { name: '儲存' }).click()
  await shows(b, '先別買包了，You owe 先生', '640')
  console.log(`另一支手機在 ${Date.now() - t} 毫秒內看到（本機模擬）`)

  await b.getByRole('button', { name: '記一筆' }).click()
  await b.getByLabel('金額').fill('300')
  await b.getByRole('button', { name: '日用品' }).click()
  await b.getByRole('button', { name: '自訂金額' }).click()
  await b.getByLabel('先生負擔').fill('100')
  assert.equal(await b.getByLabel('我負擔').inputValue(), '200')
  await b.shot('4-custom-dark')
  await b.getByRole('button', { name: '儲存' }).click()
  await shows(a, '耶比！太太 owes you', '540')

  // 斷線時記帳，恢復連線後同步
  await a.context().setOffline(true)
  await a.getByRole('button', { name: '記一筆' }).click()
  await a.getByLabel('金額').fill('60')
  await a.getByRole('button', { name: /^全算太太/ }).click()
  await a.getByRole('button', { name: '儲存' }).click()
  await shows(a, '耶比！太太 owes you', '600')
  await a.getByText('等待同步').waitFor()
  await a.context().setOffline(false)
  await shows(b, '先別買包了，You owe 先生', '600')
  await a.getByText('等待同步').waitFor({ state: 'detached' })
  await a.shot('5-home'); await b.shot('6-home-dark')

  // 刪除與復原
  await b.getByRole('button', { name: /週末聚餐/ }).click()
  await b.getByText('刪除這筆帳').click()
  await b.getByRole('alertdialog').waitFor()
  await b.shot('9-confirm')
  await b.getByRole('button', { name: '取消' }).click()
  await b.getByRole('alertdialog').waitFor({ state: 'hidden' })
  await shows(a, '耶比！太太 owes you', '600') // 按取消不會刪
  await b.getByText('刪除這筆帳').click()
  await b.getByRole('button', { name: '刪除', exact: true }).click()
  await shows(a, '先別買Vision Pro，You owe 太太', '40'); await a.shot('8-a-owes'); await shows(b, '耶比！先生 owes you', '40')
  await b.getByText('復原').click()
  await shows(a, '耶比！太太 owes you', '600')

  // 記帳時新增專案，另一支手機看得到，也能只看這個專案
  await a.getByRole('button', { name: '記一筆' }).click()
  await a.getByLabel('金額').fill('1000')
  await a.getByLabel('項目').fill('拉麵')
  await a.getByRole('dialog').getByRole('button', { name: '新專案' }).click()
  await a.getByLabel('名稱').fill('日本旅遊')
  await a.shot('10-new-project')
  await a.getByRole('button', { name: '新增', exact: true }).click()
  assert.equal(await a.getByRole('dialog').getByRole('button', { name: '日本旅遊' }).getAttribute('aria-pressed'), 'true')
  assert.equal(await a.getByLabel('項目').inputValue(), '拉麵')
  await a.shot('11-entry-project')
  await a.getByRole('button', { name: '儲存' }).click()
  await shows(b, '先別買包了，You owe 先生', '1,100')
  await b.shot('12-all')
  await b.getByRole('navigation').getByRole('button', { name: '日本旅遊' }).click()
  await shows(b, '先別買包了，You owe 先生', '500')
  assert.equal(await b.locator('.row').count(), 1)
  await b.shot('13-one-project')
  await b.getByRole('button', { name: '修改專案' }).click()
  await b.getByText('裡面還有 1 筆帳').waitFor()
  await b.getByLabel('名稱').fill('東京')
  await b.getByRole('button', { name: '儲存' }).click()
  await a.getByRole('navigation').getByRole('button', { name: '東京' }).waitFor()
  await b.getByRole('navigation').getByRole('button', { name: '家庭支出' }).click()
  await shows(b, '先別買包了，You owe 先生', '600')
  await b.getByRole('button', { name: '全部', exact: true }).click()
  await shows(b, '先別買包了，You owe 先生', '1,100')

  await b.getByRole('button', { name: '記錄還款' }).click()
  await b.getByText('全部歸零').waitFor()
  await b.shot('7-settle')
  await b.getByRole('button', { name: '儲存' }).click()
  await shows(a, '帳都清了，只欠一個抱抱', '0'); await shows(b, '帳都清了，只欠一個抱抱', '0')

  for (const name of ['東京', '家庭支出']) {
    await a.getByRole('navigation').getByRole('button', { name }).click()
    await shows(a, '帳都清了，只欠一個抱抱', '0')
  }
  await a.getByRole('button', { name: '全部', exact: true }).click()

  // 重新開啟後仍保持登入、資料還在
  await a.reload()
  await a.getByText('太太還款').first().waitFor()
  await a.getByRole('button', { name: '設定' }).click()
  await a.getByLabel('你的名字').fill('小傑')
  await a.getByRole('button', { name: '儲存' }).click()
  await b.getByText('小傑付款').first().waitFor()
  assert.deepEqual(errors, [])
  console.log('全部流程通過')
} finally {
  await browser.close()
  server.httpServer.close()
}
