// Import-compatible fallbacks for upstream APIs that Roku cannot implement.
import { createContext } from "react";
import {
  unavailableClass,
  unavailableComponent,
  unavailableFunction,
  unavailableHook,
} from "react-native-roku/primitives";

export const Assets = [];
export const Badge = /* @__PURE__ */ unavailableComponent("expo-router/react-navigation.Badge");
export const BaseNavigationContainer = /* @__PURE__ */ unavailableComponent(
  "expo-router/react-navigation.BaseNavigationContainer",
);
export const BaseRouter = { getStateForAction: () => null, shouldActionChangeFocus: () => false };
export const Button = /* @__PURE__ */ unavailableComponent("expo-router/react-navigation.Button");
export const CurrentRenderContext = /* @__PURE__ */ createContext(undefined);
export const DrawerActions = {
  openDrawer: () => ({ type: "" }),
  closeDrawer: () => ({ type: "" }),
  toggleDrawer: () => ({ type: "" }),
  jumpTo: () => ({ type: "", payload: null }),
};
// These fallbacks never dispatch. Each read returns a fresh empty state.
function idleRouter<T extends object>(extra: T) {
  const state = () => ({
    key: "",
    index: 0,
    routeNames: null,
    routes: null,
    stale: false,
    type: "",
    ...extra,
  });
  return {
    type: "",
    getInitialState: state,
    getRehydratedState: state,
    getStateForRouteNamesChange: state,
    getStateForRouteFocus: state,
    getStateForAction: () => null,
    shouldActionChangeFocus: () => false,
  };
}

