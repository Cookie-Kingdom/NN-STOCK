import { fileURLToPath } from "node:url";
import type { StorybookConfig } from "@storybook/nextjs-vite";
import { mergeConfig } from "vite";

const mock = (name: string) =>
  fileURLToPath(new URL(`./mocks/${name}.ts`, import.meta.url));

// shortcut: Storybook 10.6 mocks the pre-16.4 layout cache; remove when its AppRouterProvider supports parentRenderTree.
const appRouterCompatibility = {
  name: "storybook-next-layout-cache",
  transform(code: string, id: string) {
    if (
      !/@storybook\/nextjs-vite\/dist\/_browser-chunks\/[^/]+\.js$/.test(
        id.replaceAll("\\", "/").split("?")[0],
      ) ||
      !code.includes("AppRouterProvider") ||
      code.includes("parentRenderTree:")
    )
      return;
    const anchor = "parentCacheNode: newLazyCacheNode,";
    if (code.split(anchor).length !== 2)
      throw new Error(
        "Storybook AppRouterProvider changed; review the Next.js layout-cache compatibility patch.",
      );
    return {
      code: code.replace(
        anchor,
        `${anchor} parentRenderTree: { data: { bfcacheId: 0 } },`,
      ),
      map: null,
    };
  },
};

const config: StorybookConfig = {
  framework: "@storybook/nextjs-vite",
  stories: [
    "../src/components/atoms/**/*.stories.tsx",
    "../src/components/molecules/**/*.stories.tsx",
    "../src/components/organisms/**/*.stories.tsx",
  ],
  viteFinal: (config) =>
    mergeConfig(config, {
      plugins: [appRouterCompatibility],
      optimizeDeps: { rolldownOptions: { plugins: [appRouterCompatibility] } },
      resolve: {
        // Both modules create the Supabase client at import; swap in-memory versions.
        alias: [
          { find: /^@\/lib\/persistence$/, replacement: mock("persistence") },
          { find: /^@\/lib\/session$/, replacement: mock("session") },
        ],
      },
      // Running `next dev`/`next build` alongside rewrites .next; don't reload Storybook for it.
      server: { watch: { ignored: ["**/.next/**"] } },
    }),
};

export default config;
