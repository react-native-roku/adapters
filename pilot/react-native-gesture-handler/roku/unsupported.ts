// Import-compatible fallbacks for upstream APIs that Roku cannot implement.
import { unavailableComponent, unavailableFunction, unavailableHook } from "react-native-roku/primitives";

export const GestureDetectorType = /* @__PURE__ */ Object.freeze({
  Native: 0,
  Virtual: 1,
  Intercepting: 2,
});
export const GestureStateManager = { begin() {}, activate() {}, fail() {}, end() {} };
export const HoverEffect = /* @__PURE__ */ Object.freeze({ NONE: 0, LIFT: 1, HIGHLIGHT: 2 });
export const InterceptingGestureDetector = /* @__PURE__ */ unavailableComponent(
  "react-native-gesture-handler.InterceptingGestureDetector",
);
export const LegacyBaseButton = /* @__PURE__ */ unavailableComponent(
  "react-native-gesture-handler.LegacyBaseButton",
);
export const LegacyBorderlessButton = /* @__PURE__ */ unavailableComponent(
  "react-native-gesture-handler.LegacyBorderlessButton",
);
export const LegacyDrawerLayoutAndroid = /* @__PURE__ */ unavailableComponent(
  "react-native-gesture-handler.LegacyDrawerLayoutAndroid",
);
export const LegacyFlatList = /* @__PURE__ */ unavailableComponent(
  "react-native-gesture-handler.LegacyFlatList",
);
export const LegacyPressable = /* @__PURE__ */ unavailableComponent(
  "react-native-gesture-handler.LegacyPressable",
);
export const LegacyRawButton = /* @__PURE__ */ unavailableComponent(
  "react-native-gesture-handler.LegacyRawButton",
);
export const LegacyRectButton = /* @__PURE__ */ unavailableComponent(
  "react-native-gesture-handler.LegacyRectButton",
);
export const LegacyRefreshControl = /* @__PURE__ */ unavailableComponent(
  "react-native-gesture-handler.LegacyRefreshControl",
);
export const LegacyScrollView = /* @__PURE__ */ unavailableComponent(
  "react-native-gesture-handler.LegacyScrollView",
);
export const LegacySwitch = /* @__PURE__ */ unavailableComponent(
  "react-native-gesture-handler.LegacySwitch",
);
export const LegacyText = /* @__PURE__ */ unavailableComponent(
  "react-native-gesture-handler.LegacyText",
);
export const LegacyTextInput = /* @__PURE__ */ unavailableComponent(
  "react-native-gesture-handler.LegacyTextInput",
);
export const Pressable = /* @__PURE__ */ unavailableComponent(
  "react-native-gesture-handler.Pressable",
);
export const RawButton = /* @__PURE__ */ unavailableComponent(
  "react-native-gesture-handler.RawButton",
);
export const RefreshControl = /* @__PURE__ */ unavailableComponent(
  "react-native-gesture-handler.RefreshControl",
);
export const Touchable = /* @__PURE__ */ unavailableComponent(
  "react-native-gesture-handler.Touchable",
);
export const TouchableNativeFeedback = /* @__PURE__ */ unavailableComponent(
  "react-native-gesture-handler.TouchableNativeFeedback",
);
export const VirtualGestureDetector = /* @__PURE__ */ unavailableComponent(
  "react-native-gesture-handler.VirtualGestureDetector",
);
export const legacy_createNativeWrapper = /* @__PURE__ */ unavailableFunction(
  "react-native-gesture-handler.legacy_createNativeWrapper",
  () =>
    ({ children }: { children?: import("react").ReactNode }) =>
      children,
);

function detectorCallbacks() {
  return {
    jsEventHandler: () => undefined,
    reanimatedEventHandler: () => undefined,
    animatedEventHandler: {},
  };
}

// Each hook instance owns its mutable configuration and relation lists.
function idleGesture(config = {}) {
  return {
    handlerTag: 0,
    type: "",
    config,
    detectorCallbacks: detectorCallbacks(),
    gestureRelations: { simultaneousHandlers: [], waitFor: [], blocksHandlers: [] },
  };
}

function idleGroup() {
  return {
    handlerTags: [],
    type: "",
    config: { shouldUseReanimatedDetector: false, dispatchesAnimatedEvents: false },
    detectorCallbacks: detectorCallbacks(),
    externalSimultaneousHandlers: [],
    gestures: [],
  };
}

export const useCompetingGestures = /* @__PURE__ */ unavailableHook(
  "react-native-gesture-handler.useCompetingGestures",
  idleGroup,
);
export const useExclusiveGestures = /* @__PURE__ */ unavailableHook(
  "react-native-gesture-handler.useExclusiveGestures",
  idleGroup,
);
export const useFlingGesture = /* @__PURE__ */ unavailableHook(
  "react-native-gesture-handler.useFlingGesture",
  idleGesture,
);
export const useHoverGesture = /* @__PURE__ */ unavailableHook(
  "react-native-gesture-handler.useHoverGesture",
  () => idleGesture({ hoverEffect: 0 }),
);
export const useLongPressGesture = /* @__PURE__ */ unavailableHook(
  "react-native-gesture-handler.useLongPressGesture",
  idleGesture,
);
export const useManualGesture = /* @__PURE__ */ unavailableHook(
  "react-native-gesture-handler.useManualGesture",
  idleGesture,
);
export const useNativeGesture = /* @__PURE__ */ unavailableHook(
  "react-native-gesture-handler.useNativeGesture",
  idleGesture,
);
export const usePanGesture = /* @__PURE__ */ unavailableHook(
  "react-native-gesture-handler.usePanGesture",
  idleGesture,
);
export const usePinchGesture = /* @__PURE__ */ unavailableHook(
  "react-native-gesture-handler.usePinchGesture",
  idleGesture,
);
export const useRotationGesture = /* @__PURE__ */ unavailableHook(
  "react-native-gesture-handler.useRotationGesture",
  idleGesture,
);
export const useSimultaneousGestures = /* @__PURE__ */ unavailableHook(
  "react-native-gesture-handler.useSimultaneousGestures",
  idleGroup,
);
export const useTapGesture = /* @__PURE__ */ unavailableHook(
  "react-native-gesture-handler.useTapGesture",
  idleGesture,
);
