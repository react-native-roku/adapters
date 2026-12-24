import { routerFixture } from "./routerFixture.mjs";
import { checkProviders, graphFiles, videoGraph } from "./providers.mjs";
import { checkAPIs } from "./parity.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

export async function verify(root, packages, companion, experiment) {
  const req = createRequire(resolve(root, "package.json"));
  const nm = resolve(root, "node_modules");
  const read = (file) => JSON.parse(readFileSync(file));
  const write = (name, content) => writeFileSync(resolve(root, name), content);
  const run = (cmd, args) => execFileSync(cmd, args, { cwd: root, stdio: "inherit" });
  const { prepareLibraryBindings, prepareRokuProject } = req("react-native-roku/build/project");
  const provider = experiment?.name ?? "roku-companion-fixture";
  const config = {
    name: "Example",
    ...(experiment ? {} : { trustedLibraries: companion
      ? [provider + "@0.0.1"]
      : ["expo-constants@58.0.16", "expo-modules-core@58.2.1"] }),
    buildPlugins: experiment ? [provider, "react-native-css-interop"] : ["expo-router", "react-native-css-interop", "expo-font"],
    entry: "expo-router/entry",
  };
  write("roku.config.json", JSON.stringify(config));
  const ports = prepareLibraryBindings(root);
  if (experiment) {
    assert.deepEqual(
      ports.warnings.filter((w) => w.includes("was tested with")),
      [],
    );
    for (const [library, spec] of Object.entries(experiment.fields.libraries)) {
      for (const [key, group] of [
        ["nativeModules", "modules"],
        ["nativeComponents", "components"],
      ])
        for (const [name, path] of Object.entries(spec[key] ?? {})) {
          if (!path) continue;
          const match = ports.library[group].find((item) => item.name === name);
          assert.equal(match?.package, provider, name);
          assert.equal(match.for?.name, library, name);
        }
    }
  }
  const registered = experiment
    ? [...Object.keys(experiment.fields.libraries), ...Object.keys(experiment.localPackages)]
    : Object.keys(packages);
  assert.deepEqual(
    [...ports.library.packages].sort(),
    [...registered, ...(companion ? [provider] : [])].sort(),
  );
  let plugins = 0;
  for (const name of Object.keys(packages)) {
    const manifest = read(resolve(nm, name, "package.json"));
    if (manifest.exports?.["./plugin"]) {
      assert.ok(req(name + "/plugin"));
      plugins++;
    }
  }
  assert.equal(plugins, 8);
  run("tar", ["-tzf", resolve(nm, "expo/template.tgz"), "package/package.json"]);
  write(
    "consumer.ts",
    `
${experiment ? `import { internalNavigationEvents } from "expo-router/build/global-state/internalNavigationEvents";
const stop: () => void = internalNavigationEvents.addListener("actionDispatched", () => {});
stop();` : ""}
${experiment ? `
import Video, {Video as NamedVideo, type VideoRef} from "react-native-video";
import {SceneVideoObserver, type SceneVideoObserverRef, resolveVideoFormat} from "react-native-roku/primitives";
// @ts-expect-error The companion no longer exports a separate video entry.
import type {RokuVideoRef} from "${provider}/video";
` : `
import Video, {Video as NamedVideo, type RokuVideoRef,resolveRokuVideoFormat} from "react-native-video";
`}
import { useCanGoBack, useCanDismiss, router, useRouter } from "expo-router";
${experiment ? `
import { ExpoRoot, Stack, usePreventRemove } from "expo-router";
void [ExpoRoot, Stack, usePreventRemove, router.reload, useRouter().setTransitionMode];
// @ts-expect-error The installed package has no Roku-only store or provider.
import { RouterStore, RokuRouterProvider } from "expo-router";
` : `
import { RouterStore, RokuRouterProvider } from "expo-router";
const store:ComponentProps<typeof RokuRouterProvider>["store"] = new RouterStore();
// @ts-expect-error The preview router cannot reload server components.
router.reload();
// @ts-expect-error The preview router cannot set a native transition mode.
useRouter().setTransitionMode;
// @ts-expect-error This hook has no preview implementation.
import {usePreventRemove} from "expo-router";
`}
import {File, FileMode} from "expo-file-system";
void [FileMode.ReadOnly, FileMode.ReadWrite, FileMode.WriteOnly, FileMode.Append, FileMode.Truncate];
declare const file: File;
file.open(FileMode.ReadOnly).readBytes(file.size);
router.push("/");
useRouter().back();
${experiment?.fields.libraries["expo-file-system"]?.nativeModules?.FileSystem ? "" : "// @ts-expect-error The Roku file stub cannot pick files."}
File.pickFileAsync;
${experiment?.fields.libraries["expo-file-system"]?.nativeModules?.FileSystem ? "" : "// @ts-expect-error The Roku file stub cannot write files."}
file.write;
import { ImageBackground } from "expo-image";
import { getStaticFeatureFlag } from "react-native-worklets";
void [useCanGoBack, useCanDismiss, ImageBackground, getStaticFeatureFlag];
${experiment ? "" : "// @ts-expect-error The preview animation subset does not expose withClamp."}
import {withClamp} from "react-native-reanimated";
${experiment?.fields.libraries["expo-file-system"]?.nativeModules?.FileSystem ? "" : "// @ts-expect-error The Roku file API has no directory support."}
import {Directory} from "expo-file-system";
import { Image, ImageNativeModule, ImageRef, useImage } from "${experiment ? "expo-image" : "react-native-roku/image"}";
import type {ComponentProps} from "react";
type Assert<T extends true> = T;
type Typed<T> = 0 extends (1 & T) ? false : true;
type CheckVideo = Assert<Typed<${experiment ? "VideoRef" : "RokuVideoRef"}>>;
type CheckRouter = Assert<Typed<typeof ${experiment ? "ExpoRoot" : "RouterStore"}>>;
${experiment ? `
declare const ref: VideoRef;
declare const observer: SceneVideoObserverRef;
const active:boolean = observer.hasActiveSource();
observer.getDownloadedTimeRanges();
ref.seek(1);
const props: ComponentProps<typeof SceneVideoObserver> = {onBufferingProgress: percent => percent.toFixed()};
// @ts-expect-error Native observations stay off the library ref.
ref.hasActiveSource();
// @ts-expect-error Native observations stay off the library component.
const foreign: ComponentProps<typeof Video> = {onRokuBufferingProgress: () => {}};
resolveVideoFormat("x.mp4");
` : `
declare const ref: RokuVideoRef;
const active:boolean = ref.hasActiveSource();
ref.seek(1);
const props:ComponentProps<typeof Video> = {onRokuBufferingProgress: percent => percent.toFixed()};
resolveRokuVideoFormat("x.mp4");
`}
const named: typeof Video = NamedVideo;
Image.loadAsync("x.jpg");
Image.clearMemoryCache();
Image.clearDiskCache();
${experiment?.fields.libraries["expo-image"]?.nativeModules?.ExpoImage ? `
type CheckImageNativeModule = Assert<Typed<ImageNativeModule>>;
type CheckImageRef = Assert<Typed<ImageRef>>;
// @ts-expect-error Expo declares this type without shipping a JavaScript value.
void ImageNativeModule;
// @ts-expect-error The runtime reference comes from Image.loadAsync.
void ImageRef;
void useImage;
` : "void [ImageNativeModule, ImageRef, useImage];"}
`,
  );
  const implementationFiles = [];
  if (experiment) {
    const libraries = experiment.fields.libraries;
    for (const file of [
      libraries["@react-native-async-storage/async-storage"]?.nativeModules?.RNCAsyncStorage,
    ]) {
      if (file) implementationFiles.push(resolve(nm, provider, file));
    }
  }
  write(
    "tsconfig.json",
    JSON.stringify({
      extends: experiment
        ? provider + "/tsconfig.json"
        : "./node_modules/react-native-roku/tsconfig.consumer.json",
      compilerOptions: { types: ["react"] },
      // Check the packed source where the public types hide the implementation.
      files: ["consumer.ts", ...implementationFiles],
    }),
  );
  run(resolve(nm, "fixture-tsc/bin/tsc"), ["-p", root]);
  const imports = checkAPIs(root, packages, experiment?.name);
  if (experiment) {
    // Restoring an upstream entry must never require a minimum number of overrides.
    const entries = new Map(ports.library.entries);
    for (const [name, spec] of Object.entries(experiment.fields.libraries)) {
      const expected = new Map(Object.entries(spec.subpaths ?? {}).map(([key, file]) => [name + "/" + key, file]));
      if (spec.entry) expected.set(name, spec.entry);
      const actual = [...entries.keys()].filter((key) => key === name || key.startsWith(name + "/"));
      assert.deepEqual(actual.sort(), [...expected.keys()].sort(), name);
      for (const [key, file] of expected)
        assert.ok(entries.get(key).endsWith("/" + provider + "/" + file.slice(2)), key);
    }
    write("all-exports.ts", imports.join("\n"));
  }
  write(
    "standard.ts",
    `
import Video, {type VideoRef} from "react-native-video";
import {usePreventRemove,router,useRouter} from "expo-router";
import {File} from "expo-file-system";
void [router.reload, useRouter().setTransitionMode, File.pickFileAsync, File.prototype.write];
import {withClamp} from "react-native-reanimated";
import {Directory, Paths} from "expo-file-system";
void [Video, usePreventRemove, withClamp, Directory, Paths];
// @ts-expect-error Roku-only video helper
import {resolveRokuVideoFormat} from "react-native-video";
// @ts-expect-error Roku-only video handle
import type {RokuVideoRef} from "react-native-video";
// @ts-expect-error Roku-only store
import {RouterStore} from "expo-router";
// @ts-expect-error Roku-only provider
import {RokuRouterProvider} from "expo-router";
`,
  );
  write(
    "tsconfig.standard.json",
    JSON.stringify({
      compilerOptions: {
        target: "ES2022",
        module: "ESNext",
        moduleResolution: "bundler",
        types: ["react"],
        strict: true,
        skipLibCheck: true,
        noEmit: true,
        jsx: "react-jsx",
      },
      files: ["standard.ts"],
    }),
  );
  run(resolve(nm, "fixture-tsc/bin/tsc"), ["-p", resolve(root, "tsconfig.standard.json")]);
  console.log("Standard and Roku declarations isolated");
  console.log("Public declarations, template and eight Expo plugins passed");
  mkdirSync(resolve(root, "app"), { recursive: true });
  // Invalid font bytes reach the plugin but cannot be automatically packaged.
  write("heading.ttf", "invalid font");
  write(
    "app/index.tsx",
    (experiment ? 'import * as probes from "../all-exports"; console.log(Object.keys(probes).length);' : "") +
      'import {Text} from "react-native"; import {useFonts} from "expo-font"; export default function Screen(){useFonts({Heading:require("../heading.ttf")}); return <Text>Ready</Text>;}',
  );
  write("tailwind.config.js", 'module.exports={content:[{raw:"<View className=\\"p-4\\"/>"}]};');
  write("style.css", "@tailwind utilities;");
  const css = req(resolve(nm, "react-native-css-interop/roku/project.mjs")).esbuildPlugin(root);
  const compiled = await req("esbuild").build({
    absWorkingDir: root,
    entryPoints: ["style.css"],
    plugins: [css],
    bundle: true,
    external: ["nativewind"],
    write: false,
  });
  assert.match(compiled.outputFiles[0].text, /registerCompiled/);
  assert.match(compiled.outputFiles[0].text, /p-4/);
  for (const bundler of ["esbuild", "metro"]) {
    write("roku.config.json", JSON.stringify({ ...config, bundler }));
    const result = await prepareRokuProject(root, {
      outputDirectory: resolve(root, ".roku", bundler),
    });
    assert.match(readFileSync(resolve(result.generated, "generated-app.js"), "utf8"), /index.tsx/);
    assert.ok(
      result.warnings.some((warning) => warning.includes('asks expo-font for "Heading"')),
      bundler + " font plugin",
    );
    if (experiment) {
      const files = graphFiles(result.generated, bundler);
      for (const name of ["react-native-reanimated", "react-native-worklets"]) {
        assert.ok(files.some((file) => file.startsWith(name + "/")), bundler + " missing upstream " + name);
        assert.ok(!files.some((file) => file.startsWith(provider + "/" + name + "/")));
      }
      assert.ok(files.some((file) => file.startsWith("react-native-reanimated/") &&
        /\/webUtils\.native\.[jt]s$/.test(file)), bundler + " missing the upstream native style helper");
      assert.ok(!files.some((file) => file.startsWith("react-native-web/")), bundler + " bundled the web renderer");
      assert.ok(files.some((file) => file.startsWith("react-native-css-interop/")), bundler + " missing CSS Interop");
      assert.ok(result.warnings.some((w) => w.includes('react-native-css-interop declares react-native-roku peer "0.88.4-rc.0"')),
        bundler + " expected the published CSS Interop peer warning");
      assert.ok(!files.includes(provider + "/react-native-video/roku/index.tsx"), "Unexpected Video wrapper");
      const picker = req.resolve("expo-document-picker").split("node_modules/").at(-1);
      const factory = experiment.fields.libraries["expo-document-picker"].nativeModules.ExpoDocumentPicker;
      assert.ok(files.includes(picker), bundler + " missing upstream picker");
      assert.ok(files.includes(provider + "/" + factory.slice(2)), bundler + " missing picker module");
      for (const [name, spec] of Object.entries(experiment.fields.libraries)) {
        for (const relative of [spec.entry, ...Object.values(spec.subpaths ?? {})].filter(Boolean)) {
          assert.ok(
            files.some((f) => f === provider + "/" + relative.slice(2)),
            bundler + " missing " + name + " " + relative,
          );
        }
      }
    }
    console.log(bundler, "independent consumer passed");
  }
  if (!experiment) return;
  routerFixture(root, write);
  const host = recordingHost(root, req("esbuild").buildSync);
  for (const bundler of ["esbuild", "metro"]) {
    write("roku.config.json", JSON.stringify({ ...config, bundler, buildPlugins: [provider] }));
    const result = await prepareRokuProject(root, { outputDirectory: resolve(root, ".roku", "router-" + bundler) });
    const files = graphFiles(result.generated, bundler);
    for (const file of ["expo-status-bar", "expo-router", "expo-router/build/ExpoRoot", "expo-router/build/global-state/internalNavigationEvents"])
      assert.ok(files.includes(req.resolve(file).split("node_modules/").at(-1)), bundler + " missing " + file);
    runHost(root, host, result, "router");
  }
}

