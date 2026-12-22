export type PhotorealKey = { google?: string; ion?: string }
/** Either key turns on Google's photorealistic 3D cities. Both are browser keys by design: restrict them to this site. */
export const photorealKey = (): PhotorealKey | undefined => {
  const google = process.env.GOOGLE_MAP_TILES_BROWSER_KEY || undefined, ion = process.env.CESIUM_ION_TOKEN || undefined
  return google || ion ? { google, ion } : undefined
}
