export type ProductLocale = 'zh' | 'en'

const STORAGE_KEY = 'tugele-locale-v1'

export const productCopy = {
  zh: {
    language: '语言',
    chinese: '中文',
    english: 'English',
    signIn: '登录',
    signUp: '注册',
    account: '账户',
    accountValue: '保存你的画与回信',
    accountHint: '登录后可以跨设备找回作品，并继续这段对话。',
    anonymous: '先体验，不用注册',
    email: '邮箱',
    password: '密码',
    displayName: '称呼',
    emailPlaceholder: 'you@example.com',
    passwordPlaceholder: '至少 8 个字符',
    displayNamePlaceholder: '你希望我们怎么称呼你？',
    displayNameRequired: '请告诉我们怎么称呼你。',
    continue: '继续',
    close: '关闭',
    logout: '退出登录',
    switchToSignUp: '还没有账户？注册',
    switchToSignIn: '已经有账户？登录',
    saveInvitation: '想把这幅画和回信留给未来的自己？',
    saveInvitationButton: '登录后保存',
    savedLocally: '当前作品已先保存在本机',
    accountUnavailable: '账户服务还在接入中，本次不会提交你的信息。',
    invalidCredentials: '邮箱或密码不正确。',
    emailInvalid: '请输入有效的邮箱地址。',
    passwordShort: '密码至少需要 8 个字符。',
    registerSuccess: '账户已创建，正在为你打开画册。',
    loginSuccess: '欢迎回来，正在恢复你的画册。',
    accountPrivacy: '只有在你主动登录或注册后，账户信息才会发送到服务器。',
    appTagline: '画下此刻，听见心里的一点回声。',
    startDrawing: '开始画',
    album: '我的画册',
    preferences: '显示偏好',
    cloudSavePrompt: '把本机画册保存到账号？',
    cloudSaveDescription: '登录后，你可以在其他设备找回这些画、回信和纠正记录。迁移前会明确征求你的同意。',
    saveToAccount: '保存到账号',
    skipForNow: '暂时跳过',
    savingToAccount: '正在保存到账号…',
    cloudSaveSuccess: '已保存到账号。原画册仍保留在本机。',
    cloudSavePartial: '部分作品已保存。失败的作品仍保留在本机，可以稍后继续。',
    cloudSaveUnavailable: '云端画册服务尚未就绪，本机画册没有被删除。',
    cloudSaveFailed: '保存到账号失败，本机画册仍然完整保留。',
    cloudRestoreNotice: '正在恢复账号画册…',
    cloudRestoreSuccess: '已找回账号里的作品，本机已有作品保持不变。',
  },
  en: {
    language: 'Language',
    chinese: '中文',
    english: 'English',
    signIn: 'Sign in',
    signUp: 'Create account',
    account: 'Account',
    accountValue: 'Keep your drawings and letters',
    accountHint: 'Sign in to find your work across devices and continue the conversation.',
    anonymous: 'Try it first, no account required',
    email: 'Email',
    password: 'Password',
    displayName: 'Name',
    emailPlaceholder: 'you@example.com',
    passwordPlaceholder: 'At least 8 characters',
    displayNamePlaceholder: 'What should we call you?',
    displayNameRequired: 'Tell us what we should call you.',
    continue: 'Continue',
    close: 'Close',
    logout: 'Sign out',
    switchToSignUp: 'New here? Create an account',
    switchToSignIn: 'Already have an account? Sign in',
    saveInvitation: 'Want to keep this drawing and letter for your future self?',
    saveInvitationButton: 'Sign in to save',
    savedLocally: 'Your work is already saved on this device',
    accountUnavailable: 'Account service is still being connected. Your information was not submitted.',
    invalidCredentials: 'That email or password is not correct.',
    emailInvalid: 'Enter a valid email address.',
    passwordShort: 'Use at least 8 characters for your password.',
    registerSuccess: 'Your account is ready. Opening your sketchbook.',
    loginSuccess: 'Welcome back. Restoring your sketchbook.',
    accountPrivacy: 'Your account details are sent to the server only when you choose to sign in or register.',
    appTagline: 'Draw this moment. Hear a little echo from within.',
    startDrawing: 'Start drawing',
    album: 'My sketchbook',
    preferences: 'Display preferences',
    cloudSavePrompt: 'Save this sketchbook to your account?',
    cloudSaveDescription: 'Your drawings, letters and correction notes can follow you to another device. We will ask before uploading anything.',
    saveToAccount: 'Save to account',
    skipForNow: 'Skip for now',
    savingToAccount: 'Saving to your account…',
    cloudSaveSuccess: 'Saved to your account. The local sketchbook is still kept on this device.',
    cloudSavePartial: 'Some works were saved. The rest remain on this device and can be continued later.',
    cloudSaveUnavailable: 'Cloud sketchbook storage is not ready yet. Nothing was removed from this device.',
    cloudSaveFailed: 'Saving to your account failed. Your local sketchbook is still intact.',
    cloudRestoreNotice: 'Restoring your account sketchbook…',
    cloudRestoreSuccess: 'Your account works are back. Existing local works were kept unchanged.',
  },
} as const

export type ProductCopy = (typeof productCopy)[ProductLocale]

export function getProductLocale(): ProductLocale {
  if (typeof window === 'undefined') return 'zh'
  const saved = window.localStorage.getItem(STORAGE_KEY)
  if (saved === 'en' || saved === 'zh') return saved
  const query = new URLSearchParams(window.location.search).get('lang')?.toLowerCase()
  if (query === 'en' || query === 'zh') return query
  return navigator.language.toLowerCase().startsWith('en') ? 'en' : 'zh'
}

export function setProductLocale(locale: ProductLocale) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(STORAGE_KEY, locale)
  document.documentElement.lang = locale === 'en' ? 'en' : 'zh-CN'
  document.documentElement.dataset.productLocale = locale
}
