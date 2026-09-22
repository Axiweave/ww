import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { git } from "../src/git";

const cli = resolve(import.meta.dir, "../src/cli.ts");

test("completion stays available outside Git and malformed requests stay quiet", () => {
	const cwd = mkdtempSync(join(tmpdir(), "ww-completion-"));
	try {
		const query = (args: string[]) =>
			spawnSync(process.execPath, [cli, "__complete", ...args], { cwd, encoding: "utf8" });
		const root = query(["0", "--", ""]);
		expect(root.status).toBe(0);
		expect(root.stderr).toBe("");
		expect(root.stdout.split("\n")).toContain("create");
		expect(root.stdout.split("\n")).toContain("completions");
		const invalid = query(["99", "--", "remove", ""]);
		expect(invalid.status).toBe(0);
		expect(invalid.stdout).toBe("");
		expect(invalid.stderr).toBe("");
		const remove = query(["1", "--", "remove", ""]);
		expect(remove.status).toBe(0);
		expect(remove.stderr).toBe("");
		expect(remove.stdout.split("\n")).toContain("--force");
	} finally {
		rmSync(cwd, { recursive: true, force: true });
	}
});

test("generation needs an explicit supported shell and no Git repository", () => {
	const cwd = mkdtempSync(join(tmpdir(), "ww-generation-"));
	try {
		for (const shell of ["bash", "zsh", "fish"]) {
			const result = spawnSync(process.execPath, [cli, "completions", shell], { cwd, encoding: "utf8" });
			expect(result.status).toBe(0);
			expect(result.stderr).toBe("");
		}
		for (const args of [[], ["powershell"], ["bash", "extra"], ["zsh", "--force"]]) {
			const result = spawnSync(process.execPath, [cli, "completions", ...args], { cwd, encoding: "utf8" });
			expect(result.status).toBe(2);
			expect(result.stdout).toBe("");
		}
	} finally {
		rmSync(cwd, { recursive: true, force: true });
	}
});

test("static context respects scalar values, later options, and the option terminator", () => {
	const cwd = mkdtempSync(join(tmpdir(), "ww-static-"));
	try {
		const cases: [string[], number, string[]][] = [
			[["--global", "config", "set", "cow", ""], 4, ["true", "false"]],
			[["--from", "main", "create", "topic", ""], 4, []],
			[["create", "topic", "--fr", "main"], 2, ["--from"]],
			[["create", "topic", "--f", "main"], 2, ["--from"]],
			[["--fr", "main", "create", "topic"], 0, ["--from"]],
			[["create", "topic", "--fr", "main", "--from", "other"], 2, []],
			[["create", "--", "topic", "--fr", "main"], 3, []],
			[["config", ""], 1, ["init", "set"]],
			[["config", "init", ""], 2, ["--global", "--project"]],
			[["config", "init", "", "--global"], 2, []],
			[["config", "set", ""], 2, ["--global", "cow"]],
			[["config", "set", "--global", "cow", ""], 4, ["true", "false"]],
			[["config", "set", "--project", ""], 3, []],
			[["create", "", "--from", "HEAD"], 1, []],
			[["create", "--from", "-"], 2, []],
			[["create", "--", ""], 2, []],
			[["remove", "target", ""], 2, ["--force"]],
			[["remove", "--force", ""], 2, []],
			[["list", ""], 1, []],
		];
		for (const [words, cursor, expected] of cases) {
			const result = spawnSync(process.execPath, [cli, "__complete", String(cursor), "--", ...words], {
				cwd,
				encoding: "utf8",
			});
			expect(result.status).toBe(0);
			expect(result.stderr).toBe("");
			expect(result.stdout.trim().split("\n").filter(Boolean).sort()).toEqual(expected.sort());
		}
	} finally {
		rmSync(cwd, { recursive: true, force: true });
	}
});

