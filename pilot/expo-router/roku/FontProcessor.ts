// Expo's native processor uses a private React Native font hook. Roku resolves
// families at text layout, so use Expo's fallback for a missing hook.
export function processFonts(families: (string | undefined)[]) {
  return families;
}
