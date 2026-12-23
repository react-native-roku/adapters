import { readFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

export function routerFixture(root, write, build) {
  mkdirSync(resolve(root, "app/details"), { recursive: true });
  write("app/_layout.tsx", `
    import { Stack } from "expo-router";
    export default function Layout() {
      return <Stack screenOptions={{ headerShown: false, animation: "none" }} />;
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
  const outfile = resolve(root, "router-host.mjs");
  build({
    stdin: { contents: readFileSync(new URL("routerHost.mjs", import.meta.url), "utf8"), resolveDir: root },
    outfile, format: "esm", platform: "node", bundle: true, define: { __DEV__: "false" },
  });
  return outfile;
}
