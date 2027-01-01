export type ReleaseCandidateInput = {
  version: string
  gitSha: string
  completedRounds: number
  automatedChecks: string[]
  realWorldGates: { name: string; verified: boolean }[]
}

export function buildReleaseCandidate(input: ReleaseCandidateInput) {
  const unverified = input.realWorldGates.filter(gate => !gate.verified).map(gate => gate.name)
  return {
    version: input.version,
    gitSha: input.gitSha,
    completedRounds: input.completedRounds,
    automatedChecks: [...new Set(input.automatedChecks)],
    status: unverified.length ? 'candidate' as const : 'ready' as const,
    unverified,
    honestLabel: unverified.length ? 'engineering_candidate_requires_real_world_validation' : 'production_ready',
  }
}
