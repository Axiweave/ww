import { existsSync, lstatSync, mkdirSync, readdirSync, realpathSync, rmdirSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { canonical, discover, git, gitResult, indexEntries, timed } from "./git";
import type { Repository, Worktree } from "./git";
import { resolveDestination } from "./config";
import type { EffectiveConfig } from "./config";
import { cleanOwned, copyExtras, fingerprint } from "./copy";
import type { Ledger } from "./copy";

export function selectWorktree(repo: Repository, branch: string): Worktree {
	const matches = repo.worktrees.filter(w => w.branch === branch);
	if (matches.length !== 1)
		throw new Error(
			matches.length ? `Ambiguous worktree branch: ${branch}` : `No registered worktree for branch: ${branch}`,
		);
	return matches[0];
}
export function createWorktree(
	repo: Repository,
	branch: string,
	from: string | undefined,
	config: EffectiveConfig,
): string {
	if (!repo.head) throw new Error("Cannot create a worktree from an unborn repository. Commit first.");
	if (
		branch.startsWith("-") ||
		gitResult(repo.source, ["check-ref-format", "--branch", branch]).status !== 0 ||
		branch.startsWith("@{")
	)
		throw new Error(`Invalid branch name: ${branch}`);
	if (repo.worktrees.some(w => w.branch === branch)) throw new Error(`Branch is already checked out: ${branch}`);
	const branchRef = `refs/heads/${branch}`;
	const existed = gitResult(repo.source, ["show-ref", "--verify", "--quiet", branchRef]).status === 0;
	if (existed && from !== undefined) throw new Error("--from cannot be used with an existing branch.");
	const commit = git(repo.source, [
		"rev-parse",
		"--verify",
		"--end-of-options",
		`${existed ? branchRef : (from ?? repo.head)}^{commit}`,
	]).trim();
	const requested = resolveDestination(config, repo.root, branch);
	let parent = dirname(requested);
	const missing: string[] = [];
	while (!existsSync(parent)) {
		missing.push(parent);
		const next = dirname(parent);
		if (next === parent) throw new Error(`Cannot resolve destination parent: ${requested}`);
		parent = next;
	}
	const dest = resolve(realpathSync(parent), ...missing.reverse().map(p => basename(p)), basename(requested));
	if (
		repo.worktrees.some(w => {
			const root = canonical(w.path);
			return root === dest || root.startsWith(`${dest}${sep}`) || dest.startsWith(`${root}${sep}`);
		}) ||
		dest === repo.commonDir ||
		dest.startsWith(`${repo.commonDir}${sep}`)
	)
		throw new Error(`Destination aliases a worktree or Git metadata: ${dest}`);
	try {
		lstatSync(dest);
		throw new Error(`Destination already exists: ${dest}`);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
	}
	const parentLedger: Ledger = new Map();
	for (const path of missing) {
		mkdirSync(path);
		parentLedger.set(path, fingerprint(path));
	}
	mkdirSync(dest);
	const ledger: Ledger = new Map([[dest, fingerprint(dest)]]);
	let registered = false;
	let branchCreated = false;
	try {
		// Claim a new ref with Git's atomic expected-absent update before worktree add.
		if (!existed) {
			git(repo.source, ["update-ref", branchRef, commit, ""]);
			branchCreated = true;
		}
		git(repo.source, ["-c", "submodule.recurse=false", "worktree", "add", "--", dest, branch]);
		registered = true;
		if (
			git(dest, ["rev-parse", "HEAD"]).trim() !== commit ||
			git(dest, ["status", "--porcelain", "--untracked-files=no"]).length
		)
			throw new Error("Checkout changed concurrently. Destination is preserved for inspection.");
		// Only Git's checkout paths are ours. Never adopt untracked files created by hooks or other actors.
		timed("record checkout ledger", () => {
			for (const rel of [".git", ...indexEntries(dest).map(entry => entry.path)]) {
				// Stop at the first recorded ancestor: its own ancestors are recorded already.
				for (let path = join(dest, rel); path !== dest && !ledger.has(path); path = dirname(path)) {
					try {
						ledger.set(path, fingerprint(path));
					} catch (error) {
						if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
					}
				}
			}
		});
		if (git(repo.source, ["status", "--porcelain", "--untracked-files=no", "--ignore-submodules=none"]).length)
			console.error("Tracked source changes remain in the source and were not copied.");
		console.error(
			config.cow ? "Copy mode: strict copy-on-write." : "Copy mode: regular copies; copy-on-write is disabled.",
		);
		timed("copy extras", () => copyExtras(repo.source, repo.root, dest, config, ledger));
		return dest;
	} catch (error) {
		let cleaned = false;
		try {
			if (registered) {
				const latest = discover(repo.source).worktrees.find(w => canonical(w.path) === dest);
				if (latest && !latest.locked && latest.branch === branch && latest.head === commit) {
					// Delete owned files first. Git removes only the now-missing registration.
					cleaned = cleanOwned(dest, ledger);
					if (cleaned) git(repo.source, ["worktree", "remove", "--", dest]);
				}
			} else cleaned = cleanOwned(dest, ledger);
		} catch (cleanup) {
			console.error(`Rollback could not finish: ${String(cleanup)}`);
			cleaned = false;
		}
		if (cleaned && branchCreated) {
			const inUse = discover(repo.source).worktrees.some(w => w.branch === branch);
			if (!inUse) {
				const deletion = gitResult(repo.source, ["update-ref", "-d", branchRef, commit]);
				if (deletion.status !== 0) console.error(`Preserved changed branch ${branch}: ${deletion.stderr.trim()}`);
			}
		}
		if (!cleaned)
			console.error(
				`Rollback incomplete. Preserved destination ${dest}; branch ${branch} was retained. Inspect it with git worktree list and git status before any manual removal.`,
			);
		for (const [path, identity] of [...parentLedger].reverse()) {
			try {
				if (fingerprint(path) === identity) rmdirSync(path);
			} catch {
				/* Keep nonempty or changed parents. */
			}
		}
		if (config.cow) {
			console.error("To disable strict cloning, run: ww config set --global cow false");
			console.error(
				"Regular copies use additional disk space. Retry creation after resolving the original error; this does not fix permissions or disk exhaustion.",
			);
			if (config.projectPath && config.cowSource === config.projectPath)
				console.error(`Project cow=true in ${config.projectPath} overrides the global setting. Change it too.`);
		}
		throw error;
	}
}
export function removeWorktree(repo: Repository, branch: string, force: boolean): void {
	function checked(): Worktree {
		const target = selectWorktree(discover(repo.source), branch);
		if (target.primary || target.current || target.locked || target.prunable || !existsSync(target.path))
			throw new Error(`Cannot remove protected, missing, current, primary, or locked worktree: ${target.path}`);
		if (!force) {
			const status = git(target.path, [
				"status",
				"--porcelain=v1",
				"--untracked-files=all",
				"--ignored",
				"--ignore-submodules=none",
			]);
			const entries = indexEntries(target.path);
			const tracked = new Set(entries.map(entry => entry.path));
			function extra(path: string, rel = ""): string | undefined {
				for (const entry of readdirSync(path, { withFileTypes: true })) {
					if (!rel && entry.name === ".git") continue;
					const child = rel ? `${rel}/${entry.name}` : entry.name;
					if (entry.isDirectory()) {
						const found = extra(join(path, entry.name), child);
						if (found) return found;
					} else if (!tracked.has(child)) return child;
				}
			}
			const unknown = extra(target.path);
			const initialized = entries
				.filter(e => e.mode === "160000")
				.some(e => {
					const path = join(target.path, e.path);
					return existsSync(path) && readdirSync(path).length > 0;
				});
			if (status || initialized || unknown)
				throw new Error(
					`Worktree contains local tracked changes, untracked/ignored files, or initialized submodule contents: ${target.path}\n${status.trim()}${unknown ? `\nUntracked filesystem entry: ${unknown}` : ""}\nUse --force only to authorize their deletion.`,
				);
		}
		return target;
	}
	const initial = checked();
	const target = checked();
	if (canonical(target.path) !== canonical(initial.path))
		throw new Error("Worktree registration changed during removal.");
	git(repo.source, ["worktree", "remove", ...(force ? ["--force"] : []), "--", target.path]);
}
