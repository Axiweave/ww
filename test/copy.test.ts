import { afterEach, beforeEach, expect, test } from "bun:test";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	readlinkSync,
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
import { createWorktree } from "../src/worktree";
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
	config = { worktreePath: join(lab, "trees/{{ branch | sanitize }}"), cow: true, exclude: [], cowSource: "default" };
});
afterEach(() => rmSync(lab, { recursive: true, force: true }));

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
