import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { metadata } from './src/seo.js';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

function render(html,path) {
  const page=metadata(path);
  const tags=[
    '<title>'+page.title+'</title>',
    '<meta name="robots" content="'+page.robots+'" />'
  ];
  if(page.url) tags.push(
    '<meta name="description" content="'+page.description+'" />',
    '<link rel="canonical" href="'+page.url+'" />',
    '<meta property="og:type" content="website" />',
    '<meta property="og:title" content="'+page.title+'" />',
    '<meta property="og:description" content="'+page.description+'" />',
    '<meta property="og:url" content="'+page.url+'" />'
  );
  return html.replace('<!-- page metadata -->',tags.join('\n    '));
}

export default defineConfig({
  plugins: [react(), {
    name:'public-page-metadata',
    apply:'build',
    writeBundle({dir}) {
      const template=readFileSync(join(dir,'index.html'),'utf8');
      if (!template.includes('<!-- page metadata -->')) throw Error('Missing metadata template');
      writeFileSync(join(dir,'index.html'),render(template,'/'));
      writeFileSync(join(dir,'rules.html'),render(template,'/terms'));
      writeFileSync(join(dir,'account.html'),render(template,'/panel'));
    }
  }],
  server: {port:3000,host:'127.0.0.1',strictPort:true},
  preview: {port:3000,host:'127.0.0.1',strictPort:true}
});