test("branch selectors stay literal while source refs disambiguate and refresh", () => {
	const lab = mkdtempSync(join(tmpdir(), "ww-selectors-"));
	const repo = join(lab, "repo"),
		linked = join(lab, "linked");
	mkdirSync(repo);
	try {
		git(repo, ["init", "-b", "main"]);
		git(repo, [
			"-c",
			"user.name=WW Test",
			"-c",
			"user.email=ww@example.invalid",
			"-c",
			"commit.gpgsign=false",
			"commit",
			"--allow-empty",
			"-m",
			"fixture",
		]);
		git(repo, ["branch", "shared"]);
		git(repo, ["tag", "shared"]);
		git(repo, ["config", "core.warnAmbiguousRefs", "false"]);
		const query = (words: string[], cwd = repo) => {
			const result = spawnSync(process.execPath, [cli, "__complete", String(words.length - 1), "--", ...words], {
				cwd,
				encoding: "utf8",
			});
			expect(result.status).toBe(0);
			expect(result.stderr).toBe("");
			return result.stdout.trim().split("\n").filter(Boolean).sort();
		};
		expect(query(["create", ""])).toEqual(["--from", "shared"]);
		const sources = query(["create", "--from", ""]);
		expect(sources).toContain("heads/shared");
		expect(sources).toContain("tags/shared");
		expect(sources).toContain("HEAD");
		expect(sources).not.toContain("shared");
		git(repo, ["worktree", "add", linked, "shared"]);
		expect(query(["create", ""])).not.toContain("shared");
		expect(query(["path", ""])).toContain("shared");
		expect(query(["remove", ""])).toContain("shared");
		expect(query(["remove", ""], linked)).not.toContain("shared");
		git(repo, ["worktree", "lock", linked]);
		expect(query(["remove", ""])).not.toContain("shared");
		expect(query(["path", ""])).toContain("shared");
		git(repo, ["worktree", "unlock", linked]);
		git(linked, ["branch", "-m", "renamed"]);
		expect(query(["path", ""])).toEqual(["main", "renamed"]);
		writeFileSync(join(repo, "ww.toml"), "invalid TOML = [");
		writeFileSync(join(linked, "untracked"), "preserve contents");
		const snapshot = () => [
			git(repo, ["show-ref"]),
			git(repo, ["worktree", "list", "--porcelain", "-z"]),
			readFileSync(join(repo, ".git", "index")).toString("base64"),
			readFileSync(join(repo, ".git", "config"), "utf8"),
			readFileSync(join(repo, "ww.toml"), "utf8"),
			readFileSync(join(linked, "untracked"), "utf8"),
		];
		const before = snapshot();
		for (const words of [
			["create", ""],
			["create", "--from", ""],
			["path", ""],
			["remove", ""],
			["config", "init", ""],
		])
			query(words);
		expect(snapshot()).toEqual(before);
	} finally {
		rmSync(lab, { recursive: true, force: true });
	}
});

