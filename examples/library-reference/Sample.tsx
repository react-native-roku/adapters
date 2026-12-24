import { useEffect, useRef } from "react";
import { Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { Screen } from "react-native-screens";
import Svg, { Circle } from "react-native-svg";
import Video from "react-native-video";
import { OverlaySelect, ReopenClip, Sidecar } from "./VideoChecks";
import { still } from "./checks";

const size = { width: 320, height: 180 };
const label = { fontSize: 25, color: "#ffffff" };

// Keep the same view mounted before selection and after the callback so a
// screenshot pair can check both endpoints independently of the pass line.
export function TimingBox({ start }) {
  const progress = useSharedValue(0);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: 360 * progress.value }],
    opacity: 1 - 0.5 * progress.value,
  }), [progress]);
  useEffect(() => {
    start.current = finish => {
      progress.value = withTiming(1, { duration: 900 }, finished => {
        scheduleOnRN(finish, finished === true);
      });
    };
    return () => { start.current = null; };
  }, [progress, start]);
  return <View style={{ width: 480, height: 120, marginBottom: 16, backgroundColor: "#000000" }}>
    <Animated.View nativeID="timing-box" style={[{ width: 120, height: 120, backgroundColor: "#ff8000" }, style]} />
  </View>;
}

function Insets({ finish }) {
  const { top, left, right, bottom } = useSafeAreaInsets();
  const values = [top, left, right, bottom];
  useEffect(() => finish(values.every(n => Number.isFinite(n) && n >= 0), values.join(" / ")), []);
  return null;
}

function Clip({ operation, finish }) {
  const ref = useRef(null);
  const phase = useRef("starting");
  const seek = operation === "seek-end";
  function progress({ currentTime }) {
    if (currentTime <= 0 || phase.current !== "starting") return;
    if (seek) {
      phase.current = "seeking";
      ref.current.seek(5);
    } else {
      phase.current = "pausing";
      ref.current.pause();
    }
  }
  function state({ isPlaying }) {
    if (phase.current === "pausing" && !isPlaying) {
      phase.current = "resuming";
      ref.current.resume();
    } else if (phase.current === "resuming" && isPlaying) {
      phase.current = "resumed";
    }
  }
  return <Video ref={ref} source={{ uri: "pkg:/clip.mp4", type: "video/mp4" }}
    style={size} focusable={false} muted onProgress={progress} onPlaybackStateChanged={state}
    onSeek={({ seekTime }) => { if (seekTime === 5) phase.current = "confirmed"; }}
    onError={event => { console.log("LIBERROR " + JSON.stringify(event)); finish(false); }}
    onEnd={() => finish(phase.current === (seek ? "confirmed" : "resumed"))} />;
}

export function Sample({ library, operation, finish }) {
  useEffect(() => {
    if (["render", "render-root"].includes(operation)) finish(true);
  }, []);
  switch (library) {
    case "expo-image": return <Image source={{ uri: still }} style={size} />;
    case "expo-linear-gradient": return <LinearGradient colors={["#5adbc0", "#385ce8"]} style={size} />;
    case "react-native-gesture-handler": return <GestureHandlerRootView style={size}><Text style={label}>Gesture root</Text></GestureHandlerRootView>;
    case "react-native-safe-area-context": return <SafeAreaProvider style={size}><Insets finish={finish} /></SafeAreaProvider>;
    case "react-native-screens": return <Screen activityState={2} style={size}><Text style={label}>Active screen</Text></Screen>;
    case "react-native-svg": return <Svg width={180} height={180}><Circle cx={90} cy={90} r={75} fill="#79e9c4" /></Svg>;
    case "react-native-video":
      if (operation === "subtitle-track") return <Sidecar finish={finish} />;
      if (operation === "overlay-select") return <OverlaySelect finish={finish} />;
      if (operation === "reopen-three") return <ReopenClip finish={finish} />;
      return <Clip operation={operation} finish={finish} />;
    default: throw Error("Missing sample " + library);
  }
}
