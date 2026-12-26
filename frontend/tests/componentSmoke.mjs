// Opt-in: use an installed Playwright and an isolated headless Chromium profile.
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import { build } from 'vite'
import assert from 'node:assert/strict'

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright')
// Build in memory: no dev server, dependency re-optimization or live endpoints.
const { output } = await build({
  logLevel: 'error',
  build: {
    write: false,
    minify: false,
    rollupOptions: { input: 'tests/components.browser.js', preserveEntrySignatures: 'strict' }
  }
})
const entry = output.find(item => item.isEntry && item.name === 'components.browser') ||
  output.find(item => item.isEntry)
assert.ok(entry, 'Missing component suite')
const styles = output.filter(item => item.fileName.endsWith('.css'))
const url = 'http://127.0.0.1/'
const logo = await readFile(new URL('../public/cloudtrace.svg', import.meta.url))
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  })
  const page = await browser.newPage({ viewport: { width: 1360, height: 860 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', event => {
    if (event.type() === 'error' || event.text().includes('[Vue warn]')) errors.push(event.text())
  })
  // Never start the production app, connect to ROS, or open a camera.
  await page.route('**/*', route => {
    const request = route.request().url()
    if (request === url) return route.fulfill({
      contentType: 'text/html',
      body: '<!DOCTYPE html><html data-theme="light"><head>' +
        styles.map(x => '<link rel="stylesheet" href="/' + x.fileName + '">').join('') +
        '</head><body><div id="root" style="height:800px"></div></body></html>'
    })
    if (request.split('?')[0] === url + 'cloudtrace.svg') {
      return route.fulfill({
        contentType: 'image/svg+xml',
        body: logo
      })
    }
    const item = output.find(asset => url + asset.fileName === request)
    if (!item) {
      errors.push('Unexpected resource: ' + request)
      return route.abort()
    }
    return route.fulfill({
      contentType: item.fileName.endsWith('.css') ? 'text/css' : 'application/javascript',
      body: item.type === 'chunk' ? item.code : Buffer.from(item.source)
    })
  })
  await page.goto(url)
  const checks = await page.evaluate(async src => {
    const suite = await import(src)
    return suite.run()
  }, '/' + entry.fileName)
  assert.deepEqual(errors, [])
  console.log('Components passed:', checks.join(', '))
} finally {
  await browser?.close()
}
