import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import {
	chmodSync,
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	readdirSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { excluded, globalConfigPath, initConfig, loadConfig, resolveDestination, setGlobalCow } from "../src/config";

let lab: string;
let oldXdg: string | undefined;
beforeEach(() => {
	lab = mkdtempSync(join(tmpdir(), "ww-config-"));
	oldXdg = process.env.XDG_CONFIG_HOME;
	process.env.XDG_CONFIG_HOME = join(lab, "config");
});
afterEach(() => {
	if (oldXdg === undefined) delete process.env.XDG_CONFIG_HOME;
	else process.env.XDG_CONFIG_HOME = oldXdg;
	rmSync(lab, { recursive: true, force: true });
});

test("project scalars override global values and exclusion arrays combine", () => {
	setGlobalCow(false);
	writeFileSync(
		globalConfigPath(),
		'cow = false\nworktree-path = "global/{{ branch }}"\n[copy]\nexclude = [".container-home/"]\n',
	);
	const repo = join(lab, "demo");
	mkdirSync(repo);
	writeFileSync(
		join(repo, "ww.toml"),
		'cow = true\nworktree-path = "custom/{{ repo }}/{{ branch | sanitize }}"\n[copy]\nexclude = ["build/", "**/.cache/"]\n',
	);
	const config = loadConfig(repo);
	expect(config.cow).toBe(true);
	expect(config.exclude).toEqual([".container-home/", "build/", "**/.cache/"]);
	expect(resolveDestination(config, repo, "feature/auth")).toBe(join(repo, "custom/demo/feature-auth"));
});

test("quoted global boolean edits preserve every unrelated byte and file mode", () => {
	setGlobalCow(true);
	const input =
		'# keep\n"cow" = true # note\ntext = "cow = true"\n[copy]\nexclude = ["build/"]\n[other]\ncow = true\n';
	writeFileSync(globalConfigPath(), input);
	chmodSync(globalConfigPath(), 0o640);
	setGlobalCow(false);
	expect(readFileSync(globalConfigPath(), "utf8")).toBe(input.replace('"cow" = true', '"cow" = false'));
	expect(statSync(globalConfigPath()).mode & 0o777).toBe(0o640);
	expect(loadConfig().cow).toBe(false);
});

test("absent top-level cow is inserted before tables without editing decoys", () => {
	setGlobalCow(true);
	const input = "# keep\n[other]\ncow = true\n";
	writeFileSync(globalConfigPath(), input);
	setGlobalCow(false);
	expect(readFileSync(globalConfigPath(), "utf8")).toBe(`cow = false\n${input}`);
});

test("setter preserves links and refuses dangling links and competing locks", () => {
	const target = join(lab, "target.toml");
	writeFileSync(target, "cow = true\n");
	mkdirSync(join(lab, "config/ww"), { recursive: true });
	symlinkSync(target, globalConfigPath());
	setGlobalCow(false);
	expect(lstatSync(globalConfigPath()).isSymbolicLink()).toBe(true);
	expect(readFileSync(target, "utf8")).toBe("cow = false\n");
	writeFileSync(`${target}.lock`, "");
	expect(() => setGlobalCow(true)).toThrow("busy");
	expect(readFileSync(target, "utf8")).toBe("cow = false\n");
	rmSync(target);
	expect(() => setGlobalCow(true)).toThrow("Dangling");
	expect(lstatSync(globalConfigPath()).isSymbolicLink()).toBe(true);
});

test("invalid existing TOML and wrong boolean types remain unchanged", () => {
	setGlobalCow(true);
	for (const input of ["cow = [", 'cow = "true"\n']) {
		writeFileSync(globalConfigPath(), input);
		expect(() => setGlobalCow(false)).toThrow();
		expect(readFileSync(globalConfigPath(), "utf8")).toBe(input);
		expect(existsSync(`${globalConfigPath()}.lock`)).toBe(false);
		expect(readdirSync(join(lab, "config/ww"))).toEqual(["ww.toml"]);
	}
});

test("root-relative directory exclusions prune only matching roots", () => {
	expect(excluded("build", true, ["build/"])).toBe(true);
	expect(excluded("lib/build", true, ["build/"])).toBe(false);
	expect(excluded("lib/build", true, ["**/build/"])).toBe(true);
	expect(excluded(".cache", true, ["**/.cache/"])).toBe(true);
	expect(excluded("build", false, ["build/"])).toBe(false);
	for (const pattern of ["../x", "/x", "!x", "[ab]", "x?", "{a,b}"])
		expect(() => excluded("x", false, [pattern])).toThrow();
});

test("invalid template, invalid type, and relative XDG fail before creation", () => {
	setGlobalCow(true);
	for (const input of ['worktree-path = "{{ unknown }}"', "cow = 42", "[copy]\nexclude = [42]"]) {
		writeFileSync(globalConfigPath(), input);
		expect(() => loadConfig()).toThrow();
	}
	process.env.XDG_CONFIG_HOME = "relative";
	expect(() => loadConfig()).toThrow("absolute");
});

test("a killed setter leaves the original config intact and refuses an unsafe retry", () => {
	setGlobalCow(true);
	const input = '# preserve\ncow = true\n[copy]\nexclude = ["build/"]\n';
	writeFileSync(globalConfigPath(), input);
	// Load the setter only after installing the child-only interruption at rename.
	const script = `
		import { mock } from "bun:test";
		import * as fs from "node:fs";
		mock.module("node:fs", () => ({ ...fs, renameSync() { process.kill(process.pid, "SIGKILL"); } }));
		const { setGlobalCow } = await import(${JSON.stringify(new URL("../src/config.ts", import.meta.url).href)});
		setGlobalCow(false);
	`;
	const child = spawnSync(process.execPath, ["--eval", script], { env: process.env, encoding: "utf8" });
	expect(child.signal).toBe("SIGKILL");
	expect(readFileSync(globalConfigPath(), "utf8")).toBe(input);
	expect(() => setGlobalCow(false)).toThrow("busy");
});

test("initialization never replaces existing configuration files or symbolic links", () => {
	const target = initConfig();
	const existing = "# user settings\ncow = false\n";
	writeFileSync(target, existing);
	expect(() => initConfig()).toThrow("already exists");
	expect(readFileSync(target, "utf8")).toBe(existing);
	rmSync(target);
	const linked = join(lab, "linked.toml");
	writeFileSync(linked, existing);
	symlinkSync(linked, target);
	expect(() => initConfig()).toThrow("already exists");
	expect(lstatSync(target).isSymbolicLink()).toBe(true);
	expect(readFileSync(linked, "utf8")).toBe(existing);
	rmSync(linked);
	expect(() => initConfig()).toThrow("already exists");
	expect(lstatSync(target).isSymbolicLink()).toBe(true);
	expect(existsSync(linked)).toBe(false);
	expect(readdirSync(join(lab, "config/ww"))).toEqual(["ww.toml"]);
});

test("symlink patterns combine like exclusions, warn nothing, and reject invalid values", () => {
	setGlobalCow(true);
	writeFileSync(globalConfigPath(), '[copy]\nsymlink = [".omp/AGENTS.md"]\n');
	const repo = join(lab, "demo");
	mkdirSync(repo);
	const project = join(repo, "ww.toml");
	writeFileSync(project, '[copy]\nsymlink = ["notes/"]\n');
	const warn = spyOn(console, "error");
	try {
		expect(loadConfig(repo).symlink).toEqual([".omp/AGENTS.md", "notes/"]);
		expect(warn).not.toHaveBeenCalled();
	} finally {
		warn.mockRestore();
	}
	writeFileSync(project, "[copy]\nsymlink = []\n");
	expect(loadConfig(repo).symlink).toEqual([".omp/AGENTS.md"]);
	writeFileSync(project, '[copy]\nsymlink = "notes/"\n');
	expect(() => loadConfig(repo)).toThrow("copy.symlink must be an array of strings");
	writeFileSync(project, '[copy]\nsymlink = ["../outside"]\n');
	expect(() => loadConfig(repo)).toThrow("Unsupported copy pattern: ../outside");
});
