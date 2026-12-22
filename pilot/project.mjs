// Only the trusted companion is selected as a build plugin. Keep this entry
// safe to load even when the consumer installs just one of the optional peers.
export { buildWarnings } from "./expo-font/roku/project.mjs";
export { entry, findRoutesDirectory, isRouterNavigationImport } from "./expo-router/roku/project.mjs";
import * as router from "./expo-router/roku/project.mjs";

export function prepareEntry(options) {
  if (!options.entries.has("expo-router"))
    throw Error("The Router entry requires the installed expo-router companion binding.");
  return router.prepareEntry(options);
}

export function resolveLibrary(options) {
  if (options.library?.entries?.has("expo-router")) return router.resolveLibrary(options);
}
