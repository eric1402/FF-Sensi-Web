import type { DeviceProfileInput } from './orders'

const OFFICIAL_NEWS_URL = 'https://ff.garena.com/en/news/'
const OFFICIAL_ARTICLE_FALLBACK = 'https://ff.garena.com/en/article/1761'

function cleanHtml(html: string) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
}

async function fetchLatestOfficialPatch() {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 8_000)
  try {
    const newsResponse = await fetch(OFFICIAL_NEWS_URL, {
      signal: controller.signal,
      headers: { 'user-agent': 'SensiStore/1.0 (official patch notes lookup)' },
    })
    if (!newsResponse.ok) throw new Error('Garena news page unavailable')
    const newsHtml = await newsResponse.text()
    const links = [...newsHtml.matchAll(/<a\b[^>]*href=["']([^"']*\/article\/\d+[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)]
    const latestPatch = links.find((match) => /patch\s*note|patch\s*notes/i.test(cleanHtml(match[2] ?? '')))
    const articleHref = latestPatch?.[1]
    const articleUrl = articleHref
      ? new URL(articleHref, 'https://ff.garena.com').toString()
      : OFFICIAL_ARTICLE_FALLBACK
    const articleResponse = await fetch(articleUrl, { signal: controller.signal })
    if (!articleResponse.ok) throw new Error('Garena patch article unavailable')
    const articleHtml = await articleResponse.text()
    const article = cleanHtml(articleHtml).slice(0, 22_000)
    const version = cleanHtml(latestPatch?.[2] ?? articleHtml).match(/OB\s*\d+/i)?.[0]?.replace(/\s+/g, '')
      ?? article.match(/OB\s*\d+/i)?.[0]?.replace(/\s+/g, '')
      ?? 'latest official patch'
    return { version, url: articleUrl, article }
  } finally {
    clearTimeout(timeout)
  }
}

function getBaseline(profile: DeviceProfileInput) {
  if (profile.platform === 'iphone') {
    return { general: 200, redDot: 195, scope2x: 190, scope4x: 185, sniper: 110, freeLook: 150 }
  }

  const baselines = {
    '4GB': { general: 180, redDot: 175, scope2x: 155, scope4x: 140, sniper: 90, freeLook: 120 },
    '6GB': { general: 170, redDot: 168, scope2x: 155, scope4x: 135, sniper: 90, freeLook: 100 },
    '8GB': { general: 165, redDot: 160, scope2x: 150, scope4x: 130, sniper: 85, freeLook: 110 },
    '12GB+': { general: 155, redDot: 155, scope2x: 145, scope4x: 125, sniper: 80, freeLook: 105 },
  } satisfies Record<DeviceProfileInput['ram'], Record<string, number>>
  return baselines[profile.ram]
}

function clampSlider(value: unknown) {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return null
  return Math.max(0, Math.min(200, Math.round(numeric)))
}

function clampAroundBaseline(value: number, baseline: number) {
  return Math.max(baseline - 5, Math.min(baseline + 5, value))
}

export async function generateDeviceSensi(profile: DeviceProfileInput) {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) throw new Error('GEMINI_API_KEY is not configured')

  const patch = await fetchLatestOfficialPatch()
  const baseline = getBaseline(profile)
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
  const requestBody = JSON.stringify({
      systemInstruction: {
        parts: [{ text: 'You create cautious manual Free Fire MAX sensitivity starting points. Use the official patch notes only to identify changes relevant to aim, sensitivity sliders, input, or performance. If there are none, say so and use the supplied SensiStore baseline as the starting reference. Never claim a setting is official or guarantees headshots. Return only valid JSON matching the requested schema.' }],
      },
      contents: [{
        role: 'user',
        parts: [{ text: [
          `Create six 0-200 Free Fire MAX slider values for this device: ${profile.deviceModel}.`,
          `Platform: ${profile.platform}; RAM: ${profile.ram}; refresh rate: ${profile.refreshRate}; style: ${profile.playStyle}.`,
          `Official Garena patch: ${patch.version} (${patch.url}). Official patch text: ${patch.article}`,
          `Starting baseline derived from the store's uploaded PDF: ${JSON.stringify(baseline)}. Adjust conservatively only if the supplied official patch notes indicate a relevant change; otherwise tune at most 5 points per slider for the device/style.`,
          'Return JSON with: general, redDot, scope2x, scope4x, sniper, freeLook (integers 0-200), patchVersion (string), patchUrl (string), patchAffectsSensitivity (boolean), note (short string).',
        ].join('\n') }],
      }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            general: { type: 'INTEGER' },
            redDot: { type: 'INTEGER' },
            scope2x: { type: 'INTEGER' },
            scope4x: { type: 'INTEGER' },
            sniper: { type: 'INTEGER' },
            freeLook: { type: 'INTEGER' },
            patchVersion: { type: 'STRING' },
            patchUrl: { type: 'STRING' },
            patchAffectsSensitivity: { type: 'BOOLEAN' },
            note: { type: 'STRING' },
          },
          required: ['general', 'redDot', 'scope2x', 'scope4x', 'sniper', 'freeLook', 'patchVersion', 'patchUrl', 'patchAffectsSensitivity', 'note'],
        },
      },
  })
  let response: Response | undefined
  for (let attempt = 0; attempt < 3; attempt++) {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: requestBody,
      signal: AbortSignal.timeout(20_000),
    })
    if (response.ok) break
    const isTransient = [429, 500, 502, 503, 504].includes(response.status)
    if (!isTransient || attempt === 2) throw new Error(`Gemini API error (${response.status})`)
    await new Promise((resolve) => setTimeout(resolve, 750 * (attempt + 1)))
  }
  if (!response?.ok) throw new Error('Gemini API request did not complete')
  const payload = await response.json() as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
  }
  const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('')
  if (!text) throw new Error('Gemini returned an empty sensitivity profile')

  const parsed = JSON.parse(text) as Record<string, unknown>
  const values = {
    general: clampSlider(parsed.general),
    redDot: clampSlider(parsed.redDot),
    scope2x: clampSlider(parsed.scope2x),
    scope4x: clampSlider(parsed.scope4x),
    sniper: clampSlider(parsed.sniper),
    freeLook: clampSlider(parsed.freeLook),
  }
  if (Object.values(values).some((value) => value === null)) {
    throw new Error('Gemini returned invalid sensitivity values')
  }

  const patchAffectsSensitivity = /sensitivity\s+(?:slider|setting|settings|range|cap)|input\s+sensitivity/i.test(patch.article)
  const boundedValues = {
    general: clampAroundBaseline(values.general as number, baseline.general),
    redDot: clampAroundBaseline(values.redDot as number, baseline.redDot),
    scope2x: clampAroundBaseline(values.scope2x as number, baseline.scope2x),
    scope4x: clampAroundBaseline(values.scope4x as number, baseline.scope4x),
    sniper: clampAroundBaseline(values.sniper as number, baseline.sniper),
    freeLook: clampAroundBaseline(values.freeLook as number, baseline.freeLook),
  }

  return {
    ...boundedValues,
    scale: '0-200',
    patchVersion: typeof parsed.patchVersion === 'string' ? parsed.patchVersion : patch.version,
    patchUrl: typeof parsed.patchUrl === 'string' ? parsed.patchUrl : patch.url,
    patchAffectsSensitivity,
    note: !patchAffectsSensitivity
      ? `The official ${patch.version} notes do not mention sensitivity slider changes. These values are a device-specific starting baseline.`
      : typeof parsed.note === 'string' ? parsed.note.slice(0, 240) : 'Starting baseline only; tune to your device and play style.',
    generatedAt: new Date().toISOString(),
  }
}
