// Consistency check of the agentic coding setup.
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const list = (p) => readdirSync(new URL(p, root));
const problems = [];
const frontmatter = (text) => Object.fromEntries(
  (/^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? '').split('\n').map((l) => /^([\w-]+):\s*(.*)$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2]]));

const tools = new Set(['Read', 'Grep', 'Glob', 'Edit', 'Write', 'Bash']);
const agents = list('.claude/agents').map((file) => {
  const meta = frontmatter(read(`.claude/agents/${file}`));
  if (meta.name !== file.replace('.md', '')) problems.push(`${file}: name does not match file`);
  if (!meta.description) problems.push(`${file}: no description`);
  for (const tool of (meta.tools ?? '').split(',').map((t) => t.trim())) if (!tools.has(tool)) problems.push(`${file}: unknown tool "${tool}"`);
  if (/review/.test(file) && /Edit|Write/.test(meta.tools)) problems.push(`${file}: reviewer must not have edit tools`);
  return meta.name;
});
const skills = list('.claude/skills').map((dir) => {
  const meta = frontmatter(read(`.claude/skills/${dir}/SKILL.md`));
  if (meta.name !== dir || !meta.description) problems.push(`skill ${dir}: name/description`);
  return dir;
});

const documents = ['CLAUDE.md', 'docs/AGENTIC.md', ...skills.map((s) => `.claude/skills/${s}/SKILL.md`), ...list('.claude/rules').map((r) => `.claude/rules/${r}`), ...agents.map((a) => `.claude/agents/${a}.md`)];
for (const doc of documents) {
  for (const [, token] of read(doc).matchAll(/`([^`\n]+)`/g)) {
    if (/^themaler-[a-z-]+$/.test(token) && ![...agents, ...skills].includes(token) && !['themaler-app-engineer', 'themaler-ai-engineer'].includes(token)) problems.push(`${doc}: unknown "${token}"`);
    if (/^(src|docs|public|tools|config|assets|\.claude)\/[\w./-]*$/.test(token) && !existsSync(new URL(token, root))) problems.push(`${doc}: missing path ${token}`);
    const script = /^npm (?:run )?([\w:-]+)$/.exec(token)?.[1];
    if (script && !(script in JSON.parse(read('package.json')).scripts)) problems.push(`${doc}: unknown script ${script}`);
  }
}
for (const rule of list('.claude/rules')) {
  for (const [, glob] of read(`.claude/rules/${rule}`).matchAll(/^\s+- "([^"]+)"$/gm)) {
    if (!existsSync(new URL(glob.replace('/**', ''), root))) problems.push(`${rule}: path matches nothing: ${glob}`);
  }
}
const permissions = JSON.parse(read('.claude/settings.json')).permissions;
if (permissions.allow) problems.push('settings.json must not grant permissions');
for (const needed of ['Bash(git commit *)', 'Bash(git push *)']) if (!permissions.ask.includes(needed)) problems.push(`settings.json: missing ${needed}`);

if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`OK: ${agents.length} agents, ${skills.length} skills, ${list('.claude/rules').length} rules`);
