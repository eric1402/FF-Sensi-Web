export function playAdminBell(context: AudioContext) {
  const start = context.currentTime
  for (const [offset, frequency] of [[0, 1180], [0.09, 1580], [0.18, 2100]]) {
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.value = frequency
    gain.gain.setValueAtTime(0.001, start + offset)
    gain.gain.exponentialRampToValueAtTime(0.12, start + offset + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.001, start + offset + 0.16)
    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start(start + offset)
    oscillator.stop(start + offset + 0.17)
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect() }
  }
}
