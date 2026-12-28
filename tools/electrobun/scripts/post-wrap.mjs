// postWrap build hook: Electrobun packages the CEF helpers as bare .app
// folders without an Info.plist, so macOS registers them as foreground apps
// and they can surface in the Dock/taskbar and app switcher. Write the same
// LSUIElement plist Electron uses for its helpers; this runs before signing,
// hashing and archive creation so packaged updates ship the fixed bundles.
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

if (process.env.ELECTROBUN_OS === "macos") {
  const bundlePath = process.env.ELECTROBUN_WRAPPER_BUNDLE_PATH;
  if (!bundlePath) {
    throw new Error("post-wrap: ELECTROBUN_WRAPPER_BUNDLE_PATH is not set");
  }
  const identifier = process.env.ELECTROBUN_APP_IDENTIFIER || "dev.smurf.d2-survivors";
  const version = process.env.ELECTROBUN_APP_VERSION || "0.0.0";
  const frameworks = path.join(bundlePath, "Contents", "Frameworks");
  if (!existsSync(frameworks)) {
    throw new Error(`post-wrap: missing Frameworks directory at ${frameworks}`);
  }

  const escapeXml = (value) =>
    String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const helpers = readdirSync(frameworks, { withFileTypes: true }).filter(
    (entry) => entry.isDirectory() && entry.name.endsWith(".app"),
  );
  if (helpers.length === 0) {
    throw new Error(`post-wrap: no helper .app bundles found under ${frameworks}`);
  }

  for (const helper of helpers) {
    const contents = path.join(frameworks, helper.name, "Contents");
    const macos = path.join(contents, "MacOS");
    if (!existsSync(macos)) {
      throw new Error(`post-wrap: helper ${helper.name} has no Contents/MacOS`);
    }
    const executables = readdirSync(macos).filter((name) => !name.startsWith("."));
    if (executables.length !== 1) {
      throw new Error(`post-wrap: helper ${helper.name} has an unexpected executable layout`);
    }
    const executable = executables[0];
    const displayName = helper.name.slice(0, -".app".length);
    const variant = /\(([^)]+)\)\s*$/.exec(displayName)?.[1] ?? "";
    const suffix = variant
      ? `.${variant.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`
      : "";
    const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDisplayName</key>
  <string>${escapeXml(displayName)}</string>
  <key>CFBundleExecutable</key>
  <string>${escapeXml(executable)}</string>
  <key>CFBundleIdentifier</key>
  <string>${escapeXml(identifier)}.helper${escapeXml(suffix)}</string>
  <key>CFBundleName</key>
  <string>${escapeXml(displayName)}</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>${escapeXml(version)}</string>
  <key>CFBundleVersion</key>
  <string>${escapeXml(version)}</string>
  <key>LSUIElement</key>
  <true/>
</dict>
</plist>
`;
    writeFileSync(path.join(contents, "Info.plist"), plist);
  }
  console.log(`post-wrap: wrote LSUIElement Info.plist for ${helpers.length} helper bundles`);
}
