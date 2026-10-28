import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { resolve } from "node:path";

export type Worktree = {
	path: string;
	head: string;
	branch?: string;
	locked?: string;
	prunable?: string;
	bare: boolean;
	current: boolean;
	primary: boolean;
};
export type Repository = { root: string; source: string; commonDir: string; head: string; worktrees: Worktree[] };

const tracing = !!process.env.WW_TRACE;
/** Runs fn; with WW_TRACE set, logs its wall time to stderr. */
export function timed<T>(label: string, fn: () => T): T {
	if (!tracing) return fn();
	const start = performance.now();
	try {
		return fn();
	} finally {
		console.error(`[ww] ${(performance.now() - start).toFixed(0).padStart(7)}ms ${label}`);
	}
}
export function gitResult(cwd: string, args: string[]) {
	const env = { ...process.env, GIT_TERMINAL_PROMPT: "0" };
	for (const key of [
		"GIT_DIR",
		"GIT_COMMON_DIR",
		"GIT_WORK_TREE",
		"GIT_INDEX_FILE",
		"GIT_OBJECT_DIRECTORY",
		"GIT_ALTERNATE_OBJECT_DIRECTORIES",
		"GIT_PREFIX",
	])
		delete env[key as keyof typeof env];
	const result = timed(`git ${args.join(" ")}`, () =>
		spawnSync("git", args, { cwd, env, encoding: "utf8", maxBuffer: 128 * 1024 * 1024 }),
	);
	if (result.error) throw result.error;
	return { status: result.status ?? 1, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}
export function git(cwd: string, args: string[]): string {
	const result = gitResult(cwd, args);
	if (result.status !== 0) throw new Error(`git ${args[0]} failed: ${(result.stderr || result.stdout).trim()}`);
	return result.stdout;
}
export function canonical(path: string): string {
	try {
		return realpathSync(path);
	} catch {
		return resolve(path);
	}
}
export function discover(cwd = process.cwd()): Repository {
	if (git(cwd, ["rev-parse", "--is-bare-repository"]).trim() === "true")
		throw new Error("Run ww inside a non-bare worktree.");
	const source = canonical(git(cwd, ["rev-parse", "--show-toplevel"]).trim());
	const commonDir = canonical(git(source, ["rev-parse", "--path-format=absolute", "--git-common-dir"]).trim());
	const worktrees: Worktree[] = [];
	let current: Worktree | undefined;
	for (const field of git(source, ["worktree", "list", "--porcelain", "-z"]).split("\0")) {
		if (field.startsWith("worktree ")) {
			current = { path: field.slice(9), head: "", bare: false, current: false, primary: worktrees.length === 0 };
			current.current = canonical(current.path) === source;
			worktrees.push(current);
		} else if (current) {
			if (field.startsWith("HEAD ")) current.head = field.slice(5);
			else if (field.startsWith("branch refs/heads/")) current.branch = field.slice(18);
			else if (field === "bare") current.bare = true;
			else if (field === "locked" || field.startsWith("locked ")) current.locked = field.slice(7) || "locked";
			else if (field === "prunable" || field.startsWith("prunable "))
				current.prunable = field.slice(9) || "prunable";
		}
	}
	const primary = worktrees[0];
	if (!primary || primary.bare) throw new Error("Bare-repository worktrees are outside this prototype's scope.");
	const head = gitResult(source, ["rev-parse", "--verify", "HEAD"]);
	return {
		root: canonical(primary.path),
		source,
		commonDir,
		head: head.status === 0 ? head.stdout.trim() : "",
		worktrees,
	};
}
export function indexEntries(cwd: string): { path: string; mode: string }[] {
	return git(cwd, ["ls-files", "--stage", "-z"])
		.split("\0")
		.filter(Boolean)
		.map(record => {
			const tab = record.indexOf("\t");
			return { path: record.slice(tab + 1), mode: record.slice(0, 6) };
		});
}
