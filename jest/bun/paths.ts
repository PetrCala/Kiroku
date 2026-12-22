import fs from 'fs';
import path from 'path';

const ROOT = fs.realpathSync(path.resolve(__dirname, '../..'));

/**
 * The folder itself, not the way to it: in a git worktree `node_modules` is a
 * symlink to the main checkout's, and Bun names files by their real path.
 */
const NODE_MODULES = fs.realpathSync(path.join(ROOT, 'node_modules'));

export {ROOT, NODE_MODULES};
