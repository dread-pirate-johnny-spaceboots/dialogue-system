export default class DialogueLayout {
  #fontFamily
  #fontSize
  #glyphCache
  #measureCtx
  #linePadding

  constructor({ fontFamily, fontSize, linePadding = 8 } = {}) {
    if (!fontFamily || !fontSize) {
      throw new Error('DialogueLayout requires fontFamily and fontSize')
    }
    this.#fontFamily = fontFamily
    this.#fontSize = fontSize
    this.#linePadding = linePadding
    this.#glyphCache = new Map()
    this.#measureCtx = this.#createMeasureContext()
  }

  get fontFamily() { return this.#fontFamily }

  get fontSize() { return this.#fontSize }

  get linePadding() { return this.#linePadding }

  prewarmGlyphs(sample = '') {
    for (const ch of sample) this.measureGlyph(ch)
  }

  measureGlyph(ch) {
    if (!ch) return 0
    if (this.#glyphCache.has(ch)) return this.#glyphCache.get(ch)
    const metrics = this.#measureCtx.measureText(ch)
    const width = metrics.width || (metrics.actualBoundingBoxRight || ch.length)
    this.#glyphCache.set(ch, width)
    return width
  }

  measureTextWidth(str) {
    return this.#measureCtx.measureText(str || '').width
  }

  createLetters(raw) {
    const tokens = this.#parseControlTokens(raw || '')
    return this.#expandParsedToLetters(tokens)
  }

  packLettersIntoLines(letters, maxWidth) {
    const lines = []
    let current = []
    let currentWidth = 0
    for (const letter of letters) {
      const width = Math.max(1, this.measureGlyph(letter.char))
      if (currentWidth + width > maxWidth && current.length > 0) {
        lines.push(current)
        current = [letter]
        currentWidth = width
      } else {
        current.push(letter)
        currentWidth += width
      }
    }
    if (current.length) lines.push(current)
    return lines
  }

  #createMeasureContext() {
    const canvas = document.createElement('canvas')
    canvas.width = 2048
    canvas.height = 256
    const ctx = canvas.getContext('2d')
    ctx.font = `${this.#fontSize}px ${this.#fontFamily}`
    return ctx
  }

  #parseControlTokens(raw) {
    const tokens = []
    let i = 0
    while (i < raw.length) {
      const start = raw.indexOf('[', i)
      if (start === -1) {
        tokens.push({ type: 'text', value: raw.slice(i) })
        break
      }
      if (start > i) tokens.push({ type: 'text', value: raw.slice(i, start) })
      const end = raw.indexOf(']', start)
      if (end === -1) {
        tokens.push({ type: 'text', value: raw.slice(start) })
        break
      }
      const inside = raw.slice(start + 1, end)
      if (inside.startsWith('pause=')) tokens.push({ type: 'pause', value: parseInt(inside.split('=')[1], 10) || 0 })
      else if (inside.startsWith('color=')) tokens.push({ type: 'color', value: inside.split('=')[1] })
      else if (inside === '/color') tokens.push({ type: 'color_end' })
      else if (inside.startsWith('effect=')) tokens.push({ type: 'effect_start', value: inside.split('=')[1] })
      else if (inside === '/effect') tokens.push({ type: 'effect_end' })
      else tokens.push({ type: 'text', value: '[' + inside + ']' })
      i = end + 1
    }
    return tokens
  }

  #expandParsedToLetters(parsed) {
    const letters = []
    const activeEffects = []
    let currentColor = null
    for (const token of parsed) {
      if (token.type === 'text') {
        const txt = token.value
        for (const ch of txt) {
          letters.push({ char: ch, color: currentColor, effects: [...activeEffects], speedModifier: 1 })
        }
      } else if (token.type === 'pause') {
        if (letters.length) {
          letters[letters.length - 1].speedModifier = Math.max(1, Math.round(token.value / 40))
        }
      } else if (token.type === 'color') {
        currentColor = token.value
      } else if (token.type === 'color_end') {
        currentColor = null
      } else if (token.type === 'effect_start') {
        activeEffects.push(token.value)
      } else if (token.type === 'effect_end') {
        activeEffects.pop()
      }
    }
    return letters
  }
}
