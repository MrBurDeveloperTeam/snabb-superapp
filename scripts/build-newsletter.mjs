import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));

// Used by the main Vite build, including deployments that invoke Vite directly.
export function newsletterBuildPlugin() {
  let outDir;
  return {
    name: 'protected-newsletter-build',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      const root = path.join(projectRoot, 'newsletter-landing');
      await build({
        root,
        configFile: path.join(root, 'vite.config.js'),
        build: { outDir: path.join(outDir, 'newsletter'), emptyOutDir: false },
      });
      // Bundle the access gate so Pages receives a self-contained module.
      await build({
        configFile: false,
        root: projectRoot,
        publicDir: false,
        build: {
          outDir,
          emptyOutDir: false,
          target: 'es2022',
          minify: false,
          lib: { entry: path.join(projectRoot, 'public/_worker.js'), formats: ['es'], fileName: () => '_worker.js' },
        },
      });
    },
  };
}
