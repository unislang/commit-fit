// @vitest-environment jsdom
/** @file Check language navigation without network access. */
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest'
import { languagePicker } from './locale.js'
describe('locale.ts', () => {
  const go = vi.fn()
  beforeEach(vi.clearAllMocks)
  afterEach(() => {
    vi.restoreAllMocks()
    document.body.replaceChildren()
    document.documentElement.removeAttribute('lang')
  })
  describe('languagePicker', () => {
    it('should tolerate a missing report shell', () => {
      languagePicker(document, go)
      expect(go).toHaveBeenCalledTimes(0)
    })
    it('should work without navigation or a skip link in an embedded shell', () => {
      const picker = document.createElement('select')
      picker.id = 'reportLocale'
      document.body.append(picker)
      languagePicker(document, go)
      expect(document.documentElement.lang).toBe('en')
      expect(go).toHaveBeenCalledTimes(0)
    })
    it('should keep the current view and any existing query parameters', () => {
      const picker = document.createElement('select')
      picker.id = 'reportLocale'
      picker.append(new Option('English', 'en'), new Option('Español', 'es'))
      const skip = document.createElement('a')
      skip.className = 'skip'
      const log = document.createElement('a')
      log.id = 'changesLink'
      log.append('Log', document.createElement('span'))
      document.body.append(skip, picker, log, document.createElement('nav'))
      languagePicker(document, go)
      expect(skip.textContent).toBe('Skip to content')
      expect(log.textContent).toBe('Change log')
      expect(log.children.length).toBe(1)
      picker.value = 'es'
      picker.dispatchEvent(new Event('change'))
      const target = new URL(document.URL)
      target.searchParams.set('lang', 'es')
      expect(go).toHaveBeenCalledExactlyOnceWith(target.href)
    })
  })
})
