// Which of two builds is older, apart from http.ts so a tool in plain Node can load it (http.ts's ApiError can't be there).

/** -1, 0 or 1 as build `a` is older than, the same as or newer than `b` (both day.count). */
export function compareBuilds(a: string, b: string) {
  const [da, na] = a.split('.').map(Number);
  const [db, nb] = b.split('.').map(Number);
  return Math.sign(da - db || na - nb);
}
