import UiPort from '../ports/UiPort.js'

export default class DialogueRenderer {
  #ui
  #surface
  #animator
  #layout
  #fontFamily
  #fontSize
  #boxWidth
  #boxHeight
  #bottomMargin
  #maxLines
  #topPanel
  #portraitRect
  #portraitImage
  #nameBlock
  #dialogueClip
  #linesStack
  #cursor
  #cursorAnimation

  constructor({ ui, surface, layout, fontFamily, fontSize, boxWidth = 700, boxHeight = 120, bottomMargin = 20, maxLines = 3 } = {}) {
    if (!ui) throw new Error('DialogueRenderer requires a UiPort instance')
    if (!surface) throw new Error('DialogueRenderer requires a fullscreen surface or parent container')
    if (!layout) throw new Error('DialogueRenderer requires a DialogueLayout')

    this.#ui = ui
    this.#surface = surface
    this.#animator = surface.getAnimator() || ui.createAnimator() || null
    this.#layout = layout
    this.#fontFamily = fontFamily
    this.#fontSize = fontSize
    this.#boxWidth = boxWidth
    this.#boxHeight = boxHeight
    this.#bottomMargin = bottomMargin
    this.#maxLines = maxLines

    this.#buildUI()
  }

  get cursor() { return this.#cursor }

  get isVisible() {
    return this.#dialogueClip.isVisible() ?? false
  }

  get wrapWidth() { return this.#boxWidth - 80 }

  get lineContainerWidth() { return this.#boxWidth - 40 }

  get lineHeight() { return this.#fontSize + this.#layout.linePadding }

  show() {
    this.#topPanel.setVisibility(true)
    this.#dialogueClip.setVisibility(true)
    this.hideCursor()
  }

  hide() {
    this.#topPanel.setVisibility(false)
    this.#dialogueClip.setVisibility(false)
    this.hideCursor()
  }

  showCursor() {
    this.#cursor.setVisibility(true)
  }

  hideCursor() {
    this.#cursor.setVisibility(false)
  }

  setBottomMargin(pixels) {
    this.#bottomMargin = pixels
    if (this.#dialogueClip) this.#dialogueClip.setLayout({ top: -pixels })
    if (this.#topPanel) this.#topPanel.setLayout({ top: -(this.#boxHeight + pixels) })
  }

  updateSpeakerDisplay({ name, portraitUrl } = {}) {
    if (this.#nameBlock) this.#nameBlock.setText(name || '')
    if (this.#portraitImage) this.#portraitImage.setSource(portraitUrl || '')
  }

  clearLines() {
    if (!this.#linesStack) return
    const children = this.#linesStack.getChildren() || []
    children.forEach(child => this.#linesStack.removeChild(child))
    this.#linesStack.setLayout({ top: 0 })
  }

  get lineCount() {
    const children = this.#linesStack.getChildren()
    return children.length
  }

  createLineContainer() {
    return this.#ui.createStackPanel({
      orientation: UiPort.StackOrientation.HORIZONTAL,
      width: `${this.lineContainerWidth}px`,
      height: `${this.lineHeight}px`,
      paddingTop: '0px',
      paddingLeft: '0px',
      paddingRight: '0px',
      horizontalAlignment: UiPort.HorizontalAlignment.LEFT,
      verticalAlignment: UiPort.VerticalAlignment.TOP,
    })
  }

  addLineContainer(container) {
    this.#linesStack.addChild(container)
  }

  removeFirstLine() {
    if (!this.#linesStack) return
    const children = this.#linesStack.getChildren()
    if (!children.length) return
    this.#linesStack.removeChild(children[0])
  }

  scrollUpOneLine(lineHeight = this.lineHeight) {
    return new Promise(resolve => {
      const stack = this.#linesStack
      if (!stack) {
        resolve()
        return
      }
      const layout = stack.getLayout('top') ?? 0
      const fromTop = toPixels(layout)
      const toTop = fromTop - lineHeight

      const finish = () => {
        const children = stack.getChildren()
        if (children.length) stack.removeChild(children[0])
        stack.setLayout({ top: 0 })
        resolve()
      }

      if (!this.#animator) {
        finish()
        return
      }

      this.#animator.stop(stack, 'topInPixels')
      this.#animator.animate(stack, [
        {
          property: 'topInPixels',
          keyframes: [
            { frame: 0, value: fromTop },
            { frame: 15, value: toTop }
          ],
          easing: UiPort.AnimationEasing.CUBIC_IN_OUT,
        }
      ], {
        fps: 60,
        fromFrame: 0,
        toFrame: 15,
        onComplete: finish,
      })
    })
  }

  addGlyph(container, letter) {
    const glyph = letter.char
    const block = this.#ui.createTextBlock({
      text: glyph === ' ' ? '\u00A0' : glyph,
      fontFamily: this.#fontFamily,
      fontSize: `${this.#fontSize}px`,
      textWrapping: false,
      paddingTop: '0px',
      paddingLeft: '0px',
      paddingRight: '0px',
      horizontalAlignment: UiPort.HorizontalAlignment.LEFT,
      verticalAlignment: UiPort.VerticalAlignment.TOP,
      textHorizontalAlignment: UiPort.TextHorizontalAlignment.LEFT,
      textVerticalAlignment: UiPort.TextVerticalAlignment.TOP,
    })
    const glyphWidth = Math.ceil(Math.max(1, this.#layout.measureGlyph(glyph || ' ')))
    block.setLayout({ width: `${glyphWidth}px` })
    if (letter.color) block.setColor(letter.color)
    container.addChild(block)
    return block
  }


  applyPerLetterEffects(control, effects) {
    for (const effect of effects) {
      const [name, params] = effect.split(':')
      if (name === 'wiggle') {
        const [amp = 2, speed = 6] = (params || '2-6').split('-').map(Number)
        this.#animator.animate(control, [
          {
            property: 'rotation',
            keyframes: [
              { frame: 0, value: -amp / 10 },
              { frame: Math.floor(speed / 2), value: amp / 10 },
              { frame: speed, value: 0 }
            ],
          }
        ], { fps: 30, fromFrame: 0, toFrame: speed, loopMode: UiPort.AnimationLoopMode.CYCLE })
      } else if (name === 'shake') {
        const [amp = 4, speed = 8] = (params || '4-8').split('-').map(Number)
        this.#animator.animate(control, [
          {
            property: 'paddingLeftInPixels',
            keyframes: [
              { frame: 0, value: 0 },
              { frame: Math.floor(speed / 2), value: amp },
              { frame: speed, value: 0 }
            ],
          }
        ], { fps: 60, fromFrame: 0, toFrame: speed, loopMode: UiPort.AnimationLoopMode.CYCLE })
      } else if (name === 'scale') {
        const [target = 1.2, speed = 10] = (params || '1.2-10').split('-').map(Number)
        this.#animator.animate(control, [
          {
            property: 'scaleX',
            keyframes: [
              { frame: 0, value: 1 },
              { frame: Math.floor(speed / 2), value: target },
              { frame: speed, value: 1 }
            ],
          },
          {
            property: 'scaleY',
            keyframes: [
              { frame: 0, value: 1 },
              { frame: Math.floor(speed / 2), value: target },
              { frame: speed, value: 1 }
            ],
          }
        ], { fps: 30, fromFrame: 0, toFrame: speed })
      }
    }
  }

  #buildUI() {
    this.#topPanel = this.#ui.createStackPanel({
      orientation: UiPort.StackOrientation.HORIZONTAL,
      width: `${this.#boxWidth}px`,
      height: '64px',
      horizontalAlignment: UiPort.HorizontalAlignment.CENTER,
      verticalAlignment: UiPort.VerticalAlignment.BOTTOM,
      top: -(this.#boxHeight + this.#bottomMargin),
    })
    this.#surface.addChild(this.#topPanel)

