// Print only the dependencies requested. Never change a consumer's manifest.
import { packages, plan } from "./catalog.mjs";

const names = process.argv.slice(2);
if (!names.length || names.includes("--help")) {
  console.log("Usage: node scripts/aliases.mjs <upstream-name> [...]\n\n" + Object.keys(packages).sort().join("\n"));
} else {
  const { deps } = plan("published", "rn");
  const dependencies = { "react-native-roku": deps["react-native-roku"] };
  for (const name of names) {
    if (!Object.hasOwn(packages, name)) {
      console.error("Unknown upstream package " + JSON.stringify(name) + ". Use --help for the catalog.");
      process.exit(1);
    }
    dependencies[name] = deps[name];
  }
  console.log(JSON.stringify({ dependencies }, null, 2));
}
