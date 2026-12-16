const fs = require('fs');
const vm = require('vm');

const html = fs.readFileSync('index.html', 'utf8');
const scripts = [];
let offset = 0;
while ((offset = html.indexOf('<script', offset)) !== -1) {
  const start = html.indexOf('>', offset) + 1;
  const end = html.indexOf('</script>', start);
  if (start === 0 || end === -1) throw new Error('Tag script HTML tidak lengkap.');
  scripts.push(html.slice(start, end));
  offset = end + 9;
}

scripts.filter((script) => script.trim()).forEach((script) => new vm.Script(script));
console.log(`HTML memuat ${scripts.length} tag script; JavaScript inline valid.`);
