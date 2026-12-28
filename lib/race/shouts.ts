/** What people on the street have to say about your driving. */
const PASSING = [
  'ওই মিয়া, চোখ নাই?', 'হালার পো, আস্তে চালা!', 'রাস্তা কি তোর বাপের?', 'লাইসেন্স কে দিছে রে তোরে?',
  'আরে গাধা, ব্রেক মার!', 'মরবি নাকি, বেকুব?', 'দেইখা চালা, বলদ!', 'এইটা কি রেস খেলার জায়গা?', 'খাড়া হারামজাদা!', 'পাগল হইছস নাকি?',
]
const HURT = ['ওরে বাবারে!', 'আমার কোমর গেল রে!', 'ধর হালারে, ধর!', 'পুলিশ! ওরে ধর!']

let last = ''
export function pickShout(hurt: boolean) {
  const list = (hurt ? HURT : PASSING).filter((l) => l !== last)
  return (last = list[Math.floor(Math.random() * list.length)])
}

/** Say it aloud if this device has a Bangla voice; the bubble is shown either way. */
export function speak(text: string) {
  const voice = window.speechSynthesis?.getVoices().find((v) => v.lang.toLowerCase().startsWith('bn'))
  if (!voice) return
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.voice = voice
  u.lang = voice.lang
  u.rate = 1.15
  u.pitch = 0.8 + Math.random() * 0.5
  speechSynthesis.speak(u)
}
