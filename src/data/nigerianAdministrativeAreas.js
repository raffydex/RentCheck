import lgaCsv from './nigerian-lgas.csv?raw'

// Source: xosasx/nigerian-local-government-areas, pinned at 115524ab; see its license file.
const rows = lgaCsv
  .trim()
  .split(/\r?\n/)
  .slice(1)
  .map((row) => {
    const [, name, , , state] = row.split(',')
    return {
      state,
      name:
        state === 'Federal Capital Territory' && name === 'Abuja'
          ? 'Abuja Municipal Area Council'
          : name,
    }
  })

export const NIGERIAN_STATES_AND_FCT = [
  ...new Set(rows.map(({ state }) => state)),
].sort((first, second) => first.localeCompare(second))

export const NIGERIAN_LGAS_BY_STATE = rows.reduce(
  (areasByState, { state, name }) => {
    if (!areasByState[state]) {
      areasByState[state] = []
    }
    areasByState[state].push(name)
    return areasByState
  },
  {},
)

Object.values(NIGERIAN_LGAS_BY_STATE).forEach((areas) => areas.sort())
