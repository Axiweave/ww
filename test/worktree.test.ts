import { afterEach, beforeEach, expect, test } from "bun:test";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { discover, git, gitResult } from "../src/git";
import { removeWorktree, selectWorktree } from "../src/worktree";

const cli = resolve(import.meta.dir, "../src/cli.ts");
let lab: string, repo: string;
function ww(args: string[], cwd = repo) {
	return spawnSync(process.execPath, [cli, ...args], {
		cwd,
		env: { ...process.env, HOME: join(lab, "home"), XDG_CONFIG_HOME: join(lab, "config") },
		encoding: "utf8",
	});
}
async function initializeInteractively(answers: string[], cwd = repo, args = ["config", "init"]) {
	let output = "",
		pending = "";
	const child = Bun.spawn([process.execPath, cli, ...args], {
		cwd,
		env: { ...process.env, HOME: join(lab, "home"), XDG_CONFIG_HOME: join(lab, "config") },
		timeout: 3000,
		terminal: {
			cols: 120,
			data(terminal, data) {
				const text = Buffer.from(data).toString();
				output += text;
				pending += text;
				if (pending.includes("]: ") && answers.length) {
					pending = "";
					terminal.write(answers.shift()!);
				}
			},
		},
	});
	try {
		return { status: await child.exited, output };
	} finally {
		child.terminal?.close();
	}
}
beforeEach(() => {
	lab = mkdtempSync(join(tmpdir(), "ww-lifecycle-"));
	repo = join(lab, "repo");
	mkdirSync(repo);
	mkdirSync(join(lab, "home"));
	git(repo, ["init", "-b", "main"]);
	git(repo, ["config", "user.name", "WW Test"]);
	git(repo, ["config", "user.email", "ww@example.invalid"]);
	writeFileSync(join(repo, "tracked"), "original");
	writeFileSync(join(repo, ".gitignore"), "ignored/\n");
	git(repo, ["add", "."]);
	git(repo, ["-c", "commit.gpgsign=false", "commit", "-m", "fixture"]);
});
afterEach(() => rmSync(lab, { recursive: true, force: true }));

test("external Git worktrees appear in list and path output is exact", () => {
	const linked = join(lab, "linked");
	git(repo, ["worktree", "add", "-b", "review", linked]);
	git(repo, ["worktree", "add", "--detach", join(lab, "detached")]);
	const path = ww(["path", "review"]);
	expect(path.status).toBe(0);
	expect(path.stdout).toBe(`${realpathSync(linked)}\n`);
	expect(path.stderr).toBe("");
	const listing = ww(["list"]);
	expect(listing.status).toBe(0);
	expect(listing.stdout).toContain("(detached)");
	expect(listing.stdout).toContain("review");
	expect(listing.stdout).toContain("*");
	removeWorktree(discover(repo), "review", false);
	expect(existsSync(linked)).toBe(false);
	expect(gitResult(repo, ["show-ref", "--verify", "refs/heads/review"]).status).toBe(0);
});

test("ignored contents require explicit force but protected targets always refuse", () => {
	const linked = join(lab, "linked");
	git(repo, ["worktree", "add", "-b", "review", linked]);
	mkdirSync(join(linked, "ignored"));
	writeFileSync(join(linked, "ignored/dependency"), "keep");
	expect(ww(["remove", "review"]).status).toBe(1);
	expect(readFileSync(join(linked, "ignored/dependency"), "utf8")).toBe("keep");
	expect(ww(["remove", "review", "--force"], linked).status).toBe(1);
	expect(ww(["remove", "main", "--force"]).status).toBe(1);
	git(repo, ["worktree", "lock", linked]);
	expect(ww(["remove", "review", "--force"]).status).toBe(1);
	git(repo, ["worktree", "unlock", linked]);
	expect(ww(["remove", "review", "--force"]).status).toBe(0);
	expect(existsSync(repo)).toBe(true);
	expect(gitResult(repo, ["show-ref", "--verify", "refs/heads/review"]).status).toBe(0);
});

test("duplicate branch registrations never select the first match", () => {
	git(repo, ["worktree", "add", "-b", "review", join(lab, "first")]);
	git(repo, ["worktree", "add", "--force", join(lab, "second"), "review"]);
	expect(() => selectWorktree(discover(repo), "review")).toThrow("Ambiguous");
	expect(ww(["remove", "review", "--force"]).status).toBe(1);
	expect(existsSync(join(lab, "first"))).toBe(true);
	expect(existsSync(join(lab, "second"))).toBe(true);
});

