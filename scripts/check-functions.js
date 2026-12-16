const fs = require('fs');
const path = require('path');

const MAX_VERCEL_HOBBY_FUNCTIONS = 12;

function listJsFiles(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listJsFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      files.push(fullPath.replace(/\\/g, '/'));
    }
  }
  return files;
}

const functions = listJsFiles('api').sort();
console.log(`Serverless Functions (${functions.length}/${MAX_VERCEL_HOBBY_FUNCTIONS}):`);
functions.forEach((fn) => console.log(`- ${fn}`));

if (functions.length > MAX_VERCEL_HOBBY_FUNCTIONS) {
  throw new Error(`Jumlah Serverless Functions (${functions.length}) melebihi batas Vercel Hobby (${MAX_VERCEL_HOBBY_FUNCTIONS}).`);
}
