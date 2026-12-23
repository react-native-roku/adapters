import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

export function routerFixture(root, write) {
  mkdirSync(resolve(root, "app/details"), { recursive: true });
  write("app/_layout.tsx", `
    import { Stack } from "expo-router";
    import { StatusBar, useVerticalBarEdgeIOS } from "expo-status-bar";
    export default function Layout() {
      if (useVerticalBarEdgeIOS() !== null) throw new Error("Unexpected status bar on Roku");
      return <><StatusBar hidden /><Stack screenOptions={{ headerShown: false, animation: "none" }} /></>;
    }
  `);
  write("app/index.tsx", `
    import "../router-exports";
    import { useState } from "react";
    import { Pressable, Text } from "react-native";
    import { useRouter } from "expo-router";
    export default function Home() {
      const [opened, setOpened] = useState(false);
      const router = useRouter();
      return <Pressable nativeID="home" onPress={() => {setOpened(true); router.push("/details/42")}}>
        <Text>{opened ? "Returned" : "Home"}</Text>
      </Pressable>;
    }
  `);
  write("app/details/[id].tsx", `
    import { Pressable, Text } from "react-native";
    import { useLocalSearchParams } from "expo-router";
    export default function Details() {
      const { id } = useLocalSearchParams();
      return <Pressable nativeID="details" onPress={() => {}}><Text>{"Details " + id}</Text></Pressable>;
    }
  `);
}
