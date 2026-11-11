#!/usr/bin/env bun
import { parseArgs } from "node:util";
import { lstatSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { globalConfigPath, initConfig, loadConfig, setGlobalCow } from "./config";
import { discover } from "./git";
import { createWorktree, removeWorktree, selectWorktree } from "./worktree";
import { version } from "../package.json";
import { commandOptions, complete, completionScript } from "./completion";

const help = `ww — local Git worktrees with independent extras

Usage:
  ww create <branch> [--from <ref>]
  ww list
  ww path <branch>
  ww remove <branch> [--force]
  ww config init [--global | --project]
  ww config set --global cow <true|false>
  ww completions <bash|zsh|fish>
  ww --help
  ww --help-agent
  ww --version

Use -- before a positional argument that starts with a dash.
AI agents: Run ww --help-agent and read its instructions before operating worktrees or changing configuration.
Copy-on-write is strict by default. Configuration: ww.toml and $XDG_CONFIG_HOME/ww/ww.toml.
Completion supports Bash 5.3+, Zsh 5.9+, and Fish 4.1+. Load the generated definitions explicitly.
Completion suggests valid command choices and current local Git names. It never fetches or changes directories.
Fish considers only context through the current token. See README.md for activation and scope limits.
`;

const agentHelp = `ww --help-agent — operational guide for AI agents

Inspect before changing state:
  ww list                       Show Git-registered worktrees; output is a human-readable table.
  ww path <branch>              Print the absolute path for one unique named worktree.
  git status --short --ignored  Inspect changes and extras in the invoking worktree.

Create:
  ww create <branch> [--from <ref>]
  Run inside a non-bare worktree with a commit. Quote branch names and refs as single arguments.
  A new branch starts at the invoking HEAD unless --from selects another locally available commit.
  An existing branch must not be checked out elsewhere. Do not combine it with --from.
  Tracked files come from the selected commit. Staged and unstaged source edits stay in the source.
  Eligible untracked and ignored extras, including node_modules, come from the invoking worktree.
  Dependencies are copied, not installed or validated. Symbolic-link targets can remain shared.
  Extras that match copy.symlink become links to the primary worktree. They are not copied.
  Missing primary entries are skipped. See docs/config.md.
  On success, stdout contains the destination path. Use that path as the next command's working directory.
  ww does not change your shell directory. It does not fetch refs or initialize submodules.

Remove:
  ww remove <branch> [--force]
  Run from another worktree. The branch remains after removal.
  Inspect the selected target without changing directories (replace BRANCH with its literal name):
  destination=$(ww path "BRANCH") && git -C "$destination" status --short --ignored
  CAUTION: --force deletes local contents, including ignored files and uncommitted changes.
  Inspect the exact target and obtain user authorization for that loss before adding --force.
  There is no confirmation prompt. Never retry a refused removal with force automatically.
  Force cannot bypass primary, current, locked, missing, prunable, or ambiguous target protections.

Configuration:
  ww config init --global
  ww config init --project
  ww config set --global cow <true|false>
  Supply an explicit scope in automation. Bare config init requires an interactive terminal.
  Initialization refuses existing files. The setter changes persistent global configuration.
  Global config is $XDG_CONFIG_HOME/ww/ww.toml, or ~/.config/ww/ww.toml when XDG_CONFIG_HOME is unset or empty.
  Project ww.toml is relative to the invoking worktree root. Project scalar settings override global settings.
  Copy-on-write is strict by default. A clone failure does not enable regular copies automatically.
  Obtain approval before changing copy policy. cow=false uses more disk space and does not fix permissions or disk exhaustion.

Failures and output:
  Exit 0: success. Exit 1: operational, configuration, or safety failure. Exit 2: invalid usage.
  Keep stderr separate from stdout. Diagnostics, copy notices, and removal confirmations use stderr.
  After failed creation, inspect registrations with git worktree list.
  Inspect reported leftovers with git -C "/reported/destination" status --short --ignored.
  Preserve uncertain contents. Do not recursively delete leftovers or remove branches as automatic recovery.

CLI boundaries:
  --help, --help-agent, and --version are standalone flags. Subcommand help flags are unsupported.
  Use -- before dash-prefixed positional arguments. Validation still applies after --.
  ww completions <bash|zsh|fish> prints shell definitions without editing startup files.
  Completion only assists input. Treat names as literal data and retain execution-time safety checks.
`;
class UsageError extends Error {}
async function promptConfigScope(): Promise<"global" | "project"> {
	if (!process.stdin.isTTY || !process.stderr.isTTY)
		throw new UsageError("Scope requires an interactive terminal. Use --global or --project.");
	const defaultScope = lstatSync(globalConfigPath(), { throwIfNoEntry: false }) ? "project" : "global";
	const terminal = createInterface({ input: process.stdin, output: process.stderr });
	const controller = new AbortController();
	terminal.once("SIGINT", () => controller.abort());
	terminal.once("close", () => controller.abort());
	try {
		while (true) {
			const answer = (
				await terminal.question(`Configuration scope (global/project) [${defaultScope}]: `, {
					signal: controller.signal,
				})
			)
				.trim()
				.toLowerCase();
			if (!answer) return defaultScope;
			if (answer === "global" || answer === "g") return "global";
			if (answer === "project" || answer === "p") return "project";
			console.error("Enter global or project, or push Enter to accept the default.");
		}
	} catch (error) {
		if (controller.signal.aborted) throw new Error("Configuration initialization canceled.");
		throw error;
	} finally {
		terminal.close();
	}
}
async function main(): Promise<void> {
	const request = process.argv.slice(2);
	if (request[0] === "__complete") {
		if (!/^\d+$/.test(request[1] ?? "") || request[2] !== "--") return;
		const candidates = complete(request.slice(3), Number(request[1]));
		if (candidates.length) process.stdout.write(`${candidates.join("\n")}\n`);
		return;
	}
	const parsed = (() => {
		try {
			return parseArgs({
				args: process.argv.slice(2),
				allowPositionals: true,
				strict: true,
				tokens: true,
				options: {
					from: { type: "string" },
					force: { type: "boolean" },
					global: { type: "boolean" },
					project: { type: "boolean" },
					help: { type: "boolean" },
					"help-agent": { type: "boolean" },
					version: { type: "boolean" },
				},
			});
		} catch (error) {
			throw new UsageError(String(error));
		}
	})();
	const seen = new Set<string>();
	for (const token of parsed.tokens || [])
		if (token.kind === "option") {
			if (seen.has(token.name)) throw new UsageError(`Duplicate option: --${token.name}`);
			seen.add(token.name);
		}
	const args = parsed.positionals;
	const command = args[0];
	if (parsed.values.help && args.length === 0 && seen.size === 1) {
		console.log(help);
		return;
	}
	if (parsed.values["help-agent"] && args.length === 0 && seen.size === 1) {
		console.log(agentHelp);
		return;
	}
	if (parsed.values.version && args.length === 0 && seen.size === 1) {
		console.log(version);
		return;
	}
	const allowed = commandOptions;
	if (!command || !Object.hasOwn(allowed, command) || [...seen].some(option => !allowed[command].includes(option)))
		throw new UsageError("Invalid command or option. Run ww --help.");
	if (command === "completions") {
		const script = args.length === 2 ? completionScript(args[1]) : undefined;
		if (script === undefined) throw new UsageError("Usage: ww completions <bash|zsh|fish>");
		process.stdout.write(script);
		return;
	}
	if (command === "config") {
		if (args[1] === "init") {
			const global = seen.has("global"),
				project = seen.has("project");
			if (
				args.length !== 2 ||
				(global && project) ||
				(global && parsed.values.global !== true) ||
				(project && parsed.values.project !== true)
			)
				throw new UsageError("Usage: ww config init [--global | --project]");
			const scope = global ? "global" : project ? "project" : await promptConfigScope();
			const target = initConfig(scope === "project" ? discover().source : undefined);
			console.error(`Created configuration: ${target}`);
			return;
		}
		if (
			args.length !== 4 ||
			args[1] !== "set" ||
			args[2] !== "cow" ||
			!["true", "false"].includes(args[3]) ||
			!parsed.values.global ||
			seen.has("project")
		)
			throw new UsageError("Usage: ww config set --global cow <true|false>");
		console.error(`Updated global configuration: ${setGlobalCow(args[3] === "true")}`);
		return;
	}
	if (args.length !== (command === "list" ? 1 : 2))
		throw new UsageError(`Invalid arguments for ${command}. Run ww --help.`);
	const repo = discover();
	switch (command) {
		case "create":
			console.log(createWorktree(repo, args[1], parsed.values.from as string | undefined, loadConfig(repo.source)));
			break;
		case "list": {
			const rows = [
				["CURRENT", "BRANCH / STATE", "PATH"],
				...repo.worktrees.map((w) => [
					w.current ? "*" : "",
					`${w.branch || "(detached)"}${w.locked ? " [locked]" : ""}${w.prunable ? " [prunable]" : ""}`,
					w.path,
				]),
			];
			const [a, b] = [0, 1].map((i) => Math.max(...rows.map((r) => r[i].length)));
			for (const r of rows) console.log(`${r[0].padEnd(a)}  ${r[1].padEnd(b)}  ${r[2]}`);
			break;
		}
		case "path":
			console.log(selectWorktree(repo, args[1]).path);
			break;
		case "remove":
			removeWorktree(repo, args[1], parsed.values.force === true);
			console.error(`Removed worktree for ${args[1]}; branch retained.`);
			break;
	}
}
try {
	await main();
} catch (error) {
	console.error(
		error instanceof UsageError && process.argv[2] === "completions"
			? "Usage: ww completions <bash|zsh|fish>"
			: error instanceof Error
				? error.message
				: String(error),
	);
	process.exitCode = error instanceof UsageError ? 2 : 1;
}
