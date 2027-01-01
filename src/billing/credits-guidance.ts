export function creditsGuidance(credits: number, locale: 'zh' | 'en', signedIn: boolean): string {
  const value = Math.max(0, Math.floor(credits))
  if (value > 3) return locale === 'en' ? `${value} readings ready` : `还可以读画 ${value} 次`
  if (value > 0) return locale === 'en' ? `${value} reading${value === 1 ? '' : 's'} left · save the next one for a moment you want to keep` : `还剩 ${value} 次 · 留给你真正想记住的时刻`
  if (!signedIn) return locale === 'en' ? 'Your free reading is used · sign in to keep your sketchbook' : '免费读画已用完 · 登录后可以继续保存画册'
  return locale === 'en' ? 'No readings left · choose a plan when you are ready' : '读画次数已用完 · 准备好时选择一个陪伴方案'
}
