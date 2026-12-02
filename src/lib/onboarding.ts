export type OnboardingStage = 'prepare' | 'ready' | 'playing'

export type OnboardingState = {
  welcomeSeen: boolean
  mode: 'pending' | 'tour' | 'skipped' | 'done'
  seenStages: Partial<Record<OnboardingStage, boolean>>
  accountNudgeDismissed?: boolean
}

const STORAGE_KEY = 'meu-racha:onboarding:v1'

const DEFAULT_STATE: OnboardingState = {
  welcomeSeen: false,
  mode: 'pending',
  seenStages: {},
  accountNudgeDismissed: false,
}

export function loadOnboardingState(): OnboardingState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULT_STATE, seenStages: {} }
    const parsed = JSON.parse(raw) as Partial<OnboardingState>
    return {
      welcomeSeen: Boolean(parsed.welcomeSeen),
      mode:
        parsed.mode === 'tour' || parsed.mode === 'skipped' || parsed.mode === 'done'
          ? parsed.mode
          : 'pending',
      seenStages:
        parsed.seenStages && typeof parsed.seenStages === 'object' ? { ...parsed.seenStages } : {},
      accountNudgeDismissed: Boolean(parsed.accountNudgeDismissed),
    }
  } catch {
    return { ...DEFAULT_STATE, seenStages: {} }
  }
}

export function saveOnboardingState(next: OnboardingState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // ignore storage quota / private mode errors
  }
}
