/** What the engine knows is happening; a pack maps each to one of its clips. */
export type Moment = 'idle' | 'prompt' | 'thinking' | 'error' | 'done' | 'sleep' | 'wake'

/** The Catppuccin flavour frames are drawn in. */
export type Flavor = 'mocha' | 'latte'

export type Watch = {
  /** What is happening, as the engine sees it. */
  moment: Moment
  /** The clip playing now. */
  clip: string
  /** The tool running now, if any. */
  tool: string | null
  /** The tool that failed this turn, if one did; cleared by the next prompt. */
  failed: string | null
}

declare module 'claude-code' {
  interface PluginState {
    lowlight: {
      watch: Watch
      /** Where the pet stands on its runway, in cells, and which way it faces. */
      pos: { x: number; left: boolean }
      /** The pack in charge now, by name. */
      current: string | null
      /** Set by `/lowlight <pack>`; null = picked per project. */
      chosen: string | null
      isHidden: boolean
      /** The Catppuccin flavour the frames are drawn in, from the Claude Code theme. */
      flavor: Flavor
    }
  }
}
