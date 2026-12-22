import { warnOnce } from "react-native-roku/native";

declare const __DEV__: boolean;

export interface TransitionOptions {
  readonly gestureEnabled?: unknown;
  readonly fullScreenGestureEnabled?: unknown;
  readonly animation?: unknown;
  readonly presentation?: unknown;
}

/** Describe the concrete TV fallback once for each explicit option. */
export function noteTransitionOptions(options: TransitionOptions, nativeStack = false): void {
  if (typeof __DEV__ === "undefined" || !__DEV__) return;
  for (const key of ["gestureEnabled", "fullScreenGestureEnabled"] as const)
    if (options[key] === true)
      warnOnce(
        key,
        "RNR_NAVIGATION_OPTION",
        `${key} enables a touch gesture. Use the remote Back key on Roku.`,
      );
  if (options.animation != null && options.animation !== "none")
    warnOnce(
      "stack-animation",
      "RNR_NAVIGATION_OPTION",
      "The requested navigation animation changes screens immediately on Roku.",
    );
  if (
    options.presentation != null &&
    options.presentation !== "card" &&
    options.presentation !== "push" &&
    (nativeStack || !isTransparentPresentation(options.presentation))
  )
    warnOnce(
      "stack-presentation",
      "RNR_NAVIGATION_OPTION",
      "The requested native presentation uses a full screen on Roku.",
    );
}

function isTransparentPresentation(presentation: unknown): boolean {
  return presentation === "transparentModal" || presentation === "containedTransparentModal";
}