export const DrawerRouter = /* @__PURE__ */ unavailableFunction(
  "expo-router/react-navigation.DrawerRouter",
  () => idleRouter({ preloadedRouteKeys: null, default: "", history: null }),
);
export const Header = /* @__PURE__ */ unavailableComponent("expo-router/react-navigation.Header");
export const HeaderBackButton = /* @__PURE__ */ unavailableComponent(
  "expo-router/react-navigation.HeaderBackButton",
);
export const HeaderBackContext = /* @__PURE__ */ createContext(undefined);
export const HeaderBackground = /* @__PURE__ */ unavailableComponent(
  "expo-router/react-navigation.HeaderBackground",
);
export const HeaderButton = /* @__PURE__ */ unavailableComponent(
  "expo-router/react-navigation.HeaderButton",
);
export const HeaderHeightContext = /* @__PURE__ */ createContext(undefined);
export const HeaderShownContext = /* @__PURE__ */ createContext(false);
export const HeaderTitle = /* @__PURE__ */ unavailableComponent(
  "expo-router/react-navigation.HeaderTitle",
);
export const Label = /* @__PURE__ */ unavailableComponent("expo-router/react-navigation.Label");
export const Lazy = /* @__PURE__ */ unavailableComponent("expo-router/react-navigation.Lazy");
export const LinkingContext = /* @__PURE__ */ createContext({});
export const LocaleDirContext = /* @__PURE__ */ createContext("ltr");
export const MissingIcon = /* @__PURE__ */ unavailableComponent(
  "expo-router/react-navigation.MissingIcon",
);
export const NavigationContainerRefContext = /* @__PURE__ */ createContext(undefined);
export const NavigationContext = /* @__PURE__ */ createContext(undefined);
export const NavigationHelpersContext = /* @__PURE__ */ createContext(undefined);
export const NavigationMetaContext = /* @__PURE__ */ createContext({});
export const NavigationProvider = /* @__PURE__ */ unavailableComponent(
  "expo-router/react-navigation.NavigationProvider",
);
export const NavigationRouteContext = /* @__PURE__ */ createContext(undefined);
export const PreventRemoveContext = /* @__PURE__ */ createContext(undefined);
export const PreventRemoveProvider = /* @__PURE__ */ unavailableComponent(
  "expo-router/react-navigation.PreventRemoveProvider",
);
export const PrivateValueStore = /* @__PURE__ */ unavailableClass(
  "expo-router/react-navigation.PrivateValueStore",
  () => ({}),
);
export const ResourceSavingView = /* @__PURE__ */ unavailableComponent(
  "expo-router/react-navigation.ResourceSavingView",
);
export const SafeAreaProviderCompat = /* @__PURE__ */ unavailableComponent(
  "expo-router/react-navigation.SafeAreaProviderCompat",
);
export const Screen = /* @__PURE__ */ unavailableComponent("expo-router/react-navigation.Screen");
export const ServerContainer = /* @__PURE__ */ unavailableComponent(
  "expo-router/react-navigation.ServerContainer",
);
export const StackRouter = /* @__PURE__ */ unavailableFunction(
  "expo-router/react-navigation.StackRouter",
  () => idleRouter({ preloadedRoutes: null }),
);
export const TabRouter = /* @__PURE__ */ unavailableFunction(
  "expo-router/react-navigation.TabRouter",
  () => idleRouter({ history: null, preloadedRouteKeys: null }),
);
export const ThemeContext = /* @__PURE__ */ createContext(undefined);
export const UNSTABLE_UnhandledLinkingContext = /* @__PURE__ */ createContext({
  lastUnhandledLink: undefined,
  setLastUnhandledLink() {},
});
export const createComponentForStaticNavigation = /* @__PURE__ */ unavailableFunction(
  "expo-router/react-navigation.createComponentForStaticNavigation",
  () =>
    ({ children }: { children?: import("react").ReactNode }) =>
      children,
);
export const createNavigatorFactory = /* @__PURE__ */ unavailableFunction(
  "expo-router/react-navigation.createNavigatorFactory",
  () => () => ({
    Navigator: ({ children }: { children?: import("react").ReactNode }) => children,
    Screen: () => null,
    Group: ({ children }: { children?: import("react").ReactNode }) => children,
  }),
);
export const createPathConfigForStaticNavigation = /* @__PURE__ */ unavailableFunction(
  "expo-router/react-navigation.createPathConfigForStaticNavigation",
  () => ({}),
);
export const createStaticNavigation = /* @__PURE__ */ unavailableFunction(
  "expo-router/react-navigation.createStaticNavigation",
  () =>
    ({ children }: { children?: import("react").ReactNode }) =>
      children,
);
export const findFocusedRoute = /* @__PURE__ */ unavailableFunction(
  "expo-router/react-navigation.findFocusedRoute",
  () => ({ name: "" }),
);
export const getActionFromState = /* @__PURE__ */ unavailableFunction(
  "expo-router/react-navigation.getActionFromState",
  () => ({ type: "" }),
);
export const getDefaultHeaderHeight = /* @__PURE__ */ unavailableFunction(
  "expo-router/react-navigation.getDefaultHeaderHeight",
  () => 0,
);
export const getDefaultSidebarWidth = /* @__PURE__ */ unavailableFunction(
  "expo-router/react-navigation.getDefaultSidebarWidth",
  () => 0,
);
export const getFocusedRouteNameFromRoute = /* @__PURE__ */ unavailableFunction(
  "expo-router/react-navigation.getFocusedRouteNameFromRoute",
  () => "",
);
export const getHeaderTitle = /* @__PURE__ */ unavailableFunction(
  "expo-router/react-navigation.getHeaderTitle",
  () => "",
);
export const getLabel = /* @__PURE__ */ unavailableFunction(
  "expo-router/react-navigation.getLabel",
  () => "",
);
export const getPathFromState = /* @__PURE__ */ unavailableFunction(
  "expo-router/react-navigation.getPathFromState",
  () => "",
);
export const getStateFromPath = /* @__PURE__ */ unavailableFunction(
  "expo-router/react-navigation.getStateFromPath",
  () => ({ routes: [] }),
);
export const useFrameSize = /* @__PURE__ */ unavailableHook(
  "expo-router/react-navigation.useFrameSize",
  () => ({}),
);
export const useNavigationBuilder = /* @__PURE__ */ unavailableHook(
  "expo-router/react-navigation.useNavigationBuilder",
  () => ({
    state: { index: 0, routes: [], routeNames: [] },
    navigation: {
      navigate() {},
      dispatch() {},
      canGoBack: () => false,
      goBack() {},
      isFocused: () => false,
    },
    descriptors: {},
    describe: () => undefined,
    NavigationContent: ({ children }: { children?: import("react").ReactNode }) => children,
  }),
);
export const useNavigationIndependentTree = /* @__PURE__ */ unavailableHook(
  "expo-router/react-navigation.useNavigationIndependentTree",
  () => false,
);
export const usePreventRemove = /* @__PURE__ */ unavailableHook(
  "expo-router/react-navigation.usePreventRemove",
  () => undefined,
);
export const usePreventRemoveContext = /* @__PURE__ */ unavailableHook(
  "expo-router/react-navigation.usePreventRemoveContext",
  () => ({ preventedRoutes: {}, setPreventRemove() {} }),
);
export const useStateForPath = /* @__PURE__ */ unavailableHook(
  "expo-router/react-navigation.useStateForPath",
  () => ({ routes: [{ name: "" }] }),
);
export const validatePathConfig = /* @__PURE__ */ unavailableFunction(
  "expo-router/react-navigation.validatePathConfig",
  () => undefined,
);