test("global opt-out works outside Git and linked creation keeps primary repository identity", () => {
	expect(ww(["config", "set", "--global", "cow", "false"], lab).status).toBe(0);
	const linked = join(lab, "different-name");
	git(repo, ["worktree", "add", "-b", "review", linked]);
	writeFileSync(join(linked, "extra"), "linked source");
	const created = ww(["create", "feature/auth"], linked);
	expect(created.status).toBe(0);
	expect(created.stderr).toContain("disabled");
	const dest = created.stdout.trim();
	expect(dest).toEndWith("/home/wt/repo/feature-auth");
	expect(readFileSync(join(dest, "extra"), "utf8")).toBe("linked source");
	writeFileSync(join(dest, "extra"), "independent");
	expect(readFileSync(join(linked, "extra"), "utf8")).toBe("linked source");
});

test("branch selection, detached sources, and collision refusals preserve history", () => {
	git(repo, ["branch", "existing"]);
	expect(ww(["create", "existing", "--from", "main"]).status).toBe(1);
	const existing = ww(["create", "existing"]);
	expect(existing.status).toBe(0);
	expect(ww(["create", "existing"]).status).toBe(1);
	git(repo, ["switch", "--detach"]);
	const detached = ww(["create", "from-detached"]);
	expect(detached.status).toBe(0);
	expect(git(detached.stdout.trim(), ["rev-parse", "HEAD"])).toBe(git(repo, ["rev-parse", "HEAD"]));
	const homeTrees = join(lab, "home/wt/repo");
	symlinkSync(join(lab, "missing"), join(homeTrees, "dangling"));
	expect(ww(["create", "dangling"]).status).toBe(1);
	expect(gitResult(repo, ["show-ref", "--verify", "refs/heads/dangling"]).status).not.toBe(0);
});

test("invalid CLI usage exits 2 before repository access", () => {
	for (const args of [
		["create"],
		["create", "x", "--from", "main", "--from", "main"],
		["list", "extra"],
		["wat"],
		["remove", "x", "--unknown"],
		["config", "set", "cow", "false"],
		["config", "init"],
		["config", "init", "--global", "--project"],
		["config", "set", "--global", "--project", "cow", "false"],
	])
		expect(ww(args, lab).status).toBe(2);
	expect(ww(["create", "--", "-unsafe"]).status).toBe(1);
});

test("destination containment and symlink aliases fail before branch or directory creation", () => {
	const alias = join(lab, "alias");
	symlinkSync(repo, alias);
	const before = git(repo, ["worktree", "list", "--porcelain"]);
	for (const template of ["nested/{{ branch }}", `${alias}/nested/{{ branch }}`, repo, lab]) {
		writeFileSync(join(repo, "ww.toml"), `worktree-path = ${JSON.stringify(template)}\n`);
		const result = ww(["create", "contained"]);
		expect(result.status).toBe(1);
		expect(result.stderr).toContain("aliases");
		expect(gitResult(repo, ["show-ref", "--verify", "refs/heads/contained"]).status).not.toBe(0);
		expect(existsSync(join(repo, "nested"))).toBe(false);
		expect(git(repo, ["worktree", "list", "--porcelain"])).toBe(before);
	}
	writeFileSync(join(repo, "ww.toml"), 'worktree-path = "../siblings/{{ branch }}"\n');
	const sibling = ww(["create", "sibling"]);
	expect(sibling.status).toBe(0);
	expect(sibling.stdout.trim()).toBe(realpathSync(join(lab, "siblings/sibling")));
});

test("Git-omitted special entries still prevent unforced removal", () => {
	const linked = join(lab, "special");
	git(repo, ["worktree", "add", "-b", "special", linked]);
	expect(spawnSync("mkfifo", [join(linked, "pipe")]).status).toBe(0);
	const refusal = ww(["remove", "special"]);
	expect(refusal.status).toBe(1);
	expect(refusal.stderr).toContain("pipe");
	expect(existsSync(join(linked, "pipe"))).toBe(true);
});

