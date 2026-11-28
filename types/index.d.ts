/** What the watcher is doing: drives the frames and the narrator line. */
export type Mood = 'idle' | 'work' | 'flinch' | 'sleep'

export type Watch = {
  mood: Mood
  /** The tool running now, or the one that just failed. */
  tool: string | null
}

declare module 'claude-code' {
  interface PluginState {
    lowlight: {
      watch: Watch
      /** The pack in charge now, by name. */
      current: string | null
      /** Set by `/lowlight <pack>`; null = picked per project. */
      chosen: string | null
      isHidden: boolean
    }
  }
}
