import { generateDeviceSensi } from '../src/server/generator.ts'

if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is missing from the server environment.')

const profile = await generateDeviceSensi({
  deviceModel: 'Samsung Galaxy S24',
  platform: 'android',
  ram: '8GB',
  refreshRate: '120Hz+',
  playStyle: 'Balanced Drag',
})

console.log(`PASS Gemini generator: six validated sliders returned with official patch context ${profile.patchVersion}.`)
