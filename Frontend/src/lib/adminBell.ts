export function playAdminBell(context: AudioContext) {
  const start = context.currentTime
  // A short original payment-success chime, synthesized locally without remote audio.
  for (const [offset, frequency] of [[0, 740], [0.1, 988], [0.21, 1480], [0.34, 1976]]) {
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = 'triangle'
    oscillator.frequency.value = frequency
    gain.gain.setValueAtTime(0.001, start + offset)
    gain.gain.exponentialRampToValueAtTime(0.08, start + offset + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.001, start + offset + 0.2)
    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start(start + offset)
    oscillator.stop(start + offset + 0.21)
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect() }
  }
}
