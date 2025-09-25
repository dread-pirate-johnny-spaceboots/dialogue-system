export default class DialogueAudio {
  #audioCtx
  #rng

  constructor({ rng } = {}) {
    this.#audioCtx = null
    this.#rng = rng || null
  }

  setRng(rng) {
    this.#rng = rng || null
  }

  ensureAudio() {
    if (this.#audioCtx) return
    try {
      this.#audioCtx = new (window.AudioContext || window.webkitAudioContext)()
    } catch (error) {
      this.#audioCtx = null
    }
  }

  playTone(baseFreq = 800, variation = 100, duration = 0.06) {
    if (!this.#audioCtx) return
    try {
      const ctx = this.#audioCtx
      const oscillator = ctx.createOscillator()
      const gain = ctx.createGain()
      oscillator.type = 'sine'
      const source = this.#rng
      const fuzz = source ? (source.random() - 0.5) * variation : 0
      oscillator.frequency.value = baseFreq + fuzz
      gain.gain.value = 0.02
      oscillator.connect(gain)
      gain.connect(ctx.destination)
      oscillator.start()
      oscillator.stop(ctx.currentTime + duration)
    } catch (error) {
      // failures should not break the dialogue flow
    }
  }
}
