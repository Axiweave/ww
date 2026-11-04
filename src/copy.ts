import {
	constants,
	copyFileSync,
	lstatSync,
	mkdirSync,
	readdirSync,
	readlinkSync,
	realpathSync,
	symlinkSync,
	unlinkSync,
	rmdirSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { excluded } from "./config";
import type { EffectiveConfig } from "./config";
import { indexEntries } from "./git";

export type Ledger = Map<string, string>;
export function fingerprint(path: string): string {
	const s = lstatSync(path, { bigint: true });
	// Directory contents are verified separately; own child creation changes directory timestamps.
	return s.isDirectory() ? `d:${s.dev}:${s.ino}` : `${s.dev}:${s.ino}:${s.size}:${s.mtimeNs}:${s.ctimeNs}:${s.mode}`;
}
export function snapshot(root: string, ledger: Ledger): void {
	ledger.set(root, fingerprint(root));
	for (const entry of readdirSync(root, { withFileTypes: true })) {
		const path = join(root, entry.name);
		if (entry.isDirectory()) snapshot(path, ledger);
		else ledger.set(path, fingerprint(path));
	}
}
export function cleanOwned(root: string, ledger: Ledger): boolean {
	const found: string[] = [];
	function inspect(path: string): boolean {
		try {
			if (ledger.get(path) !== fingerprint(path)) return false;
			found.push(path);
			if (lstatSync(path).isDirectory())
				for (const child of readdirSync(path)) if (!inspect(join(path, child))) return false;
			return true;
		} catch {
			return false;
		}
	}
	if (!inspect(root)) return false;
	for (const path of found.reverse()) {
		// Recheck before each destructive call and never recursively delete uncertain paths.
		if (ledger.get(path) !== fingerprint(path)) return false;
		if (lstatSync(path).isDirectory()) rmdirSync(path);
		else unlinkSync(path);
	}
	return true;
}
/** Every ancestor directory of the index paths, so prefix checks cost one lookup. */
function directories(entries: { path: string }[]): Set<string> {
	const dirs = new Set<string>();
	for (const { path } of entries)
		for (let i = path.lastIndexOf("/"); i > 0; i = path.lastIndexOf("/", i - 1)) {
			const dir = path.slice(0, i);
			if (dirs.has(dir)) break;
			dirs.add(dir);
		}
	return dirs;
}
/** A worktree root or a bare repository directory, so nested repositories stay out of extras. */
function isRepo(names: string[]): boolean {
	return names.includes(".git") || (names.includes("HEAD") && names.includes("objects") && names.includes("refs"));
}
function nestedRepo(dir: string): boolean {
	const entries = readdirSync(dir, { withFileTypes: true });
	return isRepo(entries.map(e => e.name)) || entries.some(e => e.isDirectory() && nestedRepo(join(dir, e.name)));
}
/**
 * Copies the extras of `source` into `dest`. Entries that match `copy.symlink` become links to the
 * entry of the same path in `primary`, never copies, whichever worktree runs the creation.
 */
export function copyExtras(
	source: string,
	primary: string,
	dest: string,
	config: EffectiveConfig,
	ledger: Ledger,
): void {
	const sourceIndex = indexEntries(source);
	const primaryIndex = source === primary ? sourceIndex : indexEntries(primary);
	const primaryDirs = directories(primaryIndex);
	const targetIndex = indexEntries(dest);
	const targets = new Set(targetIndex.map(e => e.path));
	const targetDirs = directories(targetIndex);
	const destRoot = resolve(dest);
	const readyDirs = new Set<string>();
	const skipped = new Set<string>();
	function skip(path: string) {
		if (!skipped.has(path)) {
			skipped.add(path);
			console.error(`Skipped nested Git path: ${path}`);
		}
	}
	function ensureDirectory(path: string): void {
		if (path === dest || readyDirs.has(path)) return;
		ensureDirectory(dirname(path));
		try {
			if (!lstatSync(path).isDirectory()) throw new Error(`Destination path is not a directory: ${path}`);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
			mkdirSync(path);
			ledger.set(path, fingerprint(path));
		}
		readyDirs.add(path);
	}
	/**
	 * The `copy.symlink` decision for a path, or undefined when no pattern matches. Patterns match the
	 * primary entry, so a link to a primary directory still matches `dir/`. When the primary entry is
	 * missing, the invoking entry type decides the match. It reads only the primary worktree and the new checkout.
	 */
	function linkable(rel: string, directory: boolean): "missing" | "link" | "tracked" | "nested" | undefined {
		// A directory test matches a superset of patterns, so it is a cheap prefilter before the lstat.
		if (!config.symlink.length || !excluded(rel, true, config.symlink)) return undefined;
		let stat;
		try {
			stat = lstatSync(join(primary, rel));
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
			return excluded(rel, directory, config.symlink) ? "missing" : undefined;
		}
		if (!excluded(rel, stat.isDirectory(), config.symlink)) return undefined;
		if (!stat.isDirectory()) return "link";
		if (primaryDirs.has(rel) || targetDirs.has(rel)) return "tracked";
		return nestedRepo(join(primary, rel)) ? "nested" : "link";
	}
	function link(rel: string, from: string, to: string, isLink: boolean): void {
		if (targets.has(rel) || targetDirs.has(rel)) throw new Error(`Extra conflicts with tracked path: ${rel}`);
		let text = from;
		if (isLink) {
			try {
				text = realpathSync(from);
			} catch (error) {
				const code = (error as NodeJS.ErrnoException).code;
				if (code !== "ENOENT" && code !== "ELOOP") throw error;
				console.error(`Skipped dangling link: ${rel}`);
				return;
			}
		}
		ensureDirectory(dirname(to));
		const before = fingerprint(from);
		try {
			symlinkSync(text, to);
		} catch (error) {
			throw new Error(`Cannot link ${rel}: ${String(error)}`);
		}
		ledger.set(to, fingerprint(to));
		console.error(`Linked: ${rel}`);
		if (before !== fingerprint(from)) throw new Error(`Source changed while copying: ${rel}`);
	}
	/** Copies extras of `root` when it is the source, and links matches when it is the primary. */
	function walk(root: string, index: typeof sourceIndex): void {
		const copying = root === source,
			linking = root === primary;
		const tracked = new Set(index.map(e => e.path));
		const trackedDirs = directories(index);
		const gitlinks = [...index, ...targetIndex].filter(e => e.mode === "160000").map(e => e.path);
		// `inside` marks descendants of a matched directory that could not be linked.
		function visit(rel: string, inside: boolean): void {
			if (!rel || rel.split("/").includes("..") || rel.startsWith("/")) throw new Error(`Unsafe extra path: ${rel}`);
			if (rel.split("/").includes(".git")) return;
			if (gitlinks.some(p => rel === p || rel.startsWith(`${p}/`))) {
				if (copying || inside) skip(rel);
				return;
			}
			const from = join(root, rel),
				to = join(dest, rel);
			if (resolve(from) === destRoot || resolve(from).startsWith(`${destRoot}/`)) return;
			// Tracked paths are never extras, whatever their type. Skip them before any filesystem call.
			if (tracked.has(rel)) return;
			const stat = lstatSync(from);
			if (excluded(rel, stat.isDirectory(), config.exclude)) return;
			const decision = linkable(rel, stat.isDirectory());
			if (decision) {
				if (decision === "missing") return;
				if (decision === "link") {
					if (linking) link(rel, from, to, stat.isSymbolicLink());
					return;
				}
				if (linking)
					console.error(
						`Not linked, contains ${decision === "tracked" ? "tracked paths" : "a nested repository"}: ${rel}`,
					);
				if (!stat.isDirectory()) return;
				inside = true;
			}
			if (stat.isDirectory()) {
				const names = readdirSync(from);
				if (isRepo(names)) {
					if (copying || inside) skip(rel);
					return;
				}
				if (copying && names.length === 0 && !trackedDirs.has(rel)) ensureDirectory(to);
				for (const name of names) visit(`${rel}/${name}`, inside);
				return;
			}
			if (!copying) return;
			if (targets.has(rel) || targetDirs.has(rel)) throw new Error(`Extra conflicts with tracked path: ${rel}`);
			ensureDirectory(dirname(to));
			const before = fingerprint(from);
			if (stat.isSymbolicLink()) symlinkSync(readlinkSync(from), to);
			else if (stat.isFile()) {
				try {
					copyFileSync(from, to, constants.COPYFILE_EXCL | (config.cow ? constants.COPYFILE_FICLONE_FORCE : 0));
				} catch (error) {
					throw new Error(`Cannot ${config.cow ? "clone" : "copy"} ${rel}: ${String(error)}`);
				}
			} else throw new Error(`Unsupported special file: ${rel}. Exclude it in ww.toml.`);
			ledger.set(to, fingerprint(to));
			if (before !== fingerprint(from)) throw new Error(`Source changed while copying: ${rel}`);
		}
		// Git's untracked listing omits FIFOs and sockets. Inspect the tree, then subtract its index.
		for (const rel of readdirSync(root).sort()) visit(rel, false);
		// Report tracked submodules even when Git discovery correctly omits them from extras.
		if (copying) for (const rel of gitlinks) skip(rel);
	}
	walk(source, sourceIndex);
	// ponytail: walks the whole untracked primary tree; prune by pattern prefix if WW_TRACE shows it slow
	if (source !== primary) walk(primary, primaryIndex);
}
