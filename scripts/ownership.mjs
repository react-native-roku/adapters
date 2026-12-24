import { execFileSync } from "node:child_process";
import { existsSync, globSync, readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import ts from "@typescript/typescript6";
import platformFiles from "../compatibility/platform-files.json" with { type: "json" };
import { root } from "./catalog.mjs";

const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trimEnd();

export function deepImports(source, names) {
  return ts
    .preProcessFile(source, true, true)
    .importedFiles.map(({ fileName }) => fileName)
    .filter(
      (path) =>
        path.startsWith("react-native/Libraries/") ||
        path.startsWith("react-native/src/private/") ||
        names.some(
          (name) =>
            path.startsWith(name + "/") &&
            /^(src|lib|build|dist|internal)\//.test(path.slice(name.length + 1)),
        ),
    );
}

// Only paths with a platform sibling in the upstream source qualify.
// A library may also have a separate replacement of shared JavaScript.
export function fileRoles(name, spec) {
  const platform = {};
  const replacements = [];
  for (const key of Object.keys(spec.files ?? {})) {
    const target = platformFiles[name]?.[key];
    if (target) platform[key] = target;
    else replacements.push(key);
  }
  return { platform, replacements };
}

// Read historical data as text only. Never load a previous revision's modules.
export function inventory(base) {
  const files = base
    ? git("ls-tree", "-r", "--name-only", base, "--", "adapters", "pilot").split("\n")
    : globSync(["adapters/**/*", "pilot/**/*"], { cwd: root });
  const read = (file) =>
    base
      ? execFileSync("git", ["show", base + ":" + file], { cwd: root, encoding: "utf8" })
      : readFileSync(resolve(root, file), "utf8");
  const names = Object.keys(JSON.parse(read("compatibility/catalog.json")).packages);
  const rows = Object.create(null);
  const withoutBinding = [];
  for (const folder of ["adapters", "pilot"]) {
    const manifest = folder + "/libraries.json";
    if (!files.includes(manifest)) continue;
    const data = JSON.parse(read(manifest));
    if (folder === "pilot") withoutBinding.push(...(data.withoutBinding ?? []));
    for (const [name, spec] of Object.entries(data.libraries ?? data)) {
      const prefix = folder + "/" + basename(name) + "/roku/";
      const imports = new Set();
      let lines = 0;
      for (const file of files) {
        if (!file.startsWith(prefix) || !/\.[cm]?[jt]sx?$/.test(file)) continue;
        const source = read(file);
        lines += source.split("\n").length - Number(source.endsWith("\n"));
        for (const path of deepImports(source, names)) imports.add(path);
      }
      rows[name] = {
        lines,
        entry: Boolean(spec.entry),
        files: Object.keys(spec.files ?? {}).sort(),
        ...fileRoles(name, spec),
        subpaths: Object.keys(spec.subpaths ?? {}).sort(),
        imports: [...imports].sort(),
      };
    }
  }
  let sharedLines = 0;
  for (const file of files.filter((path) => /^adapters\/expo-shared\/.*\.ts$/.test(path))) {
    const source = read(file);
    if (ts.preProcessFile(source, true, true).importedFiles.length)
      throw new Error("Shared Expo helpers must stay self-contained: " + file);
    sharedLines += source.split("\n").length - Number(source.endsWith("\n"));
  }
  const exceptions = names.filter((name) => !Object.hasOwn(rows, name) && !withoutBinding.includes(name));
  return { rows, sharedLines, withoutBinding, exceptions };
}

export function report({ base, current, previous }) {
  const rows = Object.entries(current.rows).sort((a, b) => b[1].lines - a[1].lines);
  const sum = (metric) => rows.reduce((total, [, row]) => total + metric(row), 0);
  const output = [
    "## Companion maintenance",
    "",
    "Source retained across both manifests, including preview fixtures. Counts do not establish release coverage.",
    "",
    rows.length +
      " libraries, " +
      (sum((r) => r.lines) + (current.sharedLines ?? 0)) +
      " lines, " +
      sum((r) => Number(r.entry)) +
      " replacement entries, " +
      sum((r) => Object.keys(r.platform ?? {}).length) +
      " platform files, " +
      sum((r) => (r.replacements ?? r.files).length) +
      " replacements of shared files, " +
      sum((r) => r.subpaths.length) +
      " subpaths and " +
      sum((r) => r.imports.length) +
      " deep imports.",
    "",
    ...(current.sharedLines ? [current.sharedLines + " lines shared across Expo bindings.", ""] : []),
    ...(current.withoutBinding?.length ? [
      rows.filter(([name]) => !current.withoutBinding.includes(name)).length +
        " libraries with development bindings. Unchanged upstream — " + current.withoutBinding.join(", "),
    ] : []),
    "Scoped exceptions — " + (current.exceptions.join(", ") || "none"),
    "",
    base ? "Changes since `" + base.slice(0, 10) + "`" : "No earlier snapshot available.",
    "",
    "| Library | Lines | Entry replaced | Platform files | Shared files replaced | Subpaths | Deep imports | Changes |",
    "| --- | ---: | --- | ---: | ---: | ---: | ---: | --- |",
  ];
  for (const [name, row] of rows) {
    const old = previous?.rows[name];
    const changes = [];
    if (current.withoutBinding?.includes(name)) changes.push("preview only");
    if (old) {
      const delta = row.lines - old.lines;
      if (delta) changes.push((delta > 0 ? "+" : "") + delta + " lines");
      if (old.entry !== row.entry) changes.push(row.entry ? "replaced entry" : "restored entry");
      for (const field of ["files", "subpaths", "imports"]) {
        if (JSON.stringify(old[field]) !== JSON.stringify(row[field])) changes.push(field + " changed");
      }
    } else if (previous) changes.push("added");
    output.push(
      [
        "",
        name,
        row.lines,
        row.entry ? "yes" : "no",
        Object.keys(row.platform ?? {}).length,
        (row.replacements ?? row.files).length,
        row.subpaths.length,
        row.imports.length,
        changes.join(", ") || "—",
        "",
      ]
        .join(" | ")
        .trim(),
    );
  }
  for (const name of Object.keys(previous?.rows ?? {}))
    if (!Object.hasOwn(current.rows, name)) output.push("| " + name + " | — | — | — | — | — | — | removed |");
  output.push(
    "",
    "Keep new packages outside the companion. Test the original import, the operation and cleanup first.",
    "",
  );
  return output.join("\n");
}

if (import.meta.main) {
  const weekly = process.argv[2] === "--weekly";
  let base;
  if (existsSync(resolve(root, ".git"))) {
    base = weekly
      ? git("rev-list", "--first-parent", "--before=7 days ago", "-1", "HEAD")
      : git("rev-list", "--first-parent", "-2", "HEAD").split("\n")[1];
  }
  const snapshot = { base: base || null, current: inventory(), previous: base ? inventory(base) : null };
  if (weekly) writeFileSync(process.argv[3], JSON.stringify(snapshot, null, 2) + "\n");
  process.stdout.write(report(snapshot));
}
