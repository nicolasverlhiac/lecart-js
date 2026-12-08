import { readFileSync, rmSync } from 'node:fs';
import typescript from '@rollup/plugin-typescript';
import terser from '@rollup/plugin-terser';
import dts from 'rollup-plugin-dts';
import copy from 'rollup-plugin-copy';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// Vide dist/ avant le build, pour ne jamais publier un fichier d'une version précédente
function cleanDist() {
  let done = false;
  return {
    name: 'lecart-clean-dist',
    buildStart() {
      if (done) return;
      rmSync('dist', { recursive: true, force: true });
      done = true;
    }
  };
}

// Injecte le numéro de version de package.json dans src/version.ts
function injectVersion() {
  return {
    name: 'lecart-inject-version',
    transform(code, id) {
      if (!/src[\\/]version\.ts$/.test(id)) return null;
      return { code: code.replace(/__LECART_VERSION__/g, pkg.version), map: null };
    }
  };
}

const banner = `/*! LeCart v${pkg.version} | MIT License | https://github.com/nicolasverlhiac/lecart-js */`;

const config = [
  {
    input: 'src/index.ts',
    output: [
      // Version lisible, pour le débogage
      {
        file: 'dist/lecart.js',
        format: 'umd',
        name: 'LeCart',
        banner,
        sourcemap: true
      },
      // Version minifiée, celle des exemples et du CDN
      {
        file: 'dist/lecart.min.js',
        format: 'umd',
        name: 'LeCart',
        banner,
        sourcemap: true,
        plugins: [terser({ format: { comments: /^!/ } })]
      },
      // Modules pour les bundlers et Node
      {
        file: 'dist/lecart.esm.js',
        format: 'esm',
        banner,
        sourcemap: true
      },
      {
        file: 'dist/lecart.cjs',
        format: 'cjs',
        exports: 'default',
        banner,
        sourcemap: true
      }
    ],
    plugins: [
      cleanDist(),
      injectVersion(),
      // Les déclarations viennent du bundle dts ci-dessous, un seul fichier publié
      typescript({ tsconfig: './tsconfig.json', declaration: false, declarationMap: false }),
      copy({
        targets: [
          { src: 'src/styles/lecart.css', dest: 'dist' }
        ]
      })
    ]
  },
  // Déclarations TypeScript en un seul fichier
  {
    input: 'src/index.ts',
    output: {
      file: 'dist/lecart.d.ts',
      format: 'es'
    },
    plugins: [dts()]
  }
];

export default config;
