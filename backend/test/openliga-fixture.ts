/** Partido con la forma de OpenLigaDB y equipos inventados. */
export function rawMatch(over: object = {}) {
  return {
    matchID: 1,
    matchDateTimeUTC: '2026-12-26T15:00:00Z',
    matchIsFinished: false,
    group: { groupOrderID: 18, groupName: '18. Spieltag' },
    team1: { teamId: 11, teamName: 'FC Faro ', shortName: 'Faro', teamIconUrl: 'https://escudo.example/no-usar.png' },
    team2: { teamId: 22, teamName: 'Unión Cabo', shortName: '' },
    matchResults: [] as object[],
    goals: [] as object[],
    ...over,
  };
}