test("config init supports global setup outside Git and project setup at the invoking linked root", () => {
	const global = ww(["config", "init", "--global"], lab);
	expect(global.status).toBe(0);
	expect(global.stdout).toBe("");
	expect(existsSync(join(lab, "config/ww/ww.toml"))).toBe(true);
	expect(ww(["config", "init", "--project"], lab).status).toBe(1);
	expect(existsSync(join(lab, "ww.toml"))).toBe(false);
	const linked = join(lab, "linked");
	git(repo, ["worktree", "add", "-b", "review", linked]);
	const nested = join(linked, "subdir");
	mkdirSync(nested);
	const project = ww(["config", "init", "--project"], nested);
	expect(project.status).toBe(0);
	expect(project.stdout).toBe("");
	expect(existsSync(join(linked, "ww.toml"))).toBe(true);
	expect(existsSync(join(nested, "ww.toml"))).toBe(false);
	expect(existsSync(join(repo, "ww.toml"))).toBe(false);
	writeFileSync(join(linked, "extra"), "copy me");
	const creation = ww(["create", "initialized"], nested);
	expect(creation.status).toBe(0);
	expect(creation.stdout.trim()).toEndWith("/home/wt/repo/initialized");
	expect(creation.stderr).toContain("strict copy-on-write");
	expect(readFileSync(join(creation.stdout.trim(), "extra"), "utf8")).toBe("copy me");
});

test("interactive init defaults to global when absent and project when global exists", async () => {
	const first = await initializeInteractively(["\r"], lab);
	expect(first.status).toBe(0);
	const globalFile = join(lab, "config/ww/ww.toml");
	const original = readFileSync(globalFile, "utf8");
	expect(existsSync(join(repo, "ww.toml"))).toBe(false);
	const second = await initializeInteractively(["\r"]);
	expect(second.status).toBe(0);
	expect(existsSync(join(repo, "ww.toml"))).toBe(true);
	expect(readFileSync(globalFile, "utf8")).toBe(original);
});

test("interactive init permits a project choice and retries invalid answers without choosing silently", async () => {
	const result = await initializeInteractively(["invalid\r", "project\r"]);
	expect(result.status).toBe(0);
	expect(existsSync(join(repo, "ww.toml"))).toBe(true);
	expect(existsSync(join(lab, "config/ww/ww.toml"))).toBe(false);
});

test("canceling an interactive initializer never creates configuration", async () => {
	for (const cancellation of ["\x03", "\x04"]) {
		const result = await initializeInteractively([cancellation]);
		expect(result.status).toBe(1);
		expect(result.output).toContain("canceled");
		expect(existsSync(join(repo, "ww.toml"))).toBe(false);
		expect(existsSync(join(lab, "config/ww/ww.toml"))).toBe(false);
	}
});

test("false scope flags and mixed scopes never prompt or create configuration", async () => {
	for (const flags of [
		["--global=false"],
		["--project=false"],
		["--global=false", "--project"],
		["--global", "--project=false"],
	]) {
		const result = await initializeInteractively([], repo, ["config", "init", ...flags]);
		expect(result.status).toBe(2);
		expect(existsSync(join(repo, "ww.toml"))).toBe(false);
		expect(existsSync(join(lab, "config/ww/ww.toml"))).toBe(false);
	}
});

test("agent help works outside Git and cannot combine with mutation commands", () => {
	const globalConfig = join(lab, "config/ww/ww.toml");
	mkdirSync(join(lab, "config/ww"), { recursive: true });
	writeFileSync(globalConfig, "invalid TOML = [");
	const help = ww(["--help-agent"], lab);
	expect(help.status).toBe(0);
	expect(help.stderr).toBe("");
	expect(help.stdout).toContain("ww create");
	expect(help.stdout).toContain("--force");
	expect(help.stdout).toContain("Exit 2: invalid usage");
	expect(ww(["--help"], lab).stdout).toContain("--help-agent");
	for (const args of [
		["--help-agent", "create"],
		["--help-agent", "config", "init", "--project"],
		["--help-agent", "--help-agent"],
		["--help-agent", "--version"],
	]) {
		const result = ww(args, lab);
		expect(result.status).toBe(2);
		expect(result.stdout).toBe("");
	}
	expect(readFileSync(globalConfig, "utf8")).toBe("invalid TOML = [");
	expect(existsSync(join(lab, "ww.toml"))).toBe(false);
});