for (const [shell, binary] of [
	["bash", "/opt/homebrew/bin/bash"],
	["zsh", "/bin/zsh"],
	["fish", "/opt/homebrew/bin/fish"],
]) {
	test.skipIf(!existsSync(binary))(
		`${shell} accepts literal quoted names and preserves native replacement boundaries`,
		async () => {
			const lab = mkdtempSync(join(tmpdir(), "ww-native-")),
				repo = join(lab, "repo"),
				bin = join(lab, "bin");
			mkdirSync(repo);
			mkdirSync(bin);
			try {
				symlinkSync(cli, join(bin, "ww"));
				symlinkSync(process.execPath, join(bin, "bun"));
				git(repo, ["init", "-b", "main"]);
				git(repo, [
					"-c",
					"user.name=WW Test",
					"-c",
					"user.email=ww@example.invalid",
					"-c",
					"commit.gpgsign=false",
					"-c",
					"core.hooksPath=/dev/null",
					"commit",
					"--allow-empty",
					"-m",
					"fixture",
				]);
				const literal = "feature/quo'te$(_probe_hit)";
				git(repo, ["worktree", "add", "-b", literal, join(lab, "literal")]);
				git(repo, ["worktree", "add", "-b", "feature/available", join(lab, "available")]);
				git(repo, ["branch", "topic=main"]);
				const generated = spawnSync(process.execPath, [cli, "completions", shell], { cwd: repo, encoding: "utf8" });
				expect(generated.status).toBe(0);
				writeFileSync(join(lab, "completion"), generated.stdout);
				const setup = shell === "zsh" ? join(lab, ".zshrc") : join(lab, "setup");
				const recorder =
					shell === "fish"
						? `function ww; printf '%s\\0' $argv >> "$HOME/record"; printf '\\n' >> "$HOME/record"; end\nfunction _probe_hit; printf executed > "$HOME/executed"; end\n`
						: `ww() { printf '%s\\0' "$@" >> "$HOME/record"; printf '\\n' >> "$HOME/record"; }\n_probe_hit() { printf executed > "$HOME/executed"; }\n`;
				writeFileSync(
					setup,
					(shell === "zsh" ? "autoload -Uz compinit; compinit -D -i\n" : "") +
						`source "$HOME/completion"\n` +
						recorder +
						(shell === "fish" ? `function fish_prompt; printf 'WW_%s> ' READY; end\n` : ""),
				);
				const args =
					shell === "bash"
						? ["--noprofile", "--rcfile", setup, "-i"]
						: shell === "zsh"
							? ["-d", "-i"]
							: ["--no-config", "--interactive", "-C", `source "${setup}"`];
				const middle = 'ww remove "feature/avable" --force';
				const second =
					shell === "fish"
						? "ww create new --from=topic=ma\t\n"
						: middle + "\u001b[D".repeat(middle.length - 'ww remove "feature/av'.length) + "\t\u0005\n";
				let output = "",
					queryTail = "",
					sent = false;
				const child = Bun.spawn([binary, ...args], {
					cwd: repo,
					env: {
						...process.env,
						HOME: lab,
						ZDOTDIR: lab,
						XDG_CONFIG_HOME: join(lab, "config"),
						HISTFILE: "/dev/null",
						PATH: `${bin}:${process.env.PATH}`,
						TERM: "xterm-256color",
						LC_ALL: "en_US.UTF-8",
						PS1: "WW_READY> ",
						PROMPT: "WW_READY> ",
					},
					timeout: 8000,
					killSignal: "SIGKILL",
					terminal: {
						cols: 120,
						rows: 30,
						data(terminal, data) {
							const text = Buffer.from(data).toString();
							output += text;
							queryTail += text;
							let consumed = 0;
							// Answer the terminal capability query before Fish starts its reader.
							for (const query of ["\u001b[c", "\u001b[0c"]) {
								let index = queryTail.indexOf(query);
								while (index >= 0) {
									terminal.write("\u001b[?1;2c");
									consumed = Math.max(consumed, index + query.length);
									index = queryTail.indexOf(query, index + query.length);
								}
							}
							queryTail = queryTail.slice(consumed).slice(-3);
							if (!sent && output.includes("WW_READY> ")) {
								sent = true;
								terminal.write(
									"ww path 'feature/quo\t\n" +
										second +
										"ww --global config set cow t\t\n" +
										"ww create topic --fr main" +
										"\u001b[D".repeat(5) +
										"\t\u0005\n" +
										"ww create topic --f main" +
										"\u001b[D".repeat(5) +
										"\t\u0005\nexit\n",
								);
							}
						},
					},
				});
				try {
					const status = await child.exited;
					if (status !== 0) throw new Error(`${shell} native completion failed (${status}): ${output}`);
					const records = readFileSync(join(lab, "record"), "utf8")
						.split("\n")
						.filter(Boolean)
						.map(row => row.split("\0").slice(0, -1));
					expect(records).toEqual([
						["path", literal],
						shell === "fish"
							? ["create", "new", "--from=topic=main"]
							: ["remove", "feature/available", "--force"],
						["--global", "config", "set", "cow", "true"],
						["create", "topic", "--from", "main"],
						["create", "topic", "--from", "main"],
					]);
					expect(existsSync(join(lab, "executed"))).toBe(false);
				} finally {
					child.terminal?.close();
				}
			} finally {
				rmSync(lab, { recursive: true, force: true });
			}
		},
		10000,
	);
}
