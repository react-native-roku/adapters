import { Fragment, type PropsWithChildren } from "react";

/** Roku has no document head. Expo Router's native head ignores HTML metadata. */
export function Head(_props: PropsWithChildren) {
  return null;
}

Head.Provider = Fragment;
export default Head;