    this.#portraitRect = this.#ui.createRectangle({
      width: '64px',
      height: '64px',
      background: 'transparent',
      cornerRadius: 8,
      horizontalAlignment: UiPort.HorizontalAlignment.LEFT,
      verticalAlignment: UiPort.VerticalAlignment.BOTTOM,
    })
    this.#topPanel.addChild(this.#portraitRect)

    this.#portraitImage = this.#ui.createImage({
      name: 'portrait',
      width: '64px',
      height: '64px',
    })
    this.#portraitRect.addChild(this.#portraitImage)

    this.#nameBlock = this.#ui.createTextBlock({
      text: '',
      fontFamily: this.#fontFamily,
      fontSize: `${Math.max(14, this.#fontSize * 0.9)}px`,
      textHorizontalAlignment: UiPort.TextHorizontalAlignment.LEFT,
      paddingLeft: '8px',
      horizontalAlignment: UiPort.HorizontalAlignment.LEFT,
      verticalAlignment: UiPort.VerticalAlignment.BOTTOM,
    })
    this.#topPanel.addChild(this.#nameBlock)

    this.#dialogueClip = this.#ui.createRectangle({
      width: `${this.#boxWidth}px`,
      height: `${this.#boxHeight}px`,
      background: 'black',
      color: 'white',
      thickness: 2,
      cornerRadius: 6,
      horizontalAlignment: UiPort.HorizontalAlignment.CENTER,
      verticalAlignment: UiPort.VerticalAlignment.BOTTOM,
      top: -this.#bottomMargin,
      pointerBlocker: true,
      clipChildren: true,
    })
    this.#surface.addChild(this.#dialogueClip)

    this.#linesStack = this.#ui.createStackPanel({
      orientation: UiPort.StackOrientation.VERTICAL,
      width: `${this.#boxWidth - 20}px`,
      height: `${this.#boxHeight}px`,
      paddingTop: '18px',
      paddingLeft: '10px',
      verticalAlignment: UiPort.VerticalAlignment.TOP,
    })
    this.#dialogueClip.addChild(this.#linesStack)

    this.#cursor = this.#ui.createTextBlock({
      text: '\u25BA',
      color: 'white',
      fontSize: 24,
      textHorizontalAlignment: UiPort.TextHorizontalAlignment.RIGHT,
      textVerticalAlignment: UiPort.TextVerticalAlignment.BOTTOM,
      paddingRight: '6px',
      paddingBottom: '4px',
      isVisible: false,
    })
    this.#dialogueClip.addChild(this.#cursor)

    if (this.#animator) {
      this.#cursorAnimation = this.#animator.animate(this.#cursor, [
        {
          property: 'alpha',
          keyframes: [
            { frame: 0, value: 1 },
            { frame: 15, value: 0 },
            { frame: 30, value: 1 },
          ],
        }
      ], { fps: 10, fromFrame: 0, toFrame: 30, loopMode: UiPort.AnimationLoopMode.CYCLE })
    }
  }
}

function toPixels(value) {
  if (typeof value === 'number') return value
  if (typeof value === 'string') {
    const parsed = parseFloat(value)
    return Number.isFinite(parsed) ? parsed : 0
  }
  if (value && typeof value === 'object' && 'value' in value) {
    return Number(value.value) || 0
  }
  return 0
}
