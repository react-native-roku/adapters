// Load the sources together with the consumer's actual renderer. Node cannot
// strip TypeScript inside node_modules. All handlers share one warning registry.
import { createRequire } from "node:module";
import { resolve } from "node:path";

const modules = process.env.EXPO_NODE_MODULES;
const req = createRequire(resolve(modules, "../package.json"));
const { outputFiles } = req("esbuild").buildSync({
  stdin: {
    contents: `
      export * from "./events.ts";
      export * from "./playback.ts";
      export * from "./source.ts";
      export * from "./warn.ts";
      export {resolveVideoFormat, videoTracks} from "react-native-roku/primitives";
    `,
    resolveDir: resolve(modules, process.env.ROKU_COMPANION_NAME, "react-native-video/roku"),
  },
  platform: "node",
  bundle: true,
  format: "esm",
  write: false,
});
export default await import("data:text/javascript;base64," +
  Buffer.from(outputFiles[0].text + "\n//# sourceURL=video-binding.mjs").toString("base64"));
