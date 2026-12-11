import { writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { GALLERY_FILE, galleryEntries, renderGalleryFile } from './gallery-puzzles.mjs'

const browser = await chromium.launch()
try {
  await writeFile(GALLERY_FILE, renderGalleryFile(await galleryEntries(browser)))
} finally {
  await browser.close()
}
