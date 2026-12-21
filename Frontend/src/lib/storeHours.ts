const STORE_TIME_ZONE = 'Asia/Kolkata'

export interface StoreHoursConfig {
  opensAtMinute: number
  closesAtMinute: number
  manualMode: 'scheduled' | 'open' | 'closed'
}

export interface StoreHoursStatus extends StoreHoursConfig {
  isOpen: boolean
  nextOpenAt: string
  closesAt: string | null
  message: string
}

function formatTime(minuteOfDay: number) {
  const date = new Date(Date.UTC(2020, 0, 1, Math.floor(minuteOfDay / 60), minuteOfDay % 60))
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' }).format(date)
}

export function getStoreHoursStatus(
  now = new Date(),
  { opensAtMinute = 660, closesAtMinute = 1200, manualMode = 'scheduled' }: StoreHoursConfig = { opensAtMinute: 660, closesAtMinute: 1200, manualMode: 'scheduled' },
): StoreHoursStatus {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: STORE_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)
  const part = (type: string) => Number(parts.find((value) => value.type === type)?.value)
  const year = part('year')
  const month = part('month')
  const day = part('day')
  const hour = part('hour')
  const minute = part('minute')
  const currentMinute = hour * 60 + minute
  const isBeforeClosing = currentMinute < closesAtMinute
  const isOpen = manualMode !== 'closed' && isBeforeClosing && (manualMode === 'open' || currentMinute >= opensAtMinute)
  const nextDayOffset = !isOpen && currentMinute >= closesAtMinute ? 1 : 0
  const nextOpenAt = new Date(Date.UTC(year, month - 1, day + nextDayOffset, Math.floor(opensAtMinute / 60), opensAtMinute % 60 - 330)).toISOString()
  const closesAt = isOpen
    ? new Date(Date.UTC(year, month - 1, day, Math.floor(closesAtMinute / 60), closesAtMinute % 60 - 330)).toISOString()
    : null
  const nextOpenDay = nextDayOffset === 1 ? 'tomorrow' : 'today'
  const openTime = formatTime(opensAtMinute)
  const closeTime = formatTime(closesAtMinute)
  const message = manualMode === 'closed'
    ? 'Orders are temporarily closed by the store. Please check back soon.'
    : manualMode === 'open'
      ? isOpen ? `Orders are open now · auto-close at ${closeTime} IST.` : `Orders are closed for today · reopen tomorrow at ${openTime} IST.`
      : isOpen
        ? `Orders are live now · open daily until ${closeTime} IST.`
        : `Orders are closed. Come back ${nextOpenDay} at ${openTime} IST.`

  return { isOpen, nextOpenAt, closesAt, message, opensAtMinute, closesAtMinute, manualMode }
}

let hoursRequest: Promise<StoreHoursStatus> | undefined
let hoursFetchedAt = 0

export function fetchStoreHoursStatus() {
  if (hoursRequest && Date.now() - hoursFetchedAt < 20_000) return hoursRequest
  hoursFetchedAt = Date.now()
  hoursRequest = fetch('/api/store-hours').then(async (response) => {
    if (!response.ok) throw new Error('Could not check store hours')
    return await response.json() as StoreHoursStatus
  }).catch((error: unknown) => { hoursRequest = undefined; throw error })
  return hoursRequest
}
