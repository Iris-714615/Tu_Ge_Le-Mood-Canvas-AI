export type OnboardingStage = 'welcome' | 'drawing' | 'reflection' | 'reading' | 'returning'

export function resolveOnboardingStage(input: { hasDrawn: boolean; hasReading: boolean; signedIn: boolean }): OnboardingStage {
  if (input.hasReading) return 'reading'
  if (input.hasDrawn) return 'reflection'
  if (input.signedIn) return 'returning'
  return 'welcome'
}

export function onboardingLabel(stage: OnboardingStage, locale: 'zh' | 'en'): string {
  const labels = locale === 'en'
    ? { welcome: 'Start here', drawing: 'Make a mark', reflection: 'Name the moment', reading: 'Read your drawing', returning: 'Continue your practice' }
    : { welcome: '从这里开始', drawing: '先画一笔', reflection: '给这一刻命名', reading: '读读这幅画', returning: '继续你的练习' }
  return labels[stage]
}
