import type { BodyProfile, Item } from '../types'

export function fitHint(profile: BodyProfile | null, items: Item[]): string {
  if (!profile) return 'Add height and fit preference for a more useful hint.'
  const fitted = items.filter((item) => item.fit_type === 'slim' || item.fit_type === 'fitted' || item.fit_type === 'tailored')
  const relaxed = items.filter((item) => item.fit_type === 'relaxed')
  const stretchy = items.filter((item) => item.stretch === 'medium' || item.stretch === 'high')
  const bits = [
    profile.height_cm ? `Reference height ${profile.height_cm} cm` : null,
    profile.build ? `${profile.build} build` : null,
    profile.fit_pref ? `prefers ${profile.fit_pref} fit` : null,
  ].filter(Boolean)
  if (profile.fit_pref === 'relaxed' && fitted.length) {
    bits.push(`${fitted[0].name} is tagged ${fitted[0].fit_type}, so it may feel closer than your usual preference.`)
  } else if (profile.fit_pref === 'slim' && relaxed.length) {
    bits.push(`${relaxed[0].name} is tagged relaxed and may look easier than a slim cut.`)
  } else if (stretchy.length) {
    bits.push(`${stretchy[0].name} has some stretch, which usually forgives small size differences.`)
  } else {
    bits.push('Compare the tagged fit with how the preview drapes; AI cloth can sit differently from the real garment.')
  }
  return bits.join('. ')
}
