import DialogueLayout from './DialogueLayout'
import DialogueRenderer from './DialogueRenderer'
import DialogueAudio from './DialogueAudio'
import DialogueRunner from './DialogueRunner'

export default class DialogueSystem {
  #layout
  #renderer
  #audio
  #runner
  #speakers
  #activeSpeaker
  #executionContext
  #rng
  #scheduler
  #callback

  constructor({ ui, surface, scene, fontFamily, fontSize, boxWidth = 700, boxHeight = 120, bottomMargin = 20, maxLines = 3, speakers = {}, rng, executionContext, scheduler } = {}) {
    if (!ui) throw new Error('DialogueSystem requires a UiPort instance')
    if (!surface) throw new Error('DialogueSystem requires a fullscreen surface or parent container')
    if (!fontFamily || !fontSize) throw new Error('fontFamily and fontSize must be provided and are immutable')

    this.scene = scene
    this.fontFamily = fontFamily
    this.fontSize = fontSize
    this.boxWidth = boxWidth
    this.boxHeight = boxHeight
    this.bottomMargin = bottomMargin
    this.maxLines = maxLines

    this.#speakers = { ...speakers }
    this.#activeSpeaker = null
    this.#executionContext = executionContext
    this.#rng = rng || this.#executionContext.rng || null
    this.#scheduler = null
    this.#callback = null

    this.#layout = new DialogueLayout({ fontFamily, fontSize })
    this.#renderer = new DialogueRenderer({ ui, surface, layout: this.#layout, fontFamily, fontSize, boxWidth, boxHeight, bottomMargin, maxLines })
    this.#audio = new DialogueAudio({ rng: this.#rng })
    this.#runner = new DialogueRunner({
      layout: this.#layout,
      renderer: this.#renderer,
      audio: this.#audio,
      maxLines,
      scheduler: null,
      getSpeaker: this.#getSpeaker.bind(this),
      onActiveSpeaker: this.#handleRunnerActiveSpeaker.bind(this)
    })

    const resolvedScheduler = scheduler || this.#executionContext.scheduler || null
    if (resolvedScheduler) this.setScheduler(resolvedScheduler)

    this.cursor = this.#renderer.cursor

    this.setBottomMargin(bottomMargin)
    this.hide()
  }

  setRng(rng) {
    this.#rng = rng || null
    this.#audio.setRng(this.#rng)
  }

  setScheduler(scheduler) {
    this.#runner.setScheduler(scheduler)
    this.#scheduler = scheduler
  }

  setExecutionContext(executionContext) {
    if (executionContext && (!executionContext.scheduler || typeof executionContext.scheduler.setTimeout !== 'function')) {
      throw new Error('DialogueSystem execution context requires a scheduler with setTimeout')
    }
    this.#executionContext = executionContext || null
    if (!this.#rng && this.#executionContext.rng) {
      this.setRng(this.#executionContext.rng)
    }
    if (this.#executionContext.scheduler) {
      this.setScheduler(this.#executionContext.scheduler)
    }
  }

  onKeyUp(event) {
    if (event.key === 'Enter') {
      const cursorVisible = this.#isCursorVisible()

      if (cursorVisible && this.#callback) {
        const callback = this.#callback
        this.#callback = null
        callback()
      } else if (!cursorVisible) {
        this.skip()
      }
    }
  }

  prewarmGlyphs(sample) {
    this.#layout.prewarmGlyphs(sample)
  }

  show() {
    this.#renderer.show()
  }

  hide() {
    this.#renderer.hide()
  }

  get isVisible() {
    return this.#renderer.isVisible
  }

  setBottomMargin(pixels) {
    this.bottomMargin = pixels
    this.#renderer.setBottomMargin(pixels)
  }

  registerSpeaker(id, { name, portraitUrl = '', toneConfig = {}, baseSpeed = 40 } = {}) {
    this.#speakers[id] = { name, portraitUrl, toneConfig, baseSpeed }
  }

  setActiveSpeaker(id) {
    this.#setActiveSpeaker(id)
  }

  say(text, opts = {}) {
    if (!this.#activeSpeaker) throw new Error('No active speaker set. Call setActiveSpeaker(id) first.')
    this.#renderer.hideCursor()
    this.#runner.enqueue({ speakerId: this.#activeSpeaker, text, opts })
    if (opts.callback) {
      this.#callback = opts.callback
    }
  }

  skip() {
    this.#runner.skip()
  }

  get speakers() { return this.#speakers }

  get activeSpeaker() { return this.#activeSpeaker }

  #isCursorVisible() {
    const cursor = this.cursor
    if (!cursor) return false
    if (typeof cursor.isVisible === 'function') return Boolean(cursor.isVisible())
    return Boolean(cursor.isVisible)
  }

  #handleRunnerActiveSpeaker(id) {
    this.#setActiveSpeaker(id, { cancelRunning: false })
  }

  #setActiveSpeaker(id, { cancelRunning = true } = {}) {
    if (!this.#speakers[id]) throw new Error('Unknown speaker: ' + id)
    if (cancelRunning) this.#runner.cancelActiveTask()
    this.#activeSpeaker = id
    const speaker = this.#speakers[id]
    this.#renderer.updateSpeakerDisplay({ name: speaker.name, portraitUrl: speaker.portraitUrl })
    this.#renderer.clearLines()
  }

  #getSpeaker(id) {
    return this.#speakers[id]
  }
}
