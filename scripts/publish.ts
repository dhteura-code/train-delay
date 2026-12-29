// Puts the built app (dist/) on the gh-pages branch, which GitHub Pages serves.
// Uses its own index file, so the working copy and the main branch are left alone.
import { execFileSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const env = { ...process.env, GIT_INDEX_FILE: resolve('.git/publish-index'), GIT_WORK_TREE: resolve('dist'), GIT_DIR: resolve('.git') };
const git = (...args: string[]) => execFileSync('git', args, { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

writeFileSync('dist/.nojekyll', '');
rmSync(env.GIT_INDEX_FILE, { force: true });
git('add', '--all', '--force', '.');
const tree = git('write-tree');
let parent: string[] = [];
try { parent = ['-p', git('rev-parse', '--verify', '--quiet', 'refs/heads/gh-pages')]; } catch { /* first time */ }
const commit = git('commit-tree', tree, ...parent, '-m', `Publish ${new Date().toISOString().slice(0, 16)}Z`);
git('update-ref', 'refs/heads/gh-pages', commit);
rmSync(env.GIT_INDEX_FILE, { force: true });

execFileSync('git', ['push', 'origin', 'gh-pages'], { stdio: 'inherit' });
console.log('פורסם. השינוי יופיע באתר בתוך כמה דקות.');
