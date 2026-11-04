import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import {
	chmodSync,
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	readlinkSync,
	realpathSync,
	rmSync,
	statSync,
	symlinkSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { cleanOwned, snapshot } from "../src/copy";
import type { Ledger } from "../src/copy";
import { discover, git, gitResult } from "../src/git";
import { createWorktree, removeWorktree } from "../src/worktree";
import type { EffectiveConfig } from "../src/config";

let lab: string, repo: string, config: EffectiveConfig;
beforeEach(() => {
	lab = mkdtempSync(join(tmpdir(), "ww-copy-"));
	repo = join(lab, "repo");
	mkdirSync(repo);
	git(repo, ["init", "-b", "main"]);
	git(repo, ["config", "user.name", "WW Test"]);
	git(repo, ["config", "user.email", "ww@example.invalid"]);
	writeFileSync(join(repo, "tracked"), "committed");
	writeFileSync(join(repo, ".gitignore"), "node_modules/\n");
	git(repo, ["add", "."]);
	git(repo, ["-c", "commit.gpgsign=false", "commit", "-m", "fixture"]);
	config = {
		worktreePath: join(lab, "trees/{{ branch | sanitize }}"),
		cow: true,
		exclude: [],
		symlink: [],
		cowSource: "default",
	};
});
afterEach(() => rmSync(lab, { recursive: true, force: true }));

/** Runs fn and returns what it wrote through console.error. */
function stderr(fn: () => void): string {
	const lines: string[] = [];
	const spy = spyOn(console, "error").mockImplementation((...args: unknown[]) => {
		lines.push(args.join(" "));
	});
	try {
		fn();
	} finally {
		spy.mockRestore();
	}
	return lines.join("\n");
}
function commit(cwd: string, paths: string[]) {
	git(cwd, ["add", "--", ...paths]);
	git(cwd, ["-c", "commit.gpgsign=false", "commit", "-m", "fixture"]);
}

test("strict clones preserve content, mode, links, and independent edits in both directions", () => {
	mkdirSync(join(repo, "node_modules"));
	writeFileSync(join(repo, "node_modules/tool"), "dependency");
	chmodSync(join(repo, "node_modules/tool"), 0o755);
	writeFileSync(join(repo, "scratch"), "scratch");
	writeFileSync(join(repo, "tracked"), "source edit");
	const external = join(lab, "external");
	writeFileSync(external, "external");
	symlinkSync(external, join(repo, "external-link"));
	const dest = createWorktree(discover(repo), "new", undefined, config);
	expect(readFileSync(join(dest, "tracked"), "utf8")).toBe("committed");
	expect(readFileSync(join(repo, "tracked"), "utf8")).toBe("source edit");
	expect(statSync(join(dest, "node_modules/tool")).mode & 0o777).toBe(0o755);
	expect(readlinkSync(join(dest, "external-link"))).toBe(external);
	writeFileSync(join(dest, "node_modules/tool"), "destination");
	expect(readFileSync(join(repo, "node_modules/tool"), "utf8")).toBe("dependency");
	writeFileSync(join(repo, "scratch"), "changed source");
	expect(readFileSync(join(dest, "scratch"), "utf8")).toBe("scratch");
	unlinkSync(join(repo, "scratch"));
	expect(readFileSync(join(dest, "scratch"), "utf8")).toBe("scratch");
	unlinkSync(join(dest, "node_modules/tool"));
	expect(readFileSync(join(repo, "node_modules/tool"), "utf8")).toBe("dependency");
});

test("target tracked conflicts roll back only the new branch and destination", () => {
	git(repo, ["switch", "-c", "release"]);
	writeFileSync(join(repo, "conflict"), "target");
	git(repo, ["add", "."]);
	git(repo, ["-c", "commit.gpgsign=false", "commit", "-m", "target"]);
	git(repo, ["switch", "main"]);
	writeFileSync(join(repo, "conflict"), "source extra");
	const tip = git(repo, ["rev-parse", "release"]);
	expect(() => createWorktree(discover(repo), "failed", "release", config)).toThrow("conflicts");
	expect(existsSync(join(lab, "trees/failed"))).toBe(false);
	expect(gitResult(repo, ["show-ref", "--verify", "refs/heads/failed"]).status).not.toBe(0);
	expect(readFileSync(join(repo, "conflict"), "utf8")).toBe("source extra");
	expect(git(repo, ["rev-parse", "release"])).toBe(tip);
});

test("partial copy failure cleans owned files and retains an existing branch", () => {
	writeFileSync(join(repo, "a-first"), "copied first");
	expect(spawnSync("mkfifo", [join(repo, "z-fifo")]).status).toBe(0);
	git(repo, ["branch", "existing"]);
	const tip = git(repo, ["rev-parse", "existing"]);
	expect(() => createWorktree(discover(repo), "existing", undefined, { ...config, cow: false })).toThrow(
		"special file",
	);
	expect(existsSync(join(lab, "trees/existing"))).toBe(false);
	expect(git(repo, ["rev-parse", "existing"])).toBe(tip);
	expect(readFileSync(join(repo, "a-first"), "utf8")).toBe("copied first");
});

test("rollback preserves modified or newly introduced concurrent files", () => {
	const destination = join(lab, "owned");
	mkdirSync(destination);
	writeFileSync(join(destination, "file"), "owned");
	const ledger: Ledger = new Map();
	snapshot(destination, ledger);
	writeFileSync(join(destination, "file"), "user edit");
	expect(cleanOwned(destination, ledger)).toBe(false);
	expect(readFileSync(join(destination, "file"), "utf8")).toBe("user edit");
	ledger.clear();
	snapshot(destination, ledger);
	writeFileSync(join(destination, "new"), "user new");
	expect(cleanOwned(destination, ledger)).toBe(false);
	expect(readFileSync(join(destination, "file"), "utf8")).toBe("user edit");
});

test("nested repositories are skipped and exclusions apply only to extras", () => {
	mkdirSync(join(repo, "nested"));
	git(join(repo, "nested"), ["init"]);
	writeFileSync(join(repo, "nested/secret"), "nested");
	mkdirSync(join(repo, "build"));
	writeFileSync(join(repo, "build/output"), "excluded");
	writeFileSync(join(repo, "extra"), "kept");
	const dest = createWorktree(discover(repo), "regular", undefined, {
		...config,
		cow: false,
		exclude: ["build/", "tracked"],
	});
	expect(existsSync(join(dest, "nested"))).toBe(false);
	expect(existsSync(join(dest, "build"))).toBe(false);
	expect(readFileSync(join(dest, "tracked"), "utf8")).toBe("committed");
	expect(readFileSync(join(dest, "extra"), "utf8")).toBe("kept");
});

test("creation failure preserves unowned hook files and its recoverable branch", () => {
	const hook = join(repo, ".git/hooks/post-checkout");
	writeFileSync(hook, '#!/bin/sh\nprintf "user file" > concurrent\n');
	chmodSync(hook, 0o755);
	writeFileSync(join(repo, "a-first"), "copied first");
	expect(spawnSync("mkfifo", [join(repo, "z-fifo")]).status).toBe(0);
	expect(() => createWorktree(discover(repo), "preserved", undefined, { ...config, cow: false })).toThrow(
		"special file",
	);
	expect(readFileSync(join(lab, "trees/preserved/concurrent"), "utf8")).toBe("user file");
	expect(gitResult(repo, ["show-ref", "--verify", "refs/heads/preserved"]).status).toBe(0);
});

test("extras cannot traverse a target tracked symbolic link", () => {
	const outside = join(lab, "outside");
	mkdirSync(outside);
	git(repo, ["switch", "-c", "linked-target"]);
	symlinkSync(outside, join(repo, "collision"));
	git(repo, ["add", "."]);
	git(repo, ["-c", "commit.gpgsign=false", "commit", "-m", "tracked link"]);
	git(repo, ["switch", "main"]);
	mkdirSync(join(repo, "collision"));
	writeFileSync(join(repo, "collision/file"), "extra");
	expect(() => createWorktree(discover(repo), "blocked-link", "linked-target", config)).toThrow("not a directory");
	expect(existsSync(join(outside, "file"))).toBe(false);
	expect(existsSync(join(lab, "trees/blocked-link"))).toBe(false);
});

test("symlink patterns link primary entries by absolute path and never create ghost links", () => {
	// Links hold canonical paths. On macOS the temporary directory resolves through /private.
	const root = realpathSync(repo);
	mkdirSync(join(repo, ".omp"));
	writeFileSync(join(repo, ".omp/AGENTS.md"), "shared");
	symlinkSync(".omp/AGENTS.md", join(repo, "rel"));
	symlinkSync("missing", join(repo, "dangling"));
	writeFileSync(join(repo, "scratch"), "copied");
	let dest = "";
	const log = stderr(() => {
		dest = createWorktree(discover(repo), "linked", undefined, {
			...config,
			symlink: [".omp/AGENTS.md", "rel", "dangling", "gone"],
		});
	});
	expect(readlinkSync(join(dest, ".omp/AGENTS.md"))).toBe(join(root, ".omp/AGENTS.md"));
	writeFileSync(join(dest, ".omp/AGENTS.md"), " edit", { flag: "a" });
	expect(readFileSync(join(repo, ".omp/AGENTS.md"), "utf8")).toBe("shared edit");
	expect(readlinkSync(join(dest, "rel"))).toBe(join(root, ".omp/AGENTS.md"));
	expect(() => lstatSync(join(dest, "dangling"))).toThrow("ENOENT");
	expect(() => lstatSync(join(dest, "gone"))).toThrow("ENOENT");
	expect(lstatSync(join(dest, "scratch")).isFile()).toBe(true);
	expect(log).toContain("Linked: .omp/AGENTS.md");
	expect(log).toContain("Skipped dangling link: dangling");
	expect(log).not.toContain("gone");
});

test("creation from a linked worktree links the primary entry and never copies its own", () => {
	const root = realpathSync(repo);
	const symlinkConfig = { ...config, symlink: [".omp/AGENTS.md"] };
	mkdirSync(join(repo, ".omp"));
	writeFileSync(join(repo, ".omp/AGENTS.md"), "primary");
	mkdirSync(join(repo, "other"));
	git(join(repo, "other"), ["init"]);
	const side = join(lab, "side");
	git(repo, ["worktree", "add", "-b", "side", side]);
	mkdirSync(join(side, ".omp"));
	writeFileSync(join(side, ".omp/AGENTS.md"), "side copy");
	let dest = "";
	const log = stderr(() => {
		dest = createWorktree(discover(side), "from-side", undefined, symlinkConfig);
	});
	expect(readlinkSync(join(dest, ".omp/AGENTS.md"))).toBe(join(root, ".omp/AGENTS.md"));
	expect(log).not.toContain("other");
	removeWorktree(discover(repo), "side", true);
	expect(readFileSync(join(dest, ".omp/AGENTS.md"), "utf8")).toBe("primary");

	rmSync(join(repo, ".omp"), { recursive: true });
	const lone = join(lab, "lone");
	git(repo, ["worktree", "add", "-b", "lone", lone]);
	mkdirSync(join(lone, ".omp"));
	writeFileSync(join(lone, ".omp/AGENTS.md"), "only here");
	const missing = createWorktree(discover(lone), "missing-primary", undefined, symlinkConfig);
	expect(() => lstatSync(join(missing, ".omp"))).toThrow("ENOENT");
});

test("link rollback, link failures, and removal never change primary targets", () => {
	const target = join(repo, ".omp/AGENTS.md");
	const symlinkConfig = { ...config, cow: false, symlink: [".omp/AGENTS.md"] };
	mkdirSync(join(repo, ".omp"));
	writeFileSync(target, "primary");
	expect(spawnSync("mkfifo", [join(repo, "z-fifo")]).status).toBe(0);
	stderr(() =>
		expect(() => createWorktree(discover(repo), "rolled", undefined, symlinkConfig)).toThrow("special file"),
	);
	expect(existsSync(join(lab, "trees/rolled"))).toBe(false);
	expect(readFileSync(target, "utf8")).toBe("primary");
	rmSync(join(repo, "z-fifo"));

	const hook = join(repo, ".git/hooks/post-checkout");
	writeFileSync(hook, '#!/bin/sh\nmkdir -p .omp && printf "hook" > .omp/AGENTS.md\n');
	chmodSync(hook, 0o755);
	stderr(() =>
		expect(() => createWorktree(discover(repo), "hooked", undefined, symlinkConfig)).toThrow(
			"Cannot link .omp/AGENTS.md",
		),
	);
	expect(lstatSync(join(lab, "trees/hooked/.omp/AGENTS.md")).isFile()).toBe(true);
	expect(readFileSync(join(lab, "trees/hooked/.omp/AGENTS.md"), "utf8")).toBe("hook");
	expect(readFileSync(target, "utf8")).toBe("primary");
	rmSync(hook);

	let dest = "";
	stderr(() => {
		dest = createWorktree(discover(repo), "removable", undefined, symlinkConfig);
	});
	expect(() => removeWorktree(discover(repo), "removable", false)).toThrow(".omp/AGENTS.md");
	removeWorktree(discover(repo), "removable", true);
	expect(existsSync(dest)).toBe(false);
	expect(readFileSync(target, "utf8")).toBe("primary");
});

test("directory patterns link whole directories, including nested repositories, unless tracked paths need traversal", () => {
	const root = realpathSync(repo);
	mkdirSync(join(repo, "notes"));
	writeFileSync(join(repo, "notes/a"), "a");
	mkdirSync(join(repo, "docs"));
	writeFileSync(join(repo, "docs/tracked"), "tracked");
	commit(repo, ["docs/tracked"]);
	writeFileSync(join(repo, "docs/a"), "untracked");
	mkdirSync(join(repo, "vendor/lib"), { recursive: true });
	git(join(repo, "vendor/lib"), ["init"]);
	mkdirSync(join(repo, "docs/clone"));
	git(join(repo, "docs/clone"), ["init"]);
	mkdirSync(join(repo, "skip"));
	writeFileSync(join(repo, "skip/x"), "x");
	const dirConfig = { ...config, exclude: ["skip/"], symlink: ["notes/", "docs/", "vendor/", "skip/"] };
	let dest = "";
	const log = stderr(() => {
		dest = createWorktree(discover(repo), "dirs", undefined, dirConfig);
	});
	expect(readlinkSync(join(dest, "notes"))).toBe(join(root, "notes"));
	writeFileSync(join(repo, "notes/later"), "later");
	expect(readFileSync(join(dest, "notes/later"), "utf8")).toBe("later");
	expect(lstatSync(join(dest, "docs")).isDirectory()).toBe(true);
	expect(lstatSync(join(dest, "docs/a")).isFile()).toBe(true);
	expect(log.split("\n").filter(line => line === "Not linked, contains tracked paths: docs")).toHaveLength(1);
	// A linked directory shares the primary clones. Traversal still skips nested repositories.
	expect(readlinkSync(join(dest, "vendor"))).toBe(join(root, "vendor"));
	expect(existsSync(join(dest, "vendor/lib/.git"))).toBe(true);
	expect(log).toContain("Linked: vendor");
	expect(log).not.toContain("Skipped nested Git path: vendor");
	expect(log).toContain("Skipped nested Git path: docs/clone");
	expect(() => lstatSync(join(dest, "docs/clone"))).toThrow("ENOENT");
	expect(() => lstatSync(join(dest, "skip"))).toThrow("ENOENT");
	// In `dest`, `notes` is a link. The `notes/` pattern still matches it, because matching uses the primary entry.
	let chained = "";
	stderr(() => {
		chained = createWorktree(discover(dest), "chained", undefined, dirConfig);
	});
	expect(readlinkSync(join(chained, "notes"))).toBe(join(root, "notes"));
	removeWorktree(discover(repo), "chained", true);
	removeWorktree(discover(repo), "dirs", true);
	expect(existsSync(join(repo, "vendor/lib/.git"))).toBe(true);
});

test("linked worktrees on other commits get the primary directory decision", () => {
	const root = realpathSync(repo);
	const symlinkConfig = { ...config, symlink: ["notes/"] };
	mkdirSync(join(repo, "notes"));
	writeFileSync(join(repo, "notes/a"), "primary");
	const withNotes = join(lab, "with-notes");
	git(repo, ["worktree", "add", "-b", "with-notes", withNotes]);
	mkdirSync(join(withNotes, "notes"));
	writeFileSync(join(withNotes, "notes/x"), "x");
	commit(withNotes, ["notes/x"]);
	writeFileSync(join(withNotes, "notes/y"), "with-notes y");
	let caseA = "";
	stderr(() => {
		caseA = createWorktree(discover(withNotes), "case-a", "main", symlinkConfig);
	});
	expect(readlinkSync(join(caseA, "notes"))).toBe(join(root, "notes"));
	expect(existsSync(join(root, "notes/y"))).toBe(false);

	const plain = join(lab, "plain");
	git(repo, ["worktree", "add", "-b", "plain", plain]);
	mkdirSync(join(plain, "notes"));
	writeFileSync(join(plain, "notes/y"), "plain y");
	let caseB = "";
	const log = stderr(() => {
		caseB = createWorktree(discover(plain), "case-b", "with-notes", symlinkConfig);
	});
	expect(lstatSync(join(caseB, "notes")).isDirectory()).toBe(true);
	expect(readFileSync(join(caseB, "notes/y"), "utf8")).toBe("plain y");
	expect(readFileSync(join(caseB, "notes/x"), "utf8")).toBe("x");
	expect(log.split("\n").filter(line => line === "Not linked, contains tracked paths: notes")).toHaveLength(1);
});
