import {
	constants,
	copyFileSync,
	lstatSync,
	mkdirSync,
	readdirSync,
	readlinkSync,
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
export function copyExtras(source: string, dest: string, config: EffectiveConfig, ledger: Ledger): void {
	const sourceIndex = indexEntries(source);
	const targetIndex = indexEntries(dest);
	const tracked = new Set(sourceIndex.map(e => e.path));
	const gitlinks = [...sourceIndex, ...targetIndex].filter(e => e.mode === "160000").map(e => e.path);
	const targets = new Set(targetIndex.map(e => e.path));
	const skipped = new Set<string>();
	// Git's untracked listing omits FIFOs and sockets. Inspect the tree, then subtract its index.
	const candidates = readdirSync(source);
	function skip(path: string) {
		if (!skipped.has(path)) {
			skipped.add(path);
			console.error(`Skipped nested Git path: ${path}`);
		}
	}
	function ensureDirectory(path: string): void {
		if (path === dest) return;
		ensureDirectory(dirname(path));
		try {
			if (!lstatSync(path).isDirectory()) throw new Error(`Destination path is not a directory: ${path}`);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
			mkdirSync(path);
			ledger.set(path, fingerprint(path));
		}
	}
	function copy(rel: string): void {
		if (!rel || rel.split("/").includes("..") || rel.startsWith("/")) throw new Error(`Unsafe extra path: ${rel}`);
		if (rel.split("/").includes(".git")) return;
		if (gitlinks.some(p => rel === p || rel.startsWith(`${p}/`))) {
			skip(rel);
			return;
		}
		const from = join(source, rel),
			to = join(dest, rel);
		if (resolve(from) === resolve(dest) || resolve(from).startsWith(`${resolve(dest)}/`)) return;
		const stat = lstatSync(from);
		if (excluded(rel, stat.isDirectory(), config.exclude)) return;
		if (tracked.has(rel)) return;
		if (stat.isDirectory()) {
			const names = readdirSync(from);
			if (
				names.includes(".git") ||
				(names.includes("HEAD") && names.includes("objects") && names.includes("refs"))
			) {
				skip(rel);
				return;
			}
			if (names.length === 0 && !sourceIndex.some(e => e.path.startsWith(`${rel}/`))) ensureDirectory(to);
			for (const name of names) copy(`${rel}/${name}`);
			return;
		}
		if (targets.has(rel) || targetIndex.some(e => e.path.startsWith(`${rel}/`)))
			throw new Error(`Extra conflicts with tracked path: ${rel}`);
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
	for (const rel of candidates.sort()) copy(rel);
	// Report tracked submodules even when Git discovery correctly omits them from extras.
	for (const rel of gitlinks) skip(rel);
}
