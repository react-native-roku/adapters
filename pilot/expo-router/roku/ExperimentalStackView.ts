// Metro otherwise pulls experimental Fabric split views into standard Stack apps.
export function ExperimentalStackView(): never {
  throw new Error("ExperimentalStack requires native screen views. Use Stack on Roku.");
}
