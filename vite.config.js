import { defineConfig } from 'vite';
import { strings } from './src/strings.js';

// index.html takes its few words from src/strings.js, so that they are on the
// page even when the script never runs.
const words = {
  name: 'words',
  transformIndexHtml: {
    order: 'pre',
    handler: (html) => html.replaceAll('%TITLE%', strings.title).replaceAll('%FAIL%', strings.fail),
  },
};

// The build must load from one plain script tag. Vite writes a module script in
// the head; a plain script there would run before the body exists, so it moves
// to the end of the body.
const plainScript = {
  name: 'plain-script',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler(html) {
      let src = null;
      const rest = html.replace(/\s*<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/g, (_, file) => {
        if (src) throw new Error('expected one script tag');
        src = file;
        return '';
      });
      if (!src) throw new Error('no script tag found in index.html');
      return rest.replace('</body>', `  <script src="${src}"></script>\n  </body>`);
    },
  },
};

export default defineConfig({
  base: './',
  plugins: [words, plainScript],
  build: {
    target: 'es2020',
    modulePreload: false,
    chunkSizeWarningLimit: 1200,
    rolldownOptions: {
      output: { format: 'iife', name: 'sandflykt', entryFileNames: 'game.js' },
    },
  },
});