function recordingHost(root, build) {
  const outfile = resolve(root, "recording-host.mjs");
  build({
    stdin: { contents: readFileSync(new URL("recordingHost.mjs", import.meta.url), "utf8"), resolveDir: root },
    outfile, format: "esm", platform: "node", bundle: true, define: { __DEV__: "false" },
  });
  return outfile;
}

function runHost(root, host, result, operation) {
  execFileSync(process.execPath, [
    "--permission", "--allow-fs-read=" + root, host, resolve(result.generated, "application.mjs"), operation,
  ], { cwd: root, env: { CI: "1" }, timeout: 30000, stdio: "inherit" });
}

export async function verifyVideo(root, { name }) {
  const req = createRequire(resolve(root, "package.json"));
  const { prepareLibraryBindings, prepareRokuProject } = req("react-native-roku/build/project");
  const write = (file, data) => writeFileSync(resolve(root, file), JSON.stringify(data));
  const config = { name: "VideoOnly", entry: "App.tsx" };
  write("roku.config.json", config);
  const { library } = prepareLibraryBindings(root);
  assert.deepEqual([...library.packages].sort(), [name, "react-native-video"].sort());
  writeFileSync(
    resolve(root, "App.tsx"),
    `
    import Video, { type VideoRef } from "react-native-video";
    // @ts-expect-error The original package does not promise Roku ref methods.
    import type { RokuVideoRef } from "react-native-video";
    import { useRef } from "react";
    export default function App() {
      const ref = useRef<VideoRef>(null);
      return <Video ref={ref} paused source={{uri:"https://example.org/test.mp4"}} />;
    }`,
  );
  writeFileSync(resolve(root, "Extended.tsx"), `
    import { useRef, useState } from "react";
    import { Pressable, Text, View } from "react-native";
    import Video, { DRMType, type VideoRef } from "react-native-video";
    import { SceneVideoObserver, type SceneVideoObserverRef } from "react-native-roku/primitives";
    export default function Extended() {
      const ref = useRef<VideoRef>(null);
      const observer = useRef<SceneVideoObserverRef>(null);
      const [address, setAddress] = useState("");
      function replace() {
        const player = ref.current;
        if (!player || !observer.current?.hasActiveSource()) throw Error("No active source");
        observer.current.getDownloadedTimeRanges();
        const drm = {type:DRMType.WIDEVINE, licenseServer:"https://fixture.invalid/license"};
        if (address.endsWith("second.mpd")) {
          player.setSource({uri:address, drm:{...drm, getLicense:() => { throw Error("Unexpected license request"); }}});
        } else player.setSource({uri:"https://fixture.invalid/second.mpd", drm});
      }
      return <View>
        <Pressable nativeID="replace" onPress={replace}><Text>Replace</Text></Pressable>
        <SceneVideoObserver ref={observer} onObservation={event => {
          if (event.kind === "frame") setAddress("presented " + event.snapshot.renderedPosition);
        }}>
          <Video ref={ref} paused source={{uri:"https://fixture.invalid/first.mp4", type:"video/mp4"}}
            maxBitRate={2500900} onError={({error})=>setAddress(String(error.errorCode))}
            style={{width:640,height:360}} onLoadStart={event => setAddress(event.uri)}
            renderLoader={() => <Text>{address}</Text>} />
        </SceneVideoObserver>
        {address === "C30_VIDEO_DRM" && <Text>{address}</Text>}
      </View>;
    }`);
  const host = recordingHost(root, req("esbuild").buildSync);
  write("tsconfig.json", { extends: name + "/tsconfig.json", files: ["App.tsx", "Extended.tsx"] });
  execFileSync(resolve(root, "node_modules/fixture-tsc/bin/tsc"), ["-p", root], {
    cwd: root,
    stdio: "inherit",
  });
  for (const bundler of ["esbuild", "metro"]) {
    write("roku.config.json", { ...config, bundler });
    const result = await prepareRokuProject(root, { outputDirectory: resolve(root, ".roku", bundler) });
    videoGraph(graphFiles(result.generated, bundler), name);
    write("roku.config.json", { ...config, bundler, entry: "Extended.tsx" });
    const extended = await prepareRokuProject(root, { outputDirectory: resolve(root, ".roku", "extended-" + bundler) });
    runHost(root, host, extended, "video");
  }
  console.log("PASS Video-only app with the original entry, no extra trust and no build plugins");
  await checkProviders(root, { prepareLibraryBindings, prepareRokuProject });
}
