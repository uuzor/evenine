// Display studio: user-tunable G2 look. Honest limits first:
// the firmware has ONE fixed font — no face, no size, no bold. So "font size"
// is expressed as print density (chars per line), and style lives in the
// frame (borderWidth/radius/color), the glow (text brightness 0-15), the rule
// character, and the position markers. Everything here is SDK-real.
export type FrameStyle = 'classic' | 'soft' | 'heavy' | 'none'
export type RuleStyle = 'light' | 'heavy' | 'dots'
export type GlowStyle = 'standard' | 'high' | 'night'
export type MarkerStyle = 'circles' | 'blocks' | 'stars'
export type PrintStyle = 'standard' | 'large'
export type PaceStyle = 'slow' | 'steady' | 'fast'

export type DisplaySettings = {
  frame: FrameStyle
  rule: RuleStyle
  glow: GlowStyle
  marker: MarkerStyle
  print: PrintStyle
  pace: PaceStyle
}

export const DISPLAY_DEFAULTS: DisplaySettings = {
  frame: 'classic', rule: 'light', glow: 'standard', marker: 'circles', print: 'standard', pace: 'steady',
}

const KEY = 'wb-display'
let cached: DisplaySettings = { ...DISPLAY_DEFAULTS }

export function displaySettings(): DisplaySettings {
  return cached
}

export function ruleChar(): string {
  return cached.rule === 'heavy' ? '━' : cached.rule === 'dots' ? '·' : '─'
}

export function markerPair(): [string, string] {
  return cached.marker === 'blocks' ? ['■', '□'] : cached.marker === 'stars' ? ['★', '☆'] : ['●', '○']
}

export function glowColors(): { hdr: number; body: number; pager: number } {
  // Greyscale 0-15. Body 4 is today's look; high pushes to 7, night drops to 3.
  return cached.glow === 'high'
    ? { hdr: 4, body: 7, pager: 3 }
    : cached.glow === 'night'
      ? { hdr: 1, body: 3, pager: 1 }
      : { hdr: 2, body: 4, pager: 2 }
}

export function frameProps(): { borderWidth: number; borderRadius: number; borderColor: number; paddingLength: number } {
  switch (cached.frame) {
    case 'soft': return { borderWidth: 1, borderRadius: 8, borderColor: 5, paddingLength: 8 }
    case 'heavy': return { borderWidth: 2, borderRadius: 0, borderColor: 6, paddingLength: 8 }
    case 'none': return { borderWidth: 0, borderRadius: 0, borderColor: 5, paddingLength: 4 }
    default: return { borderWidth: 1, borderRadius: 0, borderColor: 5, paddingLength: 8 }
  }
}

// Character budgets shrink in large print: fewer words per line,
// same glyphs — the closest the firmware allows to "bigger text".
export function px(n: number): number {
  if (cached.print !== 'large') return n
  return Math.max(8, Math.round(n * 0.68))
}

export function budget(kind: 'head' | 'line' | 'wrap' | 'topic'): number {
  const large = cached.print === 'large'
  if (large) return kind === 'head' ? 26 : kind === 'line' ? 24 : kind === 'wrap' ? 30 : 14
  return kind === 'head' ? 40 : kind === 'line' ? 31 : kind === 'wrap' ? 44 : 20
}

// Words revealed per 250ms tick while an answer streams in.
// slow ~240wpm, steady ~480, fast ~960: match it to your reading speed.
export function paceWords(): number {
  return cached.pace === 'slow' ? 1 : cached.pace === 'fast' ? 4 : 2
}

function parse(raw: string | null): DisplaySettings {
  try {
    const p = raw ? JSON.parse(raw) : {}
    const pick = <T extends string>(v: unknown, opts: readonly T[], fb: T): T =>
      typeof v === 'string' && (opts as readonly string[]).includes(v) ? (v as T) : fb
    return {
      frame: pick(p.frame, ['classic', 'soft', 'heavy', 'none'] as const, DISPLAY_DEFAULTS.frame),
      rule: pick(p.rule, ['light', 'heavy', 'dots'] as const, DISPLAY_DEFAULTS.rule),
      glow: pick(p.glow, ['standard', 'high', 'night'] as const, DISPLAY_DEFAULTS.glow),
      marker: pick(p.marker, ['circles', 'blocks', 'stars'] as const, DISPLAY_DEFAULTS.marker),
      print: pick(p.print, ['standard', 'large'] as const, DISPLAY_DEFAULTS.print),
      pace: pick(p.pace, ['slow', 'steady', 'fast'] as const, DISPLAY_DEFAULTS.pace),
    }
  } catch {
    return { ...DISPLAY_DEFAULTS }
  }
}

export async function loadDisplay(bridge?: { getLocalStorage?: (k: string) => Promise<string> }): Promise<DisplaySettings> {
  let raw: string | null = null
  try {
    if (bridge?.getLocalStorage) raw = await bridge.getLocalStorage(KEY)
  } catch { /* sim/hardware may not support storage — fall through */ }
  if (!raw) {
    try { raw = localStorage.getItem(KEY) } catch { /* private mode */ }
  }
  cached = parse(raw)
  return cached
}

export async function saveDisplay(
  next: Partial<DisplaySettings>,
  bridge?: { setLocalStorage?: (k: string, v: string) => Promise<boolean> },
): Promise<DisplaySettings> {
  cached = { ...cached, ...next }
  const raw = JSON.stringify(cached)
  try {
    if (bridge?.setLocalStorage) await bridge.setLocalStorage(KEY, raw)
  } catch { /* non-fatal */ }
  try { localStorage.setItem(KEY, raw) } catch { /* private mode */ }
  return cached
}

// Factory reset for demos and first-run audits.
export async function resetDisplay(
  bridge?: { setLocalStorage?: (k: string, v: string) => Promise<boolean> },
): Promise<DisplaySettings> {
  cached = { ...DISPLAY_DEFAULTS }
  const raw = JSON.stringify(cached)
  try {
    if (bridge?.setLocalStorage) await bridge.setLocalStorage(KEY, raw)
  } catch { /* non-fatal */ }
  try { localStorage.setItem(KEY, raw) } catch { /* private mode */ }
  return cached
}

// Hash deep-link for sim testing + demo video:
// #frame=soft&rule=heavy&glow=night&marker=blocks&print=large
export function displayFromHash(): Partial<DisplaySettings> | null {
  try {
    const h = new URLSearchParams(location.hash.replace(/^#/, ''))
    const out: Partial<DisplaySettings> = {}
    let any = false
    for (const k of ['frame', 'rule', 'glow', 'marker', 'print', 'pace'] as const) {
      const v = h.get(k)
      if (v) { (out as Record<string, string>)[k] = v; any = true }
    }
    return any ? out : null
  } catch {
    return null
  }
}
