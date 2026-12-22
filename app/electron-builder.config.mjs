// How Lathe is packed. `npm run package` makes the app itself, `npm run installers` what people download.
// Without a certificate the Mac app is signed for this computer only, so macOS warns about it and it can't replace itself:
// "Download" then opens the release page. With CSC_LINK set (see README) it updates in place.
const signed = !!process.env.CSC_LINK;
export default {
  appId: "dev.lathe.app",
  productName: "Lathe",
  asar: false, // R and Python read the kernels from disk
  directories: { output: "release", buildResources: "build" },
  files: ["dist/**", "dist-electron/**", "kernels/**", "demo/**", "package.json", "!**/__pycache__/**", "!node_modules/@anthropic-ai/claude-agent-sdk-*/**"],
  mac: { target: [{ target: "dmg", arch: ["arm64", "x64"] }, { target: "zip", arch: ["arm64", "x64"] }], icon: "build/icon.icns", category: "public.app-category.developer-tools", ...(signed ? {} : { identity: "-", hardenedRuntime: false }) },
  win: { target: [{ target: "nsis", arch: ["x64"] }], icon: "build/icon.ico" },
  nsis: { oneClick: true, perMachine: false },
  artifactName: "Lathe-${version}-${arch}.${ext}",
  publish: { provider: "github", owner: "bbanyuls", repo: "lathe", releaseType: "draft" },
};
