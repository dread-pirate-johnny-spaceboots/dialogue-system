export default class DialogueRunner {
  #layout
  #renderer
  #audio
  #scheduler
  #maxLines
  #queue
  #running
  #skipAllRequested
  #skipListener
  #currentTask
  #getSpeaker
  #onActiveSpeaker

  constructor({ layout, renderer, audio, scheduler, maxLines = 3, getSpeaker, onActiveSpeaker } = {}) {
    if (!layout) throw new Error('DialogueRunner requires a DialogueLayout')
    if (!renderer) throw new Error('DialogueRunner requires a DialogueRenderer')
    if (!audio) throw new Error('DialogueRunner requires a DialogueAudio')
    if (typeof getSpeaker !== 'function') throw new Error('DialogueRunner requires a getSpeaker callback')
    if (typeof onActiveSpeaker !== 'function') throw new Error('DialogueRunner requires an onActiveSpeaker callback')

    this.#layout = layout
    this.#renderer = renderer
    this.#audio = audio
    this.#scheduler = null
    this.#maxLines = maxLines
    this.#getSpeaker = getSpeaker
    this.#onActiveSpeaker = onActiveSpeaker

    this.#queue = []
    this.#running = false
    this.#skipAllRequested = false
    this.#skipListener = null
    this.#currentTask = null

    if (scheduler) this.setScheduler(scheduler)
  }

  setScheduler(scheduler) {
    if (!scheduler || typeof scheduler.setTimeout !== 'function') {
      throw new Error('DialogueRunner requires a scheduler with setTimeout')
    }
    this.#scheduler = scheduler
  }

  enqueue({ speakerId, text, opts = {} }) {
    this.#queue.push({ speakerId, text, opts })
    this.#processQueue()
  }

  skip() {
    this.#skipAllRequested = true
    if (this.#skipListener) this.#skipListener()
  }

  cancelActiveTask() {
    if (this.#currentTask && typeof this.#currentTask.cancel === 'function') {
      this.#currentTask.cancel()
    }
    this.#currentTask = null
  }

  async #processQueue() {
    if (this.#running) return
    this.#running = true
    while (this.#queue.length) {
      const job = this.#queue.shift()
      this.#onActiveSpeaker(job.speakerId)
      try {
        await this.#runJob(job)
      } catch (error) {
        if (!(error && error.canceled)) throw error
        this.#running = false
        return
      }
    }
    this.#running = false
    this.#renderer.showCursor()
  }

  async #runJob({ speakerId, text, opts }) {
    const letters = this.#layout.createLetters(text)
    const lines = this.#layout.packLettersIntoLines(letters, this.#renderer.wrapWidth)

    for (let index = 0; index < lines.length; index++) {
      const lineLetters = lines[index]

      if (this.#renderer.lineCount >= this.#maxLines) {
        await this.#renderer.scrollUpOneLine(this.#layout.fontSize + this.#layout.linePadding)
      }

      const revealPromise = this.#revealLine(lineLetters, opts, this.#getSpeaker(speakerId))
      this.#currentTask = revealPromise
      try {
        await revealPromise
      } catch (error) {
        if (error && error.canceled) {
          this.#currentTask = null
          return
        }
        throw error
      }
      this.#currentTask = null

      if (this.#skipAllRequested) {
        this.#renderRemainingLines(lines, index + 1)
        this.#skipAllRequested = false
        break
      }
    }
  }

  #revealLine(lineLetters, opts, speaker) {
    const cancelable = this.#makeCancelablePromise(async (resolve, reject) => {
      const container = this.#renderer.createLineContainer()
      this.#renderer.addLineContainer(container)

      this.#audio.ensureAudio()
      const toneCfg = (speaker && speaker.toneConfig) || { baseFreq: 800, variation: 100, lettersPerTone: 3 }
      let lettersSinceTone = 0

      let index = 0
      let skipRequested = false

      const onSkip = () => { skipRequested = true }
      this.#skipListener = onSkip

      const baseDelay = opts.speed || (speaker && speaker.baseSpeed) || 40

      try {
        while (index < lineLetters.length) {
          if (skipRequested) {
            for (let remaining = index; remaining < lineLetters.length; remaining++) {
              this.#renderer.addGlyph(container, lineLetters[remaining])
            }
            break
          }

          const letter = lineLetters[index]
          const block = this.#renderer.addGlyph(container, letter)
          if (letter.effects && letter.effects.length) {
            this.#renderer.applyPerLetterEffects(block, letter.effects)
          }

          lettersSinceTone++
          if (lettersSinceTone >= (toneCfg.lettersPerTone || 3)) {
            lettersSinceTone = 0
            this.#audio.playTone(toneCfg.baseFreq || 800, toneCfg.variation || 80)
          }

          const delay = baseDelay * (letter.speedModifier || 1)
          await this.#sleep(delay)
          index++
        }

        await this.#sleep(60)
        resolve()
      } catch (error) {
        reject(error)
      } finally {
        this.#skipListener = null
      }
    })
    cancelable.catch(() => {})
    return cancelable
  }

  #renderRemainingLines(lines, startIndex) {
    for (let li = startIndex; li < lines.length; li++) {
      if (this.#renderer.lineCount >= this.#maxLines) {
        this.#renderer.removeFirstLine()
      }

      const container = this.#renderer.createLineContainer()
      this.#renderer.addLineContainer(container)
      const lineLetters = lines[li]
      for (const letter of lineLetters) {
        this.#renderer.addGlyph(container, letter)
      }
    }
  }

  #makeCancelablePromise(executor) {
    let cancel
    const promise = new Promise((resolve, reject) => {
      cancel = () => reject({ canceled: true })
      executor(resolve, reject)
    })
    promise.cancel = cancel
    return promise
  }

  #sleep(ms) {
    if (!this.#scheduler) {
      throw new Error('DialogueRunner requires a scheduler before sleeping')
    }
    return new Promise(resolve => this.#scheduler.setTimeout(resolve, ms))
  }
}
