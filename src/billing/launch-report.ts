export type LaunchReport = {
  release: string
  headline: string
  nextActions: string[]
}

export function buildLaunchReport(input: { version: string; ready: boolean; blockers: string[]; warnings: string[] }): LaunchReport {
  const nextActions = [...input.blockers.map(blocker => `resolve:${blocker}`), ...input.warnings.map(warning => `review:${warning}`)]
  return {
    release: input.version,
    headline: input.ready ? 'release_candidate_ready' : 'release_candidate_blocked',
    nextActions,
  }
}
